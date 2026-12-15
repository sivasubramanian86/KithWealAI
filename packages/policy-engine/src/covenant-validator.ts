import type {
  CovenantContract,
  CovenantProposal,
  CovenantType,
  Condition,
  EscalationStep,
} from "@kithweal/shared-contracts";

const completionSemantics = [
  "explicit-confirmation-required",
  "timeout-with-no-escalation",
  "all-checklist-steps-confirmed",
] as const;
const autonomousActions = new Set([
  "RECORD_EVENT",
  "OFFER_REMINDER",
  "SHOW_CHECKLIST",
  "PROPOSE_NEXT_STEP",
  "REQUEST_CONFIRMATION",
  "ANNOUNCE_MISSION",
]);
const confirmationActions = new Set([
  "NOTIFY_ROLE",
  "BOOK_SERVICE",
  "SHARE_SENSITIVE_INFORMATION",
  "OPEN_MISSION",
]);
const escalationActions = new Set([
  "NOTIFY_ROLE",
  "REMIND_ROLE",
  "REQUEST_CONFIRMATION",
]);
const forbiddenActions = new Set([
  "ADMINISTER_MEDICATION",
  "DIAGNOSE_CONDITION",
  "DISPATCH_EMERGENCY_SERVICES",
  "UNLOCK_DOOR",
  "PERFORM_REPAIR",
]);

type NormalizedFields = Omit<
  CovenantContract,
  "familyId" | "covenantId" | "version" | "activatedBy" | "createdAt" | "status"
>;

export interface ValidationResult {
  fields: NormalizedFields | null;
  errors: string[];
}

function text(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function code(value: string): string {
  return text(value)
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[\s-]+/g, "_")
    .toUpperCase();
}

function role(value: string): string {
  return text(value)
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function isRole(value: string): boolean {
  return /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(value);
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableJson(entry)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function unique<T>(items: T[]): T[] {
  return [...new Set(items)];
}

function normalizeCondition(
  input: Condition,
  errors: string[],
  label: string,
): Condition {
  const normalizedCode = code(input.code);
  if (!/^[A-Z][A-Z0-9_]*$/.test(normalizedCode))
    errors.push(`INVALID_CONDITION_CODE:${label}`);
  const params = Object.fromEntries(
    Object.entries(input.params)
      .map(
        ([key, value]) =>
          [code(key), typeof value === "string" ? text(value) : value] as const,
      )
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  if (Object.keys(params).some((key) => !/^[A-Z][A-Z0-9_]*$/.test(key))) {
    errors.push(`INVALID_CONDITION_PARAMETER:${label}`);
  }
  return { code: normalizedCode, params };
}

function normalizeStep(
  step: EscalationStep,
  errors: string[],
  label: string,
): EscalationStep {
  const action = code(step.action);
  const targetRole = role(step.targetRole);
  const severity = text(step.severity).toLowerCase();
  if (!Number.isInteger(step.stepIndex) || step.stepIndex < 1)
    errors.push(`INVALID_ESCALATION_INDEX:${label}`);
  if (!Number.isInteger(step.windowMinutes) || step.windowMinutes < 0)
    errors.push(`INVALID_ESCALATION_WINDOW:${label}`);
  if (!escalationActions.has(action)) {
    errors.push(
      `${forbiddenActions.has(action) ? "UNSAFE_ESCALATION_ACTION" : "UNSUPPORTED_ESCALATION_ACTION"}:${action}`,
    );
  }
  if (!isRole(targetRole)) errors.push(`INVALID_ESCALATION_TARGET:${label}`);
  if (severity !== "normal" && severity !== "urgent")
    errors.push(`INVALID_ESCALATION_SEVERITY:${label}`);
  return { ...step, action, targetRole, severity } as EscalationStep;
}

function normalizeRule(
  rule: CovenantProposal["rules"][number],
  errors: string[],
) {
  const ruleId = role(rule.ruleId);
  const normalized = {
    ...rule,
    ruleId,
    description: text(rule.description),
    condition: normalizeCondition(rule.condition, errors, ruleId || "rule"),
    checklistSteps: rule.checklistSteps?.map(code),
    escalationRule: rule.escalationRule
      ? {
          ...rule.escalationRule,
          thresholdUnit: code(rule.escalationRule.thresholdUnit),
          escalationSteps: rule.escalationRule.escalationSteps.map(
            (step, index) =>
              normalizeStep(step, errors, `${ruleId}:rule-step-${index + 1}`),
          ),
          fastEscalationCondition: rule.escalationRule.fastEscalationCondition
            ? code(rule.escalationRule.fastEscalationCondition)
            : undefined,
        }
      : undefined,
  };
  if (!ruleId) errors.push("INVALID_RULE_ID");
  if (!normalized.description)
    errors.push(`MISSING_RULE_DESCRIPTION:${ruleId}`);
  if (
    !Number.isFinite(rule.escalationRule?.threshold ?? 1) ||
    (rule.escalationRule && rule.escalationRule.threshold <= 0)
  ) {
    errors.push(`INVALID_ESCALATION_THRESHOLD:${ruleId}`);
  }
  if (rule.escalationRule && !normalized.escalationRule?.thresholdUnit) {
    errors.push(`MISSING_ESCALATION_THRESHOLD_UNIT:${ruleId}`);
  }
  if (
    rule.escalationRule?.fastEscalation &&
    !normalized.escalationRule?.fastEscalationCondition
  ) {
    errors.push(`FAST_ESCALATION_CONDITION_REQUIRED:${ruleId}`);
  }
  if (normalized.checklistSteps?.some((step) => !step))
    errors.push(`INVALID_CHECKLIST_STEP:${ruleId}`);
  return normalized;
}

function conditionKey(condition: Condition): string {
  return JSON.stringify({ code: condition.code, params: condition.params });
}

function compareRules(
  proposal: NormalizedFields,
  active: CovenantContract | null,
  errors: string[],
) {
  if (
    !active ||
    active.type !== proposal.type ||
    conditionKey(active.trigger) !== conditionKey(proposal.trigger)
  )
    return;

  if (stableJson(active.boundary) !== stableJson(proposal.boundary))
    errors.push("ACTIVE_COVENANT_CONFLICT:boundary");
  if (active.sensitivity !== proposal.sensitivity)
    errors.push("ACTIVE_COVENANT_CONFLICT:sensitivity");
  if (active.missionOpenGraceMinutes !== proposal.missionOpenGraceMinutes) {
    errors.push("ACTIVE_COVENANT_CONFLICT:missionOpenGraceMinutes");
  }
  if (active.completionSemantics !== proposal.completionSemantics) {
    errors.push("ACTIVE_COVENANT_CONFLICT:completionSemantics");
  }

  for (const current of active.rules) {
    const proposed = proposal.rules.find(
      (candidate) =>
        conditionKey(candidate.condition) === conditionKey(current.condition),
    );
    if (!proposed) {
      errors.push(`ACTIVE_COVENANT_CONFLICT:rules.${current.ruleId}.missing`);
    } else if (
      stableJson(current.escalationRule ?? null) !==
      stableJson(proposed.escalationRule ?? null)
    ) {
      errors.push(
        `ACTIVE_COVENANT_CONFLICT:rules.${current.ruleId}.escalationRule`,
      );
    }
  }
}

export function normalizeAndValidateCovenant(
  proposal: CovenantProposal,
  activeCovenant: CovenantContract | null = null,
): ValidationResult {
  const errors: string[] = [];
  const type = text(proposal.type).toLowerCase() as CovenantType;
  if (!["plumbing", "medication", "meal"].includes(type))
    errors.push("UNSUPPORTED_COVENANT_TYPE");

  const boundRoles = unique(proposal.boundRoles.map(role));
  if (boundRoles.length === 0 || boundRoles.some((entry) => !entry))
    errors.push("MISSING_BOUND_ROLES");
  if (boundRoles.some((entry) => !isRole(entry)))
    errors.push("INVALID_BOUND_ROLE");
  if (boundRoles.length !== proposal.boundRoles.length)
    errors.push("DUPLICATE_BOUND_ROLES");

  const autonomous = unique(proposal.boundary.autonomousActions.map(code));
  const confirmation = unique(
    proposal.boundary.confirmationRequiredActions.map(code),
  );
  const sensitivity = text(proposal.sensitivity).toLowerCase();
  if (!(["low", "medium", "high"] as string[]).includes(sensitivity))
    errors.push("INVALID_SENSITIVITY");
  if (sensitivity === "high" && !confirmation.includes("OPEN_MISSION")) {
    errors.push("HIGH_SENSITIVITY_CONFIRMATION_REQUIRED");
  }
  if (sensitivity === "medium") {
    if (!autonomous.includes("ANNOUNCE_MISSION"))
      errors.push("MEDIUM_SENSITIVITY_ANNOUNCEMENT_REQUIRED");
    if (
      typeof proposal.missionOpenGraceMinutes !== "number" ||
      !Number.isInteger(proposal.missionOpenGraceMinutes) ||
      proposal.missionOpenGraceMinutes < 1
    ) {
      errors.push("MEDIUM_SENSITIVITY_GRACE_REQUIRED");
    }
  } else if (proposal.missionOpenGraceMinutes !== undefined) {
    errors.push("UNEXPECTED_MISSION_OPEN_GRACE");
  }

  for (const action of autonomous) {
    if (!autonomousActions.has(action)) {
      errors.push(
        `${forbiddenActions.has(action) ? "UNSAFE_ACTION" : "UNSUPPORTED_AUTONOMOUS_ACTION"}:${action}`,
      );
    }
  }
  for (const action of confirmation) {
    if (!confirmationActions.has(action)) {
      errors.push(
        `${forbiddenActions.has(action) ? "UNSAFE_ACTION" : "UNSUPPORTED_CONFIRMATION_ACTION"}:${action}`,
      );
    }
  }
  if (autonomous.length === 0 || confirmation.length === 0)
    errors.push("INCOMPLETE_BOUNDARY");
  if (autonomous.some((action) => confirmation.includes(action)))
    errors.push("CONFLICTING_BOUNDARY_ACTION");

  const trigger = normalizeCondition(proposal.trigger, errors, "trigger");
  if (!trigger.code) errors.push("MISSING_TRIGGER");
  if (!proposal.quietHours) errors.push("MISSING_QUIET_HOURS");
  const normalizedRules = proposal.rules.map((rule) =>
    normalizeRule(rule, errors),
  );
  if (normalizedRules.length === 0) errors.push("MISSING_RULES");
  if (
    new Set(normalizedRules.map((rule) => rule.ruleId)).size !==
    normalizedRules.length
  )
    errors.push("DUPLICATE_RULE_ID");

  for (let i = 0; i < normalizedRules.length; i += 1) {
    for (let j = i + 1; j < normalizedRules.length; j += 1) {
      const first = normalizedRules[i];
      const second = normalizedRules[j];
      if (conditionKey(first.condition) !== conditionKey(second.condition))
        continue;
      if (
        stableJson(first.escalationRule ?? null) !==
          stableJson(second.escalationRule ?? null) ||
        stableJson(first.checklistSteps ?? null) !==
          stableJson(second.checklistSteps ?? null)
      ) {
        errors.push(`CONFLICTING_RULES:${first.ruleId}:${second.ruleId}`);
      }
    }
  }

  const escalationPath = proposal.escalationPath.map((step, index) =>
    normalizeStep(step, errors, `path-${index + 1}`),
  );
  escalationPath.forEach((step, index) => {
    if (step.stepIndex !== index + 1)
      errors.push(`ESCALATION_STEP_INDEX_GAP:step${index + 1}`);
    if (!boundRoles.includes(step.targetRole))
      errors.push(`ESCALATION_TARGET_NOT_BOUND:${step.targetRole}`);
  });
  normalizedRules.forEach((rule) => {
    rule.escalationRule?.escalationSteps.forEach((step, index) => {
      if (step.stepIndex !== index + 1)
        errors.push(
          `ESCALATION_STEP_INDEX_GAP:${rule.ruleId}-step${index + 1}`,
        );
      if (!boundRoles.includes(step.targetRole))
        errors.push(`ESCALATION_TARGET_NOT_BOUND:${step.targetRole}`);
    });
  });

  const completion = text(proposal.completionSemantics)
    .toLowerCase()
    .replaceAll("_", "-");
  if (!(completionSemantics as readonly string[]).includes(completion))
    errors.push("INVALID_COMPLETION_SEMANTICS");
  if (completion === "timeout-with-no-escalation") {
    if (
      typeof proposal.completionTimeoutMinutes !== "number" ||
      !Number.isInteger(proposal.completionTimeoutMinutes) ||
      proposal.completionTimeoutMinutes < 1
    ) {
      errors.push("COMPLETION_TIMEOUT_REQUIRED");
    }
  } else if (proposal.completionTimeoutMinutes !== undefined) {
    errors.push("UNEXPECTED_COMPLETION_TIMEOUT");
  }
  if (
    completion === "all-checklist-steps-confirmed" &&
    normalizedRules.every((rule) => !rule.checklistSteps?.length)
  ) {
    errors.push("CHECKLIST_STEPS_REQUIRED_BUT_MISSING");
  }

  const ambiguityPolicy = text(proposal.ambiguityPolicy)
    .toLowerCase()
    .replaceAll("_", "-");
  if (
    ambiguityPolicy !== "escalate-on-unresolved" &&
    ambiguityPolicy !== "hold-and-retry"
  ) {
    errors.push("INVALID_AMBIGUITY_POLICY");
  }
  if (
    !Number.isFinite(proposal.confidence) ||
    proposal.confidence < 0 ||
    proposal.confidence > 1
  ) {
    errors.push("INVALID_MODEL_CONFIDENCE");
  } else if (proposal.confidence < 0.8) errors.push("MODEL_CONFIDENCE_TOO_LOW");
  if (proposal.ambiguities.some((entry) => text(entry)))
    errors.push("AMBIGUOUS_PROPOSAL");

  let quietHours: NormalizedFields["quietHours"];
  if (proposal.quietHours) {
    const q = proposal.quietHours;
    if (
      ![q.startHH, q.startMM, q.endHH, q.endMM].every(Number.isInteger) ||
      q.startHH < 0 ||
      q.startHH > 23 ||
      q.endHH < 0 ||
      q.endHH > 23 ||
      q.startMM < 0 ||
      q.startMM > 59 ||
      q.endMM < 0 ||
      q.endMM > 59
    )
      errors.push("INVALID_QUIET_HOURS_TIME");
    if (q.startHH === q.endHH && q.startMM === q.endMM)
      errors.push("INVALID_QUIET_HOURS_RANGE");
    try {
      new Intl.DateTimeFormat("en", { timeZone: text(q.timezone) });
    } catch {
      errors.push("INVALID_QUIET_HOURS_TIMEZONE");
    }
    quietHours = {
      ...q,
      timezone: text(q.timezone),
      override: q.override ? code(q.override) : undefined,
    };
  }

  let dignityConstraints: NormalizedFields["dignityConstraints"];
  if (proposal.dignityConstraints) {
    const patterns = proposal.dignityConstraints.prohibitedPatterns.map(
      (pattern) => pattern.trim(),
    );
    for (const pattern of patterns) {
      if (pattern.length > 120 || /\([^)]*[+*{][^)]*\)[+*{]/.test(pattern)) {
        errors.push("UNSAFE_DIGNITY_PATTERN");
        continue;
      }
      try {
        new RegExp(pattern, "i");
      } catch {
        errors.push("INVALID_DIGNITY_PATTERN");
      }
    }
    dignityConstraints = {
      prohibitedPatterns: unique(patterns),
      prohibitedEscalationTargets: unique(
        proposal.dignityConstraints.prohibitedEscalationTargets.map(role),
      ),
      fallbackTemplateKey: code(
        proposal.dignityConstraints.fallbackTemplateKey,
      ).toLowerCase(),
    };
    if (!dignityConstraints.fallbackTemplateKey)
      errors.push("MISSING_DIGNITY_FALLBACK");
    if (dignityConstraints.prohibitedPatterns.length === 0)
      errors.push("MISSING_DIGNITY_PATTERNS");
    if (
      dignityConstraints.prohibitedEscalationTargets.some(
        (entry) => !isRole(entry),
      )
    ) {
      errors.push("INVALID_DIGNITY_ESCALATION_TARGET");
    }
    if (
      [
        ...escalationPath,
        ...normalizedRules.flatMap(
          (rule) => rule.escalationRule?.escalationSteps ?? [],
        ),
      ].some((step) =>
        dignityConstraints?.prohibitedEscalationTargets.includes(
          step.targetRole,
        ),
      )
    )
      errors.push("DIGNITY_ESCALATION_TARGET_PROHIBITED");
  }
  if (type === "medication" && !dignityConstraints)
    errors.push("MISSING_DIGNITY_CONSTRAINTS");
  if (proposal.exceptions.length > 0) errors.push("UNSUPPORTED_EXCEPTIONS");

  let burdenPreferences: NormalizedFields["burdenPreferences"];
  if (proposal.burdenPreferences) {
    const excludedRoles = unique(
      proposal.burdenPreferences.excludedRoles.map(role),
    );
    if (excludedRoles.some((entry) => !isRole(entry)))
      errors.push("INVALID_BURDEN_ROLE");
    if (excludedRoles.some((entry) => !boundRoles.includes(entry)))
      errors.push("BURDEN_ROLE_NOT_BOUND");
    burdenPreferences = { ...proposal.burdenPreferences, excludedRoles };
  }

  let mealModePreferences: NormalizedFields["mealModePreferences"];
  if (proposal.mealModePreferences) {
    const meal = proposal.mealModePreferences;
    if (type !== "meal") errors.push("INAPPLICABLE_MEAL_PREFERENCES");
    if (
      meal.scheduledDinnerTime &&
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(meal.scheduledDinnerTime)
    ) {
      errors.push("INVALID_SCHEDULED_DINNER_TIME");
    }
    mealModePreferences = {
      ...meal,
      dietaryConstraints: unique(meal.dietaryConstraints.map(code)),
      pantryItems: unique(meal.pantryItems.map(code)),
    };
  }

  const fields: NormalizedFields = {
    type,
    boundRoles,
    trigger,
    boundary: {
      autonomousActions: autonomous,
      confirmationRequiredActions: confirmation,
    },
    sensitivity,
    quietHours,
    escalationPath,
    completionSemantics: completion,
    completionTimeoutMinutes: proposal.completionTimeoutMinutes,
    ambiguityPolicy,
    exceptions: proposal.exceptions.map((exception) => ({
      ...exception,
      exceptionId: role(exception.exceptionId),
      condition: normalizeCondition(
        exception.condition,
        errors,
        exception.exceptionId,
      ),
      activatedBy: role(exception.activatedBy),
    })),
    dignityConstraints,
    rules: normalizedRules,
    burdenPreferences,
    mealModePreferences,
  } as NormalizedFields;

  compareRules(fields, activeCovenant, errors);
  return {
    fields: errors.length === 0 ? fields : null,
    errors: unique(errors),
  };
}
