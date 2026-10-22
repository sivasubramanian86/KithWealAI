import { describe, expect, it } from "vitest";
import type { CovenantProposal } from "@kithweal/shared-contracts";
import { normalizeAndValidateCovenant } from "./covenant-validator.js";

function proposal(overrides: Partial<CovenantProposal> = {}): CovenantProposal {
  return {
    type: "meal",
    boundRoles: [" Primary Carer ", "co_resident"],
    trigger: { code: "late arrival", params: { late_by: 30 } },
    boundary: {
      autonomousActions: ["show checklist", "announce mission"],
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
        ruleId: "late-arrival",
        description: "Re-plan when a household member is late",
        condition: { code: "late arrival", params: { late_by: 30 } },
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
    confidence: 0.98,
    ambiguities: [],
    ...overrides,
  };
}

describe("normalizeAndValidateCovenant", () => {
  it("normalizes roles, action codes, and conditions", () => {
    const result = normalizeAndValidateCovenant(proposal());

    expect(result.errors).toEqual([]);
    expect(result.fields?.boundRoles).toEqual(["primary-carer", "co-resident"]);
    expect(result.fields?.trigger.code).toBe("LATE_ARRIVAL");
    expect(result.fields?.boundary.autonomousActions).toEqual([
      "SHOW_CHECKLIST",
      "ANNOUNCE_MISSION",
    ]);
  });

  it("rejects unsafe and unsupported autonomous actions", () => {
    const result = normalizeAndValidateCovenant(
      proposal({
        boundary: {
          autonomousActions: ["administer medication", "call a locksmith"],
          confirmationRequiredActions: ["notify role"],
        },
      }),
    );

    expect(result.errors).toContain("UNSAFE_ACTION:ADMINISTER_MEDICATION");
    expect(result.errors).toContain(
      "UNSUPPORTED_AUTONOMOUS_ACTION:CALL_A_LOCKSMITH",
    );
  });

  it("rejects incomplete or conflicting action boundaries", () => {
    const incomplete = normalizeAndValidateCovenant(
      proposal({
        boundary: { autonomousActions: [], confirmationRequiredActions: [] },
      }),
    );
    const conflicting = normalizeAndValidateCovenant(
      proposal({
        boundary: {
          autonomousActions: ["notify role"],
          confirmationRequiredActions: ["notify role"],
        },
      }),
    );

    expect(incomplete.errors).toContain("INCOMPLETE_BOUNDARY");
    expect(conflicting.errors).toContain("CONFLICTING_BOUNDARY_ACTION");
  });

  it("rejects prohibited dignity escalation targets", () => {
    const result = normalizeAndValidateCovenant(
      proposal({
        dignityConstraints: {
          prohibitedPatterns: ["\\bforgot again\\b"],
          prohibitedEscalationTargets: ["co_resident"],
          fallbackTemplateKey: "care-safe-default",
        },
      }),
    );

    expect(result.errors).toContain("DIGNITY_ESCALATION_TARGET_PROHIBITED");
  });

  it("rejects low-confidence and ambiguous proposals", () => {
    const result = normalizeAndValidateCovenant(
      proposal({ confidence: 0.4, ambiguities: ["Who can be notified?"] }),
    );

    expect(result.errors).toEqual(
      expect.arrayContaining([
        "MODEL_CONFIDENCE_TOO_LOW",
        "AMBIGUOUS_PROPOSAL",
      ]),
    );
  });

  it("rejects rules with the same condition but conflicting escalation", () => {
    const current = proposal().rules[0]!;
    const result = normalizeAndValidateCovenant(
      proposal({
        rules: [
          current,
          {
            ...current,
            ruleId: "other-late-arrival",
            escalationRule: {
              ...current.escalationRule!,
              threshold: 2,
            },
          },
        ],
      }),
    );

    expect(result.errors).toContain(
      "CONFLICTING_RULES:late-arrival:other-late-arrival",
    );
  });
});
