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

  it("validates high sensitivity, checklist completion, timeout completion, quiet hours override, and medication dignity", () => {
    const validHigh = normalizeAndValidateCovenant(
      proposal({
        type: "medication",
        sensitivity: "high",
        missionOpenGraceMinutes: undefined,
        boundary: {
          autonomousActions: ["record_event"],
          confirmationRequiredActions: ["open_mission"],
        },
        quietHours: {
          startHH: 22,
          startMM: 0,
          endHH: 7,
          endMM: 0,
          timezone: "America/Los_Angeles",
          override: "urgent_only",
        },
        completionSemantics: "timeout_with_no_escalation",
        completionTimeoutMinutes: 30,
        ambiguityPolicy: "escalate_on_unresolved",
        dignityConstraints: {
          prohibitedPatterns: ["shame"],
          prohibitedEscalationTargets: ["guest"],
          fallbackTemplateKey: "gentle-care",
        },
        rules: [
          {
            ruleId: "med-rule",
            description: "Confirm medication calmly",
            condition: {
              code: "dose_due",
              params: { flag: true, window: "evening" },
            },
            checklistSteps: ["check_box"],
            escalationRule: {
              threshold: 1,
              thresholdUnit: "missed-dose",
              fastEscalation: true,
              fastEscalationCondition: "high_risk",
              escalationSteps: [
                {
                  stepIndex: 1,
                  action: "remind_role",
                  targetRole: "primary_carer",
                  windowMinutes: 10,
                  severity: "urgent",
                },
              ],
            },
          },
        ],
      }),
    );
    expect(validHigh.errors).toEqual([]);
    expect(validHigh.fields?.quietHours?.override).toBe("URGENT_ONLY");
    expect(validHigh.fields?.rules[0]?.checklistSteps).toEqual(["CHECK_BOX"]);

    const checklistValid = normalizeAndValidateCovenant(
      proposal({
        completionSemantics: "all-checklist-steps-confirmed",
        rules: [
          {
            ruleId: "checklist-rule",
            description: "Checklist steps",
            condition: { code: "check", params: {} },
            checklistSteps: ["step_one"],
          },
          {
            ruleId: "checklist-rule-2",
            description: "Checklist steps",
            condition: { code: "check", params: {} },
            checklistSteps: ["step_one"],
          },
        ],
      }),
    );
    expect(checklistValid.errors).toEqual([]);
  });

  it("catches all structural, condition, rule, quietHours, dignity, burden, meal, and active-conflict errors", () => {
    const base = proposal();
    const invalid = normalizeAndValidateCovenant(
      proposal({
        type: "electrical",
        boundRoles: ["", "123", "parent", "Parent"],
        trigger: { code: "", params: { "1bad": 1 } },
        boundary: {
          autonomousActions: ["show_checklist"],
          confirmationRequiredActions: ["unlock_door", "call_friend"],
        },
        sensitivity: "extreme",
        missionOpenGraceMinutes: 5,
        quietHours: undefined,
        escalationPath: [
          {
            stepIndex: 0,
            action: "perform_repair",
            targetRole: "123",
            windowMinutes: -1,
            severity: "critical",
          },
          {
            stepIndex: 1,
            action: "fly_away",
            targetRole: "unbound-role",
            windowMinutes: 5,
            severity: "normal",
          },
        ],
        completionSemantics: "all-checklist-steps-confirmed",
        completionTimeoutMinutes: 10,
        ambiguityPolicy: "guess",
        exceptions: [
          {
            exceptionId: "exc-1",
            condition: { code: "123", params: {} },
            overrides: { x: 1 },
            activatedBy: "parent",
          },
        ],
        rules: [
          {
            ruleId: "---",
            description: "   ",
            condition: { code: "123", params: {} },
            checklistSteps: ["   "],
            escalationRule: {
              threshold: 0,
              thresholdUnit: "   ",
              fastEscalation: true,
              escalationSteps: [
                {
                  stepIndex: 2,
                  action: "notify_role",
                  targetRole: "unbound-role",
                  windowMinutes: 5,
                  severity: "normal",
                },
              ],
            },
          },
          {
            ruleId: "dup-id",
            description: "First",
            condition: {
              code: "A",
              params: { u: undefined as unknown as string },
            },
            checklistSteps: ["step_a"],
          },
          {
            ruleId: "dup-id",
            description: "Second",
            condition: { code: "A", params: {} },
            checklistSteps: ["step_b"],
          },
        ],
        dignityConstraints: {
          prohibitedPatterns: ["[", "(a+)+", "x".repeat(121)],
          prohibitedEscalationTargets: ["123", "unbound-role"],
          fallbackTemplateKey: "   ",
        },
        burdenPreferences: {
          balancePlanningLoad: true,
          excludedRoles: ["123", "unbound-role"],
        },
        mealModePreferences: {
          peacePriority: true,
          dietaryConstraints: [],
          pantryItems: [],
          scheduledDinnerTime: "99:99",
        },
        confidence: 2,
      }),
    );

    expect(invalid.fields).toBeNull();
    expect(invalid.errors).toEqual(
      expect.arrayContaining([
        "UNSUPPORTED_COVENANT_TYPE",
        "MISSING_BOUND_ROLES",
        "INVALID_BOUND_ROLE",
        "DUPLICATE_BOUND_ROLES",
        "INVALID_SENSITIVITY",
        "UNEXPECTED_MISSION_OPEN_GRACE",
        "UNSAFE_ACTION:UNLOCK_DOOR",
        "UNSUPPORTED_CONFIRMATION_ACTION:CALL_FRIEND",
        "INVALID_CONDITION_CODE:trigger",
        "INVALID_CONDITION_PARAMETER:trigger",
        "MISSING_TRIGGER",
        "MISSING_QUIET_HOURS",
        "INVALID_RULE_ID",
        "MISSING_RULE_DESCRIPTION:",
        "INVALID_ESCALATION_THRESHOLD:",
        "MISSING_ESCALATION_THRESHOLD_UNIT:",
        "FAST_ESCALATION_CONDITION_REQUIRED:",
        "INVALID_CHECKLIST_STEP:",
        "DUPLICATE_RULE_ID",
        "CONFLICTING_RULES:dup-id:dup-id",
        "INVALID_ESCALATION_INDEX:path-1",
        "INVALID_ESCALATION_WINDOW:path-1",
        "UNSAFE_ESCALATION_ACTION:PERFORM_REPAIR",
        "INVALID_ESCALATION_TARGET:path-1",
        "INVALID_ESCALATION_SEVERITY:path-1",
        "UNSUPPORTED_ESCALATION_ACTION:FLY_AWAY",
        "ESCALATION_STEP_INDEX_GAP:step1",
        "ESCALATION_STEP_INDEX_GAP:-step1",
        "ESCALATION_TARGET_NOT_BOUND:unbound-role",
        "UNEXPECTED_COMPLETION_TIMEOUT",
        "INVALID_AMBIGUITY_POLICY",
        "INVALID_MODEL_CONFIDENCE",
        "INVALID_DIGNITY_PATTERN",
        "UNSAFE_DIGNITY_PATTERN",
        "MISSING_DIGNITY_FALLBACK",
        "INVALID_DIGNITY_ESCALATION_TARGET",
        "DIGNITY_ESCALATION_TARGET_PROHIBITED",
        "UNSUPPORTED_EXCEPTIONS",
        "INVALID_BURDEN_ROLE",
        "BURDEN_ROLE_NOT_BOUND",
        "INAPPLICABLE_MEAL_PREFERENCES",
        "INVALID_SCHEDULED_DINNER_TIME",
      ]),
    );

    const missingChecklist = normalizeAndValidateCovenant(
      proposal({
        type: "medication",
        sensitivity: "high",
        missionOpenGraceMinutes: undefined,
        boundary: {
          autonomousActions: ["record_event"],
          confirmationRequiredActions: ["open_mission"],
        },
        completionSemantics: "all-checklist-steps-confirmed",
        rules: [],
        dignityConstraints: undefined,
        quietHours: {
          startHH: 25,
          startMM: 0,
          endHH: 25,
          endMM: 0,
          timezone: "Invalid/Zone",
        },
      }),
    );
    expect(missingChecklist.errors).toEqual(
      expect.arrayContaining([
        "MISSING_RULES",
        "CHECKLIST_STEPS_REQUIRED_BUT_MISSING",
        "MISSING_DIGNITY_CONSTRAINTS",
        "INVALID_QUIET_HOURS_TIME",
        "INVALID_QUIET_HOURS_RANGE",
        "INVALID_QUIET_HOURS_TIMEZONE",
      ]),
    );

    const medHighMediumErrors = normalizeAndValidateCovenant(
      proposal({
        sensitivity: "high",
        missionOpenGraceMinutes: undefined,
        completionSemantics: "timeout-with-no-escalation",
        completionTimeoutMinutes: 0,
        dignityConstraints: {
          prohibitedPatterns: [],
          prohibitedEscalationTargets: [],
          fallbackTemplateKey: "ok",
        },
      }),
    );
    expect(medHighMediumErrors.errors).toEqual(
      expect.arrayContaining([
        "HIGH_SENSITIVITY_CONFIRMATION_REQUIRED",
        "COMPLETION_TIMEOUT_REQUIRED",
        "MISSING_DIGNITY_PATTERNS",
      ]),
    );

    const mediumMissing = normalizeAndValidateCovenant(
      proposal({
        sensitivity: "medium",
        missionOpenGraceMinutes: 0,
        boundary: {
          autonomousActions: ["show_checklist"],
          confirmationRequiredActions: ["notify_role"],
        },
        completionSemantics: "invalid-sem",
      }),
    );
    expect(mediumMissing.errors).toEqual(
      expect.arrayContaining([
        "MEDIUM_SENSITIVITY_ANNOUNCEMENT_REQUIRED",
        "MEDIUM_SENSITIVITY_GRACE_REQUIRED",
        "INVALID_COMPLETION_SEMANTICS",
      ]),
    );

    const activeBase = normalizeAndValidateCovenant(base);
    expect(activeBase.fields).not.toBeNull();
    const activeContract = {
      ...activeBase.fields!,
      familyId: "family-1",
      covenantId: "cov-1",
      version: 1,
      activatedBy: "parent",
      createdAt: "2026-10-22T10:00:00.000Z",
      status: "active" as const,
      missionOpenGraceMinutes: 5,
    };

    const differentTrigger = normalizeAndValidateCovenant(
      proposal({ trigger: { code: "other_trigger", params: {} } }),
      activeContract,
    );
    expect(differentTrigger.errors).toEqual([]);

    const conflicts = normalizeAndValidateCovenant(
      proposal({
        sensitivity: "low",
        missionOpenGraceMinutes: undefined,
        completionSemantics: "timeout-with-no-escalation",
        completionTimeoutMinutes: 15,
        rules: [
          {
            ...base.rules[0]!,
            condition: { code: "different", params: {} },
          },
        ],
      }),
      activeContract,
    );
    expect(conflicts.errors).toEqual(
      expect.arrayContaining([
        "ACTIVE_COVENANT_CONFLICT:sensitivity",
        "ACTIVE_COVENANT_CONFLICT:missionOpenGraceMinutes",
        "ACTIVE_COVENANT_CONFLICT:completionSemantics",
        "ACTIVE_COVENANT_CONFLICT:rules.late-arrival.missing",
      ]),
    );

    const ruleEscalationConflict = normalizeAndValidateCovenant(
      proposal({
        rules: [
          {
            ...base.rules[0]!,
            escalationRule: undefined,
          },
        ],
      }),
      activeContract,
    );
    expect(ruleEscalationConflict.errors).toContain(
      "ACTIVE_COVENANT_CONFLICT:rules.late-arrival.escalationRule",
    );

    const activeNoEscalation = normalizeAndValidateCovenant(
      proposal({
        rules: [{ ...base.rules[0]!, escalationRule: undefined }],
      }),
    );
    const activeNoEscContract = {
      ...activeContract,
      missionOpenGraceMinutes: undefined,
      rules: activeNoEscalation.fields!.rules,
    };
    const bothNoEscalation = normalizeAndValidateCovenant(
      proposal({
        rules: [{ ...base.rules[0]!, escalationRule: undefined }],
      }),
      activeNoEscContract,
    );
    expect(bothNoEscalation.errors).toEqual([]);

    const checklistMismatchWithUndefined = normalizeAndValidateCovenant(
      proposal({
        rules: [
          {
            ruleId: "r-one",
            description: "First",
            condition: { code: "C1", params: {} },
          },
          {
            ruleId: "r-two",
            description: "Second",
            condition: { code: "C1", params: {} },
            checklistSteps: ["step_one"],
          },
          {
            ruleId: "r-three",
            description: "Third",
            condition: { code: "C1", params: {} },
          },
        ],
      }),
    );
    expect(checklistMismatchWithUndefined.errors).toContain(
      "CONFLICTING_RULES:r-one:r-two",
    );
    expect(checklistMismatchWithUndefined.errors).toContain(
      "CONFLICTING_RULES:r-two:r-three",
    );
  });
});
