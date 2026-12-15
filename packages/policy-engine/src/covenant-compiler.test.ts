import { describe, expect, it } from "vitest";
import type {
  CovenantCompilationStore,
  CovenantContract,
  CovenantDraft,
  CovenantProposal,
  CovenantType,
} from "@kithweal/shared-contracts";
import { compileCovenant } from "./covenant-compiler.js";

function proposal(overrides: Partial<CovenantProposal> = {}): CovenantProposal {
  return {
    type: "meal",
    boundRoles: [" Primary Carer ", "co_resident"],
    trigger: { code: "late arrival", params: { late_by: 45 } },
    boundary: {
      autonomousActions: ["show checklist", "record_event", "announce mission"],
      confirmationRequiredActions: ["notify role"],
    },
    sensitivity: "medium",
    missionOpenGraceMinutes: 5,
    quietHours: {
      startHH: 22,
      startMM: 0,
      endHH: 7,
      endMM: 0,
      timezone: "America/Los_Angeles",
    },
    escalationPath: [
      {
        stepIndex: 1,
        action: "notify role",
        targetRole: "co_resident",
        windowMinutes: 15,
        severity: "normal",
      },
    ],
    completionSemantics: "explicit-confirmation-required",
    ambiguityPolicy: "hold-and-retry",
    exceptions: [],
    rules: [
      {
        ruleId: "late-arrival-rule",
        description: "Re-plan when a household member is late",
        condition: { code: "late_arrival", params: { late_by: 45 } },
        escalationRule: {
          threshold: 1,
          thresholdUnit: "missed-decisions",
          escalationSteps: [
            {
              stepIndex: 1,
              action: "notify_role",
              targetRole: "co_resident",
              windowMinutes: 15,
              severity: "normal",
            },
          ],
        },
      },
    ],
    burdenPreferences: { balancePlanningLoad: true, excludedRoles: [] },
    mealModePreferences: {
      peacePriority: true,
      dietaryConstraints: ["no peanuts"],
      pantryItems: ["pasta"],
      scheduledDinnerTime: "18:30",
    },
    confidence: 0.98,
    ambiguities: [],
    ...overrides,
  };
}

class TestStore implements CovenantCompilationStore {
  active: CovenantContract | null = null;
  savedDraft: CovenantDraft | null = null;
  savedContract: CovenantContract | null = null;

  async getActiveCovenant(familyId: string, type: CovenantType) {
    return this.active?.familyId === familyId && this.active.type === type
      ? this.active
      : null;
  }

  async getCompilation() {
    return null;
  }

  async saveCompilation(
    draft: CovenantDraft,
    contract: CovenantContract | null,
  ) {
    this.savedDraft = draft;
    this.savedContract = contract;
  }
}

function dependencies(source: CovenantProposal, store = new TestStore()) {
  return {
    store,
    proposer: { propose: async () => structuredClone(source) },
    now: () => new Date("2026-10-22T10:00:00.000Z"),
    createId: () => "draft-1",
  };
}

describe("compileCovenant", () => {
  it("normalizes a complete proposal and persists raw input plus draft contract", async () => {
    const store = new TestStore();
    const result = await compileCovenant(
      {
        familyId: "family-1",
        utterance: "We need a calm dinner re-plan when someone is late.",
      },
      dependencies(proposal(), store),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.contract.status).toBe("draft");
    expect(result.contract.activatedBy).toBeNull();
    expect(result.contract.boundRoles).toEqual([
      "primary-carer",
      "co-resident",
    ]);
    expect(result.contract.trigger.code).toBe("LATE_ARRIVAL");
    expect(result.contract.mealModePreferences?.peacePriority).toBe(true);
    expect(result.contract.burdenPreferences?.balancePlanningLoad).toBe(true);
    expect(store.savedDraft?.sourceUtterance).toBe(
      "We need a calm dinner re-plan when someone is late.",
    );
    expect(store.savedContract).toEqual(result.contract);
  });

  it("rejects missing and unsafe boundary actions with stable reasons", async () => {
    const result = await compileCovenant(
      { familyId: "family-1", utterance: "Handle the issue automatically." },
      dependencies(
        proposal({
          boundary: {
            autonomousActions: ["administer medication"],
            confirmationRequiredActions: [],
          },
        }),
      ),
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toContain("UNSAFE_ACTION:ADMINISTER_MEDICATION");
    expect(result.errors).toContain("INCOMPLETE_BOUNDARY");
  });

  it("rejects ambiguous or low-confidence proposals", async () => {
    const result = await compileCovenant(
      { familyId: "family-1", utterance: "Take care of things if needed." },
      dependencies(
        proposal({ confidence: 0.55, ambiguities: ["Who may be notified?"] }),
      ),
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual(
      expect.arrayContaining([
        "MODEL_CONFIDENCE_TOO_LOW",
        "AMBIGUOUS_PROPOSAL",
      ]),
    );
  });

  it("rejects conflicting rules for the same condition", async () => {
    const first = proposal().rules[0];
    const result = await compileCovenant(
      {
        familyId: "family-1",
        utterance: "Use one rule for late dinner changes.",
      },
      dependencies(
        proposal({
          rules: [
            first,
            {
              ...first,
              ruleId: "other-late-arrival-rule",
              escalationRule: { ...first.escalationRule!, threshold: 2 },
            },
          ],
        }),
      ),
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toContain(
      "CONFLICTING_RULES:late-arrival-rule:other-late-arrival-rule",
    );
  });

  it("rejects an update that conflicts with active covenant policy", async () => {
    const store = new TestStore();
    const first = await compileCovenant(
      { familyId: "family-1", utterance: "Set the current meal rule." },
      dependencies(proposal(), store),
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    store.active = {
      ...first.contract,
      status: "active",
      activatedBy: "household-member",
    };

    const result = await compileCovenant(
      { familyId: "family-1", utterance: "Change who can be notified." },
      dependencies(
        proposal({
          boundary: {
            autonomousActions: [
              "show checklist",
              "record_event",
              "announce mission",
            ],
            confirmationRequiredActions: ["book service"],
          },
        }),
        store,
      ),
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toContain("ACTIVE_COVENANT_CONFLICT:boundary");
  });

  it("protects dignity-sensitive care covenants from prohibited escalation targets", async () => {
    const result = await compileCovenant(
      {
        familyId: "family-1",
        utterance: "Use respectful language and only notify my care partner.",
      },
      dependencies(
        proposal({
          type: "medication",
          mealModePreferences: undefined,
          dignityConstraints: {
            prohibitedPatterns: ["\\bforgot again\\b"],
            prohibitedEscalationTargets: ["co_resident"],
            fallbackTemplateKey: "care-safe-default",
          },
        }),
      ),
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toContain("DIGNITY_ESCALATION_TARGET_PROHIBITED");
  });

  it("handles missing inputs, proposer failures, schema errors, store failures, and defaults", async () => {
    const store = new TestStore();

    const missingInputs = await compileCovenant(
      { familyId: "   ", utterance: "   " },
      { proposer: { propose: async () => proposal() }, store },
    );
    expect(missingInputs.ok).toBe(false);
    if (!missingInputs.ok) {
      expect(missingInputs.errors).toEqual([
        "MISSING_FAMILY_ID",
        "MISSING_SOURCE_UTTERANCE",
      ]);
    }

    const rootInvalid = await compileCovenant(
      { familyId: "family-1", utterance: "Bad root shape" },
      dependencies("not-an-object" as unknown as CovenantProposal, store),
    );
    expect(rootInvalid.ok).toBe(false);
    if (!rootInvalid.ok) {
      expect(rootInvalid.errors).toContain("MODEL_OUTPUT_INVALID:root");
    }

    const fieldInvalid = await compileCovenant(
      { familyId: "family-1", utterance: "Missing trigger code" },
      dependencies(
        {
          ...proposal(),
          trigger: { params: {} },
        } as unknown as CovenantProposal,
        store,
      ),
    );
    expect(fieldInvalid.ok).toBe(false);
    if (!fieldInvalid.ok) {
      expect(fieldInvalid.errors).toContain(
        "MODEL_OUTPUT_INVALID:trigger.code",
      );
    }

    const proposerThrows = await compileCovenant(
      { familyId: "family-1", utterance: "Provider error" },
      {
        proposer: {
          propose: async () => {
            throw new Error("bedrock down");
          },
        },
        store,
      },
    );
    expect(proposerThrows.ok).toBe(false);
    if (!proposerThrows.ok) {
      expect(proposerThrows.errors).toContain("PROPOSAL_PROVIDER_FAILED");
    }

    const lookupThrows = await compileCovenant(
      { familyId: "family-1", utterance: "Lookup error" },
      {
        proposer: { propose: async () => proposal() },
        store: {
          getActiveCovenant: async () => {
            throw new Error("ddb down");
          },
          getCompilation: async () => null,
          saveCompilation: async () => undefined,
        },
      },
    );
    expect(lookupThrows.ok).toBe(false);
    if (!lookupThrows.ok) {
      expect(lookupThrows.errors).toContain("ACTIVE_COVENANT_LOOKUP_FAILED");
    }

    const invalidActiveVersion = new TestStore();
    const seeded = await compileCovenant(
      { familyId: "family-1", utterance: "Seed active" },
      dependencies(proposal(), invalidActiveVersion),
    );
    expect(seeded.ok).toBe(true);
    if (seeded.ok) {
      invalidActiveVersion.active = { ...seeded.contract, version: -1 };
    }
    const contractInvalid = await compileCovenant(
      { familyId: "family-1", utterance: "Bad active version" },
      dependencies(proposal(), invalidActiveVersion),
    );
    expect(contractInvalid.ok).toBe(false);
    if (!contractInvalid.ok) {
      expect(contractInvalid.errors).toContain(
        "NORMALIZED_CONTRACT_INVALID:version",
      );
    }

    const draftInvalid = await compileCovenant(
      { familyId: "family-1", utterance: "Bad draft id" },
      {
        proposer: { propose: async () => proposal() },
        store,
        createId: () => 123 as unknown as string,
      },
    );
    expect(draftInvalid.ok).toBe(false);
    if (!draftInvalid.ok) {
      expect(draftInvalid.errors).toEqual(["DRAFT_RECORD_INVALID"]);
    }

    const saveThrows = await compileCovenant(
      { familyId: "family-1", utterance: "Save fails" },
      {
        proposer: { propose: async () => proposal() },
        store: {
          getActiveCovenant: async () => null,
          getCompilation: async () => null,
          saveCompilation: async () => {
            throw new Error("write failed");
          },
        },
      },
    );
    expect(saveThrows.ok).toBe(false);
    if (!saveThrows.ok) {
      expect(saveThrows.errors).toEqual(["PERSISTENCE_FAILED"]);
    }
  });
});
