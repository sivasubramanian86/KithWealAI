import { describe, expect, it } from "vitest";
import {
  CovenantContractSchema,
  MissionEventSchema,
  MissionSchema,
  ReplayScenarioSchema,
  replayMission,
  verifyReplayConsistency,
} from "./index.js";

const mission = MissionSchema.parse({
  missionId: "mission-1",
  familyId: "family-1",
  missionType: "kitchen-leak",
  state: "DRAFT",
  version: 0,
  updatedAt: "2026-10-22T10:00:00.000Z",
});

const event = MissionEventSchema.parse({
  missionId: "mission-1",
  eventId: "event-1",
  requestId: "request-1",
  requestFingerprint: "fingerprint-1",
  eventType: "STATE_TRANSITION",
  fromState: "DRAFT",
  toState: "READY",
  fromVersion: 0,
  toVersion: 1,
  actor: "adult-1",
  timestamp: "2026-10-22T10:01:00.000Z",
  explanation: { code: "REPORT_RECEIVED", metadata: {} },
});

describe("household covenant companion", () => {
  it("validates a structured household covenant contract", () => {
    const contract = {
      familyId: "family-1",
      covenantId: "covenant-1",
      version: 1,
      type: "plumbing",
      boundRoles: ["adult"],
      trigger: { code: "LEAK_REPORTED", params: {} },
      boundary: { autonomousActions: [], confirmationRequiredActions: [] },
      sensitivity: "low",
      escalationPath: [],
      completionSemantics: "explicit-confirmation-required",
      ambiguityPolicy: "hold-and-retry",
      exceptions: [],
      rules: [
        {
          ruleId: "rule-1",
          description: "Check in calmly",
          condition: { code: "LEAK_REPORTED", params: {} },
        },
      ],
      activatedBy: null,
      createdAt: "2026-10-22T10:00:00.000Z",
      status: "draft",
    };
    expect(CovenantContractSchema.parse(contract)).toMatchObject({
      covenantId: "covenant-1",
    });
    expect(() =>
      CovenantContractSchema.parse({ ...contract, version: 0 }),
    ).toThrow();
  });

  it("accepts a consistent replay and detects version gaps", () => {
    const scenario = ReplayScenarioSchema.parse({
      initialMission: mission,
      events: [event],
    });
    expect(verifyReplayConsistency(scenario)).toMatchObject({
      valid: true,
      finalState: "READY",
      errors: [],
    });
    expect(
      verifyReplayConsistency({
        ...scenario,
        events: [{ ...event, fromVersion: 2, toVersion: 3 }],
      }).errors,
    ).toContain("VERSION_GAP:request-1");
  });

  it("checks alternate paths without altering recorded-event consistency", () => {
    const scenario = ReplayScenarioSchema.parse({
      initialMission: mission,
      events: [event],
      alternatePath: { "request-1": "CANCELLED" },
    });
    expect(verifyReplayConsistency(scenario)).toMatchObject({
      valid: true,
      finalState: "CANCELLED",
    });
    expect(
      verifyReplayConsistency({
        ...scenario,
        alternatePath: { "request-1": "COMPLETED" },
      }).errors,
    ).toContain("ILLEGAL_ALTERNATE_TRANSITION:request-1");
  });

  it("detects mission mismatches, duplicate request ids, state discontinuities, and illegal transitions", () => {
    const secondEvent = MissionEventSchema.parse({
      ...event,
      eventId: "event-2",
      requestId: "request-2",
      fromState: "READY",
      toState: "ACTIVE",
      fromVersion: 1,
      toVersion: 2,
    });

    const mismatch = verifyReplayConsistency({
      initialMission: mission,
      events: [{ ...event, missionId: "other-mission" }],
      alternatePath: {},
    });
    expect(mismatch.valid).toBe(false);
    expect(mismatch.errors).toContain("MISSION_ID_MISMATCH:request-1");

    const duplicateAndDiscontinuity = verifyReplayConsistency({
      initialMission: mission,
      events: [
        secondEvent,
        event,
        {
          ...secondEvent,
          eventId: "event-3",
          requestId: "request-1",
          fromVersion: 2,
          toVersion: 3,
          fromState: "COMPLETED",
        },
      ],
      alternatePath: {},
    });
    expect(duplicateAndDiscontinuity.errors).toEqual(
      expect.arrayContaining([
        "DUPLICATE_REQUEST_ID",
        "STATE_DISCONTINUITY:request-1",
      ]),
    );

    const illegal = verifyReplayConsistency({
      initialMission: mission,
      events: [{ ...event, toState: "COMPLETED" }],
      alternatePath: {},
    });
    expect(illegal.errors).toContain("ILLEGAL_TRANSITION:request-1");
  });

  it("replays sorted mission events and skips mismatched, out-of-sequence, or illegal alternate steps", () => {
    const secondEvent = MissionEventSchema.parse({
      ...event,
      eventId: "event-2",
      requestId: "request-2",
      fromState: "READY",
      toState: "ACTIVE",
      fromVersion: 1,
      toVersion: 2,
    });
    const skippedEvent = MissionEventSchema.parse({
      ...event,
      eventId: "event-gap",
      requestId: "request-gap",
      fromVersion: 99,
      toVersion: 100,
    });
    const unrelatedEvent = MissionEventSchema.parse({
      ...event,
      missionId: "other-mission",
      requestId: "request-other",
    });

    const unchanged = replayMission(mission, [
      secondEvent,
      skippedEvent,
      unrelatedEvent,
      event,
    ]);
    expect(unchanged.originalState).toBe("ACTIVE");
    expect(unchanged.replayedState).toBe("ACTIVE");
    expect(unchanged.divergences).toEqual([]);

    const illegalAlt = replayMission(mission, [event], {
      "request-1": "COMPLETED",
    });
    expect(illegalAlt.originalState).toBe("READY");
    expect(illegalAlt.replayedState).toBe("DRAFT");
    expect(illegalAlt.divergences).toEqual([]);

    const diverged = replayMission(mission, [event], {
      "request-1": "CANCELLED",
    });
    expect(diverged.originalState).toBe("READY");
    expect(diverged.replayedState).toBe("CANCELLED");
    expect(diverged.divergences).toEqual([
      {
        requestId: "request-1",
        recordedState: "READY",
        replayedState: "CANCELLED",
      },
    ]);
  });
});
