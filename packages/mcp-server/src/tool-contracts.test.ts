import { describe, expect, it } from "vitest";
import { alexaToolContracts, type AlexaToolName } from "./tool-contracts.js";
import { runAlexaTool, toMcpToolResult } from "./tool-handlers.js";
import {
  createFixtureDependencies,
  toolInputFixtures,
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
});
