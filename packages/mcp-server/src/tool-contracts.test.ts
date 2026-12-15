import { describe, expect, it, vi } from "vitest";
import type { Mission } from "@kithweal/shared-contracts";
import { alexaToolContracts, type AlexaToolName } from "./tool-contracts.js";
import { runAlexaTool, toMcpToolResult } from "./tool-handlers.js";
import {
  createFixtureDependencies,
  FixtureCovenantStore,
  FixtureMissionStore,
  toolInputFixtures,
  validCovenantProposal,
} from "./fixtures/alexa-tools.js";

describe("Alexa+ household tools", () => {
  it("exposes all requested tool contracts", () => {
    expect(Object.keys(alexaToolContracts).sort()).toEqual([
      "audit_household_burden",
      "confirm_medication_taken",
      "create_covenant",
      "evaluate_escalation",
      "generate_caregiver_handover",
      "get_active_missions",
      "replan_family_meal",
      "replay_covenant_scenario",
      "triage_kitchen_leak",
    ]);
    for (const contract of Object.values(alexaToolContracts)) {
      expect(contract.description.length).toBeGreaterThan(20);
      expect(contract.annotations).toHaveProperty("readOnlyHint");
      expect(contract.annotations).toHaveProperty("destructiveHint");
      expect(contract.annotations).toHaveProperty("idempotentHint");
    }
  });

  it.each(Object.keys(alexaToolContracts) as AlexaToolName[])(
    "%s validates fixture input and returns voice, explanation, evidence, and UI data",
    async (name) => {
      const input = toolInputFixtures[name];
      const contract = alexaToolContracts[name];
      contract.input.parse(input);
      const result = await runAlexaTool(
        name,
        input,
        createFixtureDependencies(),
      );
      contract.output.parse(result);

      expect(result.voice).toBeTruthy();
      expect(
        result.voice.split(/[.!?]+/).filter(Boolean).length,
      ).toBeLessThanOrEqual(2);
      expect(result.voice).not.toMatch(
        /MCP|JSON|DynamoDB|Bedrock|version conflict/i,
      );
      expect(result.data.explanation.code).toBeTruthy();
      expect(result.data.explanation.metadata).toBeDefined();
      expect(result.data.evidence.items.length).toBeGreaterThan(0);
      expect(result.data.epistemicSummary).toHaveProperty("statedFacts");
      expect(result.data.epistemicSummary).toHaveProperty("observedFacts");
      expect(result.data.epistemicSummary).toHaveProperty("inferredFacts");
      expect(result.data.epistemicSummary).toHaveProperty("openQuestions");
      expect(result.data._ui.compact).toBeDefined();
      expect(result.data._ui.fullscreen).toBeDefined();
    },
  );

  it("returns spoken text separately from structured UI content", async () => {
    const result = await runAlexaTool(
      "evaluate_escalation",
      toolInputFixtures.evaluate_escalation,
      createFixtureDependencies(),
    );
    const mcp = toMcpToolResult(result);
    expect(mcp.content).toEqual([{ type: "text", text: result.voice }]);
    expect(mcp.structuredContent).toEqual(result);
    expect(mcp.isError).toBe(false);
  });

  it("reuses the saved covenant result for a repeated request id", async () => {
    const dependencies = createFixtureDependencies();
    const input = toolInputFixtures.create_covenant;
    const first = await runAlexaTool("create_covenant", input, dependencies);
    const retry = await runAlexaTool("create_covenant", input, dependencies);
    expect(retry).toEqual(first);
    expect(
      (dependencies.covenantStore as unknown as { saveCount: number })
        .saveCount,
    ).toBe(1);
  });

  it("returns the original leak event on a repeated request", async () => {
    const dependencies = createFixtureDependencies();
    const input = toolInputFixtures.triage_kitchen_leak;
    const first = await runAlexaTool(
      "triage_kitchen_leak",
      input,
      dependencies,
    );
    const retry = await runAlexaTool(
      "triage_kitchen_leak",
      input,
      dependencies,
    );
    const firstResult = first.data.result as {
      event: unknown;
      mission: unknown;
    };
    expect(retry.data.result).toMatchObject({
      event: firstResult.event,
      mission: firstResult.mission,
      duplicate: true,
    });
  });

  it("replays saved events without changing the live mission", async () => {
    const dependencies = createFixtureDependencies();
    const before = await dependencies.missionStore?.getMission("med-mission-1");
    await runAlexaTool(
      "replay_covenant_scenario",
      toolInputFixtures.replay_covenant_scenario,
      dependencies,
    );
    expect(
      await dependencies.missionStore?.getMission("med-mission-1"),
    ).toEqual(before);
  });

  it("keeps failures user-safe and contract-valid", async () => {
    const result = await runAlexaTool(
      "create_covenant",
      toolInputFixtures.create_covenant,
      { ...createFixtureDependencies(), proposer: null, covenantStore: null },
    );
    alexaToolContracts.create_covenant.output.parse(result);
    expect(result.data.ok).toBe(false);
    expect(result.data.result).toMatchObject({
      error: { reason: "COVENANT_SERVICE_UNAVAILABLE" },
    });
    expect(result.voice).not.toContain("COVENANT_SERVICE_UNAVAILABLE");
  });

  it("covers all tool handler branches, error paths, fixture edge cases, and UI details", async () => {
    const deps = createFixtureDependencies();
    const covenantStore = deps.covenantStore as FixtureCovenantStore;
    const missionStore = deps.missionStore as FixtureMissionStore;

    await runAlexaTool(
      "create_covenant",
      toolInputFixtures.create_covenant,
      deps,
    );
    expect(
      await covenantStore.getCompilation("family-1", "covenant-request-1"),
    ).not.toBeNull();
    expect(
      await covenantStore.getCompilation("other-family", "covenant-request-1"),
    ).toBeNull();

    const reusedKey = await runAlexaTool(
      "create_covenant",
      {
        ...toolInputFixtures.create_covenant,
        utterance: "Different utterance for same id",
      },
      deps,
    );
    expect(reusedKey.data.ok).toBe(false);
    expect(reusedKey.data.result).toMatchObject({
      error: { reason: "IDEMPOTENCY_KEY_REUSED", retryable: false },
    });

    const concurrentDeps = createFixtureDependencies();
    const concurrentStore = new FixtureCovenantStore();
    let getCount = 0;
    concurrentStore.getCompilation = async (familyId, draftId) => {
      getCount += 1;
      if (getCount === 1) return null;
      return {
        draft: {
          familyId,
          draftId,
          sourceUtterance: toolInputFixtures.create_covenant.utterance,
          compiledAt: "2026-10-22T17:30:00.000Z",
          compiledBy: "bedrock",
          proposal: validCovenantProposal,
          validationErrors: [],
        },
        contract: null,
      };
    };
    concurrentStore.saveCompilation = async () => {
      throw new Error("tx conflict");
    };
    const concurrentRecovered = await runAlexaTool(
      "create_covenant",
      toolInputFixtures.create_covenant,
      { ...concurrentDeps, covenantStore: concurrentStore },
    );
    expect(concurrentRecovered.data.ok).toBe(false);
    expect(concurrentRecovered.data.explanation.code).toBe(
      "COVENANT_DRAFT_REJECTED",
    );

    const saveFailed = await runAlexaTool(
      "create_covenant",
      toolInputFixtures.create_covenant,
      {
        ...createFixtureDependencies(),
        covenantStore: {
          getActiveCovenant: async () => null,
          getCompilation: async () => null,
          saveCompilation: async () => {
            throw new Error("boom");
          },
        },
      },
    );
    expect(saveFailed.data.result).toMatchObject({
      error: { reason: "COVENANT_SAVE_FAILED", retryable: true },
    });

    const rejectedDraft = await runAlexaTool(
      "create_covenant",
      toolInputFixtures.create_covenant,
      {
        ...createFixtureDependencies(),
        proposer: { propose: async () => "invalid-proposal" },
      },
    );
    expect(rejectedDraft.data.ok).toBe(false);
    expect(rejectedDraft.data.explanation.code).toBe("COVENANT_DRAFT_REJECTED");

    const noMissionDeps = { ...deps, missionStore: null };
    expect(
      (
        await runAlexaTool(
          "get_active_missions",
          toolInputFixtures.get_active_missions,
          noMissionDeps,
        )
      ).data.result,
    ).toMatchObject({ error: { reason: "MISSION_SERVICE_UNAVAILABLE" } });

    const emptyMissions = await runAlexaTool(
      "get_active_missions",
      { familyId: "empty-family" },
      deps,
    );
    expect(emptyMissions.voice).toContain("no household tasks");

    const multiStore = new FixtureMissionStore();
    const extraMissions: Mission[] = [
      {
        missionId: "m-leak",
        familyId: "family-multi",
        missionType: "kitchen-leak",
        state: "READY",
        version: 0,
        updatedAt: "2026-10-22T17:00:00.000Z",
      },
      {
        missionId: "m-med",
        familyId: "family-multi",
        missionType: "medication",
        state: "WAITING_FOR_CONFIRMATION",
        version: 1,
        updatedAt: "2026-10-22T17:00:00.000Z",
      },
      {
        missionId: "m-dinner",
        familyId: "family-multi",
        missionType: "dinner-delay",
        state: "ESCALATION_PENDING",
        version: 1,
        updatedAt: "2026-10-22T17:00:00.000Z",
      },
      {
        missionId: "m-other",
        familyId: "family-multi",
        state: "ESCALATED",
        version: 1,
        updatedAt: "2026-10-22T17:00:00.000Z",
      },
      {
        missionId: "m-blocked",
        familyId: "family-multi",
        state: "BLOCKED",
        version: 1,
        updatedAt: "2026-10-22T17:00:00.000Z",
      },
      {
        missionId: "m-cancelled",
        familyId: "family-multi",
        state: "CANCELLED",
        version: 1,
        updatedAt: "2026-10-22T17:00:00.000Z",
      },
    ];
    for (const m of extraMissions) await multiStore.createMission(m);
    await expect(multiStore.createMission(extraMissions[0]!)).rejects.toThrow(
      "MISSION_EXISTS",
    );
    const listedMulti = await runAlexaTool(
      "get_active_missions",
      { familyId: "family-multi" },
      { ...deps, missionStore: multiStore },
    );
    expect(listedMulti.voice).toContain("There are 5 household tasks");

    const defaultClockDeps = {
      ...createFixtureDependencies(),
      now: undefined,
      createId: undefined,
    };
    const leakDefaultClock = await runAlexaTool(
      "triage_kitchen_leak",
      {
        ...toolInputFixtures.triage_kitchen_leak,
        missionId: "leak-default-clock",
        requestId: "leak-default-req",
      },
      defaultClockDeps,
    );
    expect(leakDefaultClock.data.ok).toBe(true);

    const mealFailed = await runAlexaTool(
      "replan_family_meal",
      {
        context: {
          ...toolInputFixtures.replan_family_meal.context,
          lateByMinutes: 0,
        },
        mealOptions: [],
      },
      deps,
    );
    expect(mealFailed.data.ok).toBe(false);

    const handoverFailed = await runAlexaTool(
      "generate_caregiver_handover",
      {},
      deps,
    );
    expect(handoverFailed.data.ok).toBe(false);

    expect(
      (
        await runAlexaTool(
          "triage_kitchen_leak",
          toolInputFixtures.triage_kitchen_leak,
          noMissionDeps,
        )
      ).data.result,
    ).toMatchObject({ error: { reason: "MISSION_SERVICE_UNAVAILABLE" } });

    const leakRaceFailStore = new FixtureMissionStore();
    leakRaceFailStore.createMission = async () => {
      throw new Error("create failed");
    };
    expect(
      (
        await runAlexaTool(
          "triage_kitchen_leak",
          toolInputFixtures.triage_kitchen_leak,
          { ...deps, missionStore: leakRaceFailStore },
        )
      ).data.result,
    ).toMatchObject({ error: { reason: "MISSION_CREATE_FAILED" } });

    const leakRaceRecoveredStore = new FixtureMissionStore();
    leakRaceRecoveredStore.createMission = async (m) => {
      leakRaceRecoveredStore.missions.set(m.missionId, m);
      throw new Error("already created");
    };
    const leakRecovered = await runAlexaTool(
      "triage_kitchen_leak",
      toolInputFixtures.triage_kitchen_leak,
      { ...deps, missionStore: leakRaceRecoveredStore },
    );
    expect(leakRecovered.data.ok).toBe(true);

    expect(
      (
        await runAlexaTool(
          "triage_kitchen_leak",
          {
            ...toolInputFixtures.triage_kitchen_leak,
            familyId: "other-family",
            missionId: "med-mission-1",
          },
          deps,
        )
      ).data.result,
    ).toMatchObject({ error: { reason: "MISSION_FAMILY_MISMATCH" } });

    expect(
      (
        await runAlexaTool(
          "triage_kitchen_leak",
          {
            ...toolInputFixtures.triage_kitchen_leak,
            missionId: "med-mission-1",
          },
          deps,
        )
      ).data.result,
    ).toMatchObject({ error: { reason: "MISSION_TYPE_MISMATCH" } });

    expect(
      (
        await runAlexaTool(
          "triage_kitchen_leak",
          {
            ...toolInputFixtures.triage_kitchen_leak,
            requestId: "leak-second-req",
          },
          { ...deps, missionStore: leakRaceRecoveredStore },
        )
      ).data.ok,
    ).toBe(false);

    expect(
      (
        await runAlexaTool(
          "confirm_medication_taken",
          toolInputFixtures.confirm_medication_taken,
          noMissionDeps,
        )
      ).data.result,
    ).toMatchObject({ error: { reason: "MISSION_SERVICE_UNAVAILABLE" } });
    expect(
      (
        await runAlexaTool(
          "confirm_medication_taken",
          {
            ...toolInputFixtures.confirm_medication_taken,
            missionId: "missing-id",
          },
          deps,
        )
      ).data.result,
    ).toMatchObject({ error: { reason: "MISSION_NOT_FOUND" } });
    expect(
      (
        await runAlexaTool(
          "confirm_medication_taken",
          {
            ...toolInputFixtures.confirm_medication_taken,
            missionId: "leak-mission-1",
          },
          { ...deps, missionStore: leakRaceRecoveredStore },
        )
      ).data.result,
    ).toMatchObject({ error: { reason: "MISSION_TYPE_MISMATCH" } });
    expect(
      (
        await runAlexaTool(
          "confirm_medication_taken",
          {
            ...toolInputFixtures.confirm_medication_taken,
            expectedVersion: 99,
          },
          deps,
        )
      ).data.result,
    ).toMatchObject({
      error: { reason: "VERSION_CONFLICT", retryable: false },
    });

    const notEscalated = await runAlexaTool(
      "evaluate_escalation",
      { ...toolInputFixtures.evaluate_escalation, missedCount: 0 },
      deps,
    );
    expect(notEscalated.voice).toContain("has not been reached");

    const eatTogetherBest = await runAlexaTool(
      "replan_family_meal",
      {
        context: {
          ...toolInputFixtures.replan_family_meal.context,
          lateByMinutes: 5,
          peacePriority: false,
          members: [
            {
              memberId: "adult-1",
              role: "parent",
              available: true,
              hungryNow: false,
              canDecide: true,
              dietaryPreferences: [],
            },
          ],
        },
        mealOptions: [
          {
            mealCode: "slow",
            mealName: "Slow roast",
            prepMinutes: 10,
            prepEffort: 2,
            ingredients: ["veg"],
            harmonyFit: "calming",
          },
        ],
      },
      deps,
    );
    expect(eatTogetherBest.data.ok).toBe(true);
    expect(eatTogetherBest.voice).toContain("quick relief");

    vi.resetModules();
    vi.doMock("@kithweal/policy-engine", async () => {
      const actual = await vi.importActual<
        typeof import("@kithweal/policy-engine")
      >("@kithweal/policy-engine");
      return {
        ...actual,
        replanDinnerAfterDelay: () => ({
          mode: "BALANCED" as const,
          paths: [
            {
              mealCode: "slow",
              mealName: "Slow roast",
              strategy: "EAT_TOGETHER" as const,
              prepMinutes: 10,
              prepEffort: 2,
              arrivalAlignment: "good" as const,
              satisfactionRisk: "low" as const,
              decisionOwner: "adult-1",
              tradeoff: "Wait",
              effortTradeoff: "2/5",
              timingTradeoff: "10m",
              harmonyTradeoff: "Together",
              repeatedRecently: false,
            },
          ],
          decisionOwner: "adult-1",
          burdenReduction: null,
          constraints: [],
          repeatedMealFallback: false,
        }),
      };
    });
    const mockedHandlers = await import("./tool-handlers.js");
    const mockedEatTogether = await mockedHandlers.runAlexaTool(
      "replan_family_meal",
      toolInputFixtures.replan_family_meal,
      deps,
    );
    expect(mockedEatTogether.voice).toContain("eating together");
    vi.doUnmock("@kithweal/policy-engine");
    vi.resetModules();

    const noMealFits = await runAlexaTool(
      "replan_family_meal",
      {
        context: {
          ...toolInputFixtures.replan_family_meal.context,
          dietaryConstraints: ["tomato"],
        },
        mealOptions: toolInputFixtures.replan_family_meal.mealOptions,
      },
      deps,
    );
    expect(noMealFits.voice).toContain("couldn’t find a meal");
    expect(noMealFits.data.epistemicSummary.openQuestions).toEqual([
      "pasta: DIETARY_CONFLICT:tomato",
    ]);

    expect(
      (
        await runAlexaTool(
          "replay_covenant_scenario",
          toolInputFixtures.replay_covenant_scenario,
          noMissionDeps,
        )
      ).data.result,
    ).toMatchObject({ error: { reason: "MISSION_SERVICE_UNAVAILABLE" } });
    expect(
      (
        await runAlexaTool(
          "replay_covenant_scenario",
          {
            ...toolInputFixtures.replay_covenant_scenario,
            missionId: "missing",
          },
          deps,
        )
      ).data.result,
    ).toMatchObject({ error: { reason: "MISSION_NOT_FOUND" } });
    expect(
      (
        await runAlexaTool(
          "replay_covenant_scenario",
          {
            ...toolInputFixtures.replay_covenant_scenario,
            familyId: "other",
          },
          deps,
        )
      ).data.result,
    ).toMatchObject({ error: { reason: "MISSION_FAMILY_MISMATCH" } });

    const auditNoStore = await runAlexaTool(
      "audit_household_burden",
      toolInputFixtures.audit_household_burden,
      noMissionDeps,
    );
    expect(auditNoStore.data.ok).toBe(true);

    const handoverNoStore = await runAlexaTool(
      "generate_caregiver_handover",
      toolInputFixtures.generate_caregiver_handover,
      noMissionDeps,
    );
    expect(handoverNoStore.data.ok).toBe(true);

    const handoverWithMissions = await runAlexaTool(
      "generate_caregiver_handover",
      toolInputFixtures.generate_caregiver_handover,
      deps,
    );
    expect(handoverWithMissions.data.ok).toBe(true);

    const throwingStore = Object.assign(new FixtureMissionStore(), {
      listActiveMissions: async () => {
        throw "string-error";
      },
    });
    const nonErrorThrow = await runAlexaTool(
      "get_active_missions",
      toolInputFixtures.get_active_missions,
      {
        ...deps,
        missionStore: throwingStore,
      },
    );
    expect(nonErrorThrow.data.result).toMatchObject({
      error: { reason: "REQUEST_FAILED" },
    });

    const fixtureConflict = await missionStore.commitTransition(
      999,
      { ...missionStore.missions.get("med-mission-1")!, version: 1000 },
      {
        missionId: "med-mission-1",
        eventId: "e1",
        requestId: "r-conflict",
        requestFingerprint: "f",
        eventType: "STATE_TRANSITION",
        fromState: "ACTIVE",
        toState: "COMPLETED",
        fromVersion: 999,
        toVersion: 1000,
        actor: "adult-1",
        timestamp: "2026-10-22T17:00:00.000Z",
        explanation: { code: "TEST", metadata: {} },
      },
    );
    expect(fixtureConflict).toBe("version-conflict");

    const dupTransitionEvent = {
      missionId: "med-mission-1",
      eventId: "e-dup",
      requestId: "r-dup",
      requestFingerprint: "f",
      eventType: "STATE_TRANSITION" as const,
      fromState: "ACTIVE" as const,
      toState: "COMPLETED" as const,
      fromVersion: 1,
      toVersion: 2,
      actor: "adult-1",
      timestamp: "2026-10-22T17:00:00.000Z",
      explanation: { code: "TEST", metadata: {} },
    };
    await missionStore.commitTransition(
      1,
      {
        ...missionStore.missions.get("med-mission-1")!,
        state: "COMPLETED",
        version: 2,
      },
      dupTransitionEvent,
    );
    const fixtureDup = await missionStore.commitTransition(
      2,
      {
        ...missionStore.missions.get("med-mission-1")!,
        state: "COMPLETED",
        version: 3,
      },
      dupTransitionEvent,
    );
    expect(fixtureDup).toBe("duplicate");

    expect(
      toMcpToolResult(await runAlexaTool("create_covenant", {}, noMissionDeps))
        .isError,
    ).toBe(true);
  });
});
