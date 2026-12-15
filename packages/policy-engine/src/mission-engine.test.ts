import { describe, expect, it } from "vitest";
import type {
  Mission,
  MissionEvent,
  MissionState,
  MissionStore,
} from "@kithweal/shared-contracts";
import {
  balanceBurden,
  decideEscalation,
  LEGAL_MISSION_TRANSITIONS,
  transitionMission,
} from "./mission-engine.js";
import { replayMission } from "@kithweal/replay";

class MemoryMissionStore implements MissionStore {
  mission: Mission;
  events = new Map<string, MissionEvent>();

  constructor(state: MissionState = "DRAFT") {
    this.mission = {
      missionId: "mission-1",
      familyId: "family-1",
      state,
      version: 0,
      updatedAt: "2026-10-22T10:00:00.000Z",
    };
  }

  async createMission(mission: Mission) {
    this.mission = mission;
  }

  async getMission() {
    return structuredClone(this.mission);
  }

  async getEventByRequestId(_missionId: string, requestId: string) {
    return this.events.get(requestId) ?? null;
  }

  async commitTransition(
    expectedVersion: number,
    mission: Mission,
    event: MissionEvent,
  ) {
    if (this.events.has(event.requestId)) return "duplicate" as const;
    if (this.mission.version !== expectedVersion)
      return "version-conflict" as const;
    this.mission = structuredClone(mission);
    this.events.set(event.requestId, structuredClone(event));
    return "committed" as const;
  }
}

function request(
  toState: MissionState,
  expectedVersion = 0,
  requestId = "request-1",
) {
  return {
    missionId: "mission-1",
    expectedVersion,
    toState,
    requestId,
    actor: "member-1",
    reasonCode: "USER_CONFIRMED",
    completionSatisfied: true,
    metadata: {
      source: "unit-test",
      escalationDecision: {
        escalationRequired: true,
        target: "member-2",
        reasonCode: "ESCALATION_THRESHOLD_EXCEEDED",
      },
    },
    now: () => new Date("2026-10-22T10:01:00.000Z"),
    createId: () => `event-${requestId}`,
  };
}

describe("mission lifecycle", () => {
  it("accepts every declared transition and emits explanation metadata", async () => {
    for (const [from, targets] of Object.entries(LEGAL_MISSION_TRANSITIONS) as [
      MissionState,
      MissionState[],
    ][]) {
      for (const target of targets) {
        const store = new MemoryMissionStore(from);
        const result = await transitionMission(request(target), store);
        expect(result.ok, `${from} -> ${target}`).toBe(true);
        if (result.ok) {
          expect(result.event.fromState).toBe(from);
          expect(result.event.toState).toBe(target);
          expect(result.event.explanation).toEqual({
            code: "USER_CONFIRMED",
            metadata: request(target).metadata,
          });
          expect(result.mission.version).toBe(1);
        }
      }
    }
  });

  it("rejects undeclared transitions and completion without its gate", async () => {
    const states = Object.keys(LEGAL_MISSION_TRANSITIONS) as MissionState[];
    for (const from of states) {
      for (const to of states.filter(
        (state) => !LEGAL_MISSION_TRANSITIONS[from].includes(state),
      )) {
        const result = await transitionMission(
          request(to),
          new MemoryMissionStore(from),
        );
        expect(result, `${from} -> ${to}`).toMatchObject({
          ok: false,
          error: `ILLEGAL_TRANSITION:${from}->${to}`,
        });
      }
    }
    const incomplete = await transitionMission(
      { ...request("COMPLETED"), completionSatisfied: false },
      new MemoryMissionStore("ACTIVE"),
    );
    expect(incomplete).toMatchObject({
      ok: false,
      error: "COMPLETION_GATE_UNSATISFIED",
    });
  });

  it("returns previous result for duplicate request and rejects reused keys", async () => {
    const store = new MemoryMissionStore("DRAFT");
    const first = await transitionMission(request("READY"), store);
    const retry = await transitionMission(request("READY", 0), store);
    expect(first.ok && retry.ok).toBe(true);
    if (first.ok && retry.ok) {
      expect(retry.duplicate).toBe(true);
      expect(retry.event.eventId).toBe(first.event.eventId);
    }
    expect(
      await transitionMission(
        { ...request("ACTIVE", 0), requestId: "request-1" },
        store,
      ),
    ).toMatchObject({ ok: false, error: "IDEMPOTENCY_KEY_REUSED" });
    expect(
      await transitionMission(
        { ...request("READY", 0), metadata: { source: "different" } },
        store,
      ),
    ).toMatchObject({ ok: false, error: "IDEMPOTENCY_KEY_REUSED" });
  });

  it("rejects stale revisions with current mission", async () => {
    const store = new MemoryMissionStore();
    await transitionMission(request("READY"), store);
    expect(
      await transitionMission(request("ACTIVE", 0, "stale"), store),
    ).toMatchObject({
      ok: false,
      error: "VERSION_CONFLICT",
      mission: { state: "READY", version: 1 },
    });
  });

  it("requires escalation decision and selects lower burden valid target", async () => {
    const pending = await transitionMission(
      { ...request("ESCALATED"), metadata: {} },
      new MemoryMissionStore("ESCALATION_PENDING"),
    );
    expect(pending).toMatchObject({
      ok: false,
      error: "ESCALATION_DECISION_REQUIRED",
    });
    expect(
      decideEscalation({
        missedCount: 2,
        threshold: 2,
        targetCandidates: ["a", "b"],
        burdenScores: [
          { memberId: "a", score: 4, lastAssignedAt: "2026-10-21" },
          { memberId: "b", score: 1, lastAssignedAt: "2026-10-20" },
        ],
      }),
    ).toMatchObject({ escalationRequired: true, target: "b" });
    expect(
      decideEscalation({
        missedCount: 1,
        threshold: 2,
        targetCandidates: ["a"],
        burdenScores: [],
      }),
    ).toMatchObject({
      escalationRequired: false,
      reasonCode: "ESCALATION_THRESHOLD_NOT_MET",
    });
  });

  it("balances planning burden and replays alternate paths without mutation", async () => {
    expect(
      balanceBurden(
        ["a", "b", "c"],
        [
          { memberId: "a", score: 3, lastAssignedAt: "2026-10-21" },
          { memberId: "b", score: 1, lastAssignedAt: "2026-10-20" },
        ],
        ["b"],
      ),
    ).toMatchObject({ assignee: "c", reason: "NO_BURDEN_HISTORY" });

    const store = new MemoryMissionStore("DRAFT");
    const created = await transitionMission(request("READY"), store);
    const live = structuredClone(store.mission);
    if (!created.ok) throw new Error("Expected transition");
    const replay = replayMission(
      { ...live, state: "DRAFT", version: 0 },
      [created.event],
      { "request-1": "CANCELLED" },
    );
    expect(replay).toMatchObject({
      replayedState: "CANCELLED",
      originalState: "READY",
    });
    expect(replay.divergences).toHaveLength(1);
    expect(store.mission).toEqual(live);

    const assignedStore = new MemoryMissionStore("READY");
    const assignment = await transitionMission(
      {
        ...request("ACTIVE"),
        burdenBalance: {
          candidates: ["member-a", "member-b"],
          scores: [
            { memberId: "member-a", score: 5, lastAssignedAt: "2026-10-21" },
            { memberId: "member-b", score: 1, lastAssignedAt: "2026-10-20" },
          ],
        },
      },
      assignedStore,
    );
    expect(assignment).toMatchObject({
      ok: true,
      mission: { assignedTo: "member-b", burdenScore: 1 },
    });
    expect(
      assignment.ok && assignment.event.explanation.metadata.burdenDecision,
    ).toBeDefined();
  });

  it("covers validation errors, missing missions, duplicate/conflict outcomes, careTask, and escalation edge cases", async () => {
    const store = new MemoryMissionStore("DRAFT");

    const defaultNowAndId = await transitionMission(
      {
        missionId: "mission-1",
        expectedVersion: 0,
        toState: "READY",
        requestId: "req-defaults",
        actor: "member-1",
        reasonCode: "DEFAULT_TEST",
      },
      new MemoryMissionStore("DRAFT"),
    );
    expect(defaultNowAndId.ok).toBe(true);

    expect(
      await transitionMission({ ...request("READY"), requestId: "   " }, store),
    ).toEqual({ ok: false, error: "MISSING_REQUEST_ID" });
    expect(
      await transitionMission({ ...request("READY"), actor: "   " }, store),
    ).toEqual({ ok: false, error: "MISSING_ACTOR" });
    expect(
      await transitionMission(
        { ...request("READY"), reasonCode: "   " },
        store,
      ),
    ).toEqual({ ok: false, error: "MISSING_EXPLANATION_CODE" });

    const missingStore: MissionStore = {
      createMission: async () => undefined,
      getMission: async () => null,
      getEventByRequestId: async () => null,
      commitTransition: async () => "committed",
    };
    expect(await transitionMission(request("READY"), missingStore)).toEqual({
      ok: false,
      error: "MISSION_NOT_FOUND",
    });

    await transitionMission(request("READY"), store);
    const missingMissionAfterEvent: MissionStore = {
      ...missingStore,
      getEventByRequestId: async () => store.events.get("request-1") ?? null,
    };
    expect(
      await transitionMission(request("READY"), missingMissionAfterEvent),
    ).toEqual({ ok: false, error: "MISSION_NOT_FOUND" });

    const careTaskResult = await transitionMission(
      {
        ...request("ACTIVE", 1, "req-care"),
        metadata: { arr: [1, undefined] },
        burdenBalance: {
          candidates: ["a"],
          scores: [],
          careTask: true,
        },
      },
      store,
    );
    expect(careTaskResult.ok).toBe(true);

    const noCandidateResult = await transitionMission(
      {
        ...request("COMPLETED", 2, "req-none"),
        burdenBalance: {
          candidates: ["a"],
          scores: [],
          excludedMembers: ["a"],
        },
      },
      store,
    );
    expect(noCandidateResult).toMatchObject({
      ok: false,
      error: "NO_ELIGIBLE_BURDEN_CANDIDATE",
    });

    const noScoreFallback = await transitionMission(
      {
        ...request("COMPLETED", 2, "req-noscore"),
        burdenBalance: {
          candidates: ["fresh-member"],
          scores: [],
        },
      },
      store,
    );
    expect(noScoreFallback).toMatchObject({
      ok: true,
      mission: { assignedTo: "fresh-member", burdenScore: 0 },
    });

    const raceConflictNull: MissionStore = {
      createMission: async () => undefined,
      getMission: async (id) =>
        raceConflictNullCalls++ === 0
          ? {
              missionId: id,
              familyId: "family-1",
              state: "DRAFT",
              version: 0,
              updatedAt: "2026-10-22T10:00:00.000Z",
            }
          : null,
      getEventByRequestId: async () => null,
      commitTransition: async () => "version-conflict",
    };
    let raceConflictNullCalls = 0;
    expect(await transitionMission(request("READY"), raceConflictNull)).toEqual(
      {
        ok: false,
        error: "VERSION_CONFLICT",
        mission: undefined,
      },
    );

    const raceDuplicateMissing: MissionStore = {
      createMission: async () => undefined,
      getMission: async () => ({
        missionId: "mission-1",
        familyId: "family-1",
        state: "DRAFT",
        version: 0,
        updatedAt: "2026-10-22T10:00:00.000Z",
      }),
      getEventByRequestId: async () => null,
      commitTransition: async () => "duplicate",
    };
    expect(
      await transitionMission(request("READY"), raceDuplicateMissing),
    ).toEqual({
      ok: false,
      error: "IDEMPOTENCY_RETRY_FAILED",
    });

    const freshStore = new MemoryMissionStore("DRAFT");
    const seeded = await transitionMission(request("READY"), freshStore);
    expect(seeded.ok).toBe(true);
    const storedEvent = freshStore.events.get("request-1")!;
    let dupEventCalls = 0;
    const raceDuplicateReused: MissionStore = {
      createMission: async () => undefined,
      getMission: async () => ({
        missionId: "mission-1",
        familyId: "family-1",
        state: "DRAFT",
        version: 0,
        updatedAt: "2026-10-22T10:00:00.000Z",
      }),
      getEventByRequestId: async () =>
        dupEventCalls++ === 0 ? null : storedEvent,
      commitTransition: async () => "duplicate",
    };
    expect(
      await transitionMission(
        request("CANCELLED", 0, "request-1"),
        raceDuplicateReused,
      ),
    ).toEqual({
      ok: false,
      error: "IDEMPOTENCY_KEY_REUSED",
    });

    dupEventCalls = 0;
    let dupMissionCalls = 0;
    const raceDuplicateOk: MissionStore = {
      createMission: async () => undefined,
      getMission: async () =>
        dupMissionCalls++ === 0
          ? {
              missionId: "mission-1",
              familyId: "family-1",
              state: "DRAFT",
              version: 0,
              updatedAt: "2026-10-22T10:00:00.000Z",
            }
          : freshStore.mission,
      getEventByRequestId: async () =>
        dupEventCalls++ === 0 ? null : storedEvent,
      commitTransition: async () => "duplicate",
    };
    expect(
      await transitionMission(
        request("READY", 0, "request-1"),
        raceDuplicateOk,
      ),
    ).toMatchObject({ ok: true, duplicate: true });

    expect(
      balanceBurden(
        ["a", "b"],
        [
          { memberId: "a", score: 1, lastAssignedAt: "2026-10-22" },
          { memberId: "b", score: 1, lastAssignedAt: "2026-10-20" },
        ],
      ),
    ).toMatchObject({ assignee: "b", reason: "LOWEST_BURDEN_THEN_OLDEST" });

    expect(() =>
      decideEscalation({
        missedCount: -1,
        threshold: 2,
        targetCandidates: ["a"],
        burdenScores: [],
      }),
    ).toThrow("INVALID_ESCALATION_THRESHOLD_INPUT");

    expect(
      decideEscalation({
        missedCount: 2,
        threshold: 2,
        targetCandidates: ["a"],
        burdenScores: [],
        excludedMembers: ["a"],
      }),
    ).toMatchObject({
      escalationRequired: false,
      reasonCode: "NO_ELIGIBLE_CANDIDATES",
    });
  });
});
