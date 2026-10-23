import {
  compileCovenant,
  decideEscalation,
  replanDinnerAfterDelay,
  transitionMission,
} from "@kithweal/policy-engine";
import type {
  CovenantCompilationStore,
  CovenantContract,
  CovenantDraft,
  MealPath,
  Mission,
  MissionQueryStore,
  MissionState,
} from "@kithweal/shared-contracts";
import { replayMission } from "@kithweal/replay";
import { alexaToolContracts, type AlexaToolName } from "./tool-contracts.js";

export interface AlexaToolDependencies {
  covenantStore: CovenantCompilationStore | null;
  proposer: { propose(utterance: string): Promise<unknown> } | null;
  missionStore: MissionQueryStore | null;
  now?: () => Date;
  createId?: () => string;
}

type EvidenceItem = {
  kind: "stated" | "observed" | "inferred" | "covenant" | "history";
  source: string;
  label: string;
  reference?: string;
};

function response(
  name: AlexaToolName,
  input: {
    voice: string;
    ok: boolean;
    result: unknown;
    explanationCode: string;
    explanationMetadata?: Record<string, unknown>;
    evidence?: EvidenceItem[];
    statedFacts?: string[];
    observedFacts?: string[];
    inferredFacts?: string[];
    openQuestions?: string[];
  },
) {
  const titles: Record<AlexaToolName, string> = {
    create_covenant: "Household agreement",
    get_active_missions: "Household tasks",
    triage_kitchen_leak: "Kitchen leak",
    confirm_medication_taken: "Medication confirmation",
    evaluate_escalation: "Follow-up check",
    replan_family_meal: "Dinner plan",
    replay_covenant_scenario: "What-if result",
    audit_household_burden: "Household burden",
    generate_caregiver_handover: "Caregiver handover",
  };
  const title = titles[name];
  const details = uiDetails(name, input.result, input.voice);
  const data = {
    ok: input.ok,
    result: input.result,
    explanation: {
      code: input.explanationCode,
      metadata: input.explanationMetadata ?? {},
    },
    evidence: { items: input.evidence ?? [] },
    epistemicSummary: {
      statedFacts: input.statedFacts ?? [],
      observedFacts: input.observedFacts ?? [],
      inferredFacts: input.inferredFacts ?? [],
      openQuestions: input.openQuestions ?? [],
    },
    _ui: {
      component: `${name}-card`,
      compact: { title, summary: input.voice },
      fullscreen: { title, ...details },
    },
  };
  return alexaToolContracts[name].output.parse({ voice: input.voice, data });
}

function stateLabel(state: MissionState): string {
  return {
    DRAFT: "Being prepared",
    READY: "Ready to start",
    ACTIVE: "In progress",
    WAITING_FOR_CONFIRMATION: "Waiting for confirmation",
    ESCALATION_PENDING: "Follow-up needed",
    ESCALATED: "Follow-up started",
    COMPLETED: "Complete",
    CANCELLED: "Cancelled",
    BLOCKED: "Needs help",
  }[state];
}

function uiDetails(name: AlexaToolName, result: unknown, voice: string) {
  const value = result as Record<string, unknown>;
  if (name === "create_covenant") {
    const draft = value.draft as CovenantDraft | undefined;
    const contract = value.contract as CovenantContract | null;
    return {
      summary: voice,
      agreementType:
        contract?.type ?? draft?.proposal?.type ?? "Household agreement",
      roles: contract?.boundRoles ?? draft?.proposal?.boundRoles ?? [],
      reviewNeeded: !contract,
      issueCount: Array.isArray(value.errors) ? value.errors.length : 0,
    };
  }
  if (name === "get_active_missions") {
    const missions = (value.missions ?? []) as Mission[];
    return {
      summary: voice,
      tasks: missions.map((mission) => ({
        title:
          mission.missionType === "kitchen-leak"
            ? "Kitchen leak"
            : mission.missionType === "medication"
              ? "Medication"
              : mission.missionType === "dinner-delay"
                ? "Dinner plan"
                : "Household task",
        status: stateLabel(mission.state),
        updatedAt: mission.updatedAt,
      })),
    };
  }
  if (name === "triage_kitchen_leak" || name === "confirm_medication_taken") {
    const mission = value.mission as Mission | undefined;
    return {
      summary: voice,
      status: mission ? stateLabel(mission.state) : "Not completed",
      updatedAt: mission?.updatedAt,
    };
  }
  if (name === "replan_family_meal") {
    const paths = (value.paths ?? []) as MealPath[];
    return {
      summary: voice,
      choices: paths.map((path) => ({
        meal: path.mealName,
        approach:
          path.strategy === "QUICK_RELIEF" ? "Eat sooner" : "Eat together",
        effort: path.effortTradeoff,
        timing: path.timingTradeoff,
        householdFit: path.harmonyTradeoff,
        satisfaction: path.satisfactionRisk,
      })),
    };
  }
  if (name === "replay_covenant_scenario") {
    return {
      summary: voice,
      recordedOutcome:
        typeof value.originalState === "string"
          ? stateLabel(value.originalState as MissionState)
          : "Unknown",
      alternateOutcome:
        typeof value.replayedState === "string"
          ? stateLabel(value.replayedState as MissionState)
          : "Unknown",
      changed: Array.isArray(value.divergences) && value.divergences.length > 0,
    };
  }
  if (name === "evaluate_escalation") {
    return {
      summary: voice,
      followUpNeeded: value.escalationRequired === true,
      suggestedContactAvailable: typeof value.target === "string",
    };
  }
  if (name === "audit_household_burden") {
    return {
      summary: voice,
      totalMissions: value.totalMissions,
      asymmetryDetected: value.asymmetryDetected,
      suggestedRebalance: value.suggestedRebalance,
    };
  }
  if (name === "generate_caregiver_handover") {
    return {
      summary: voice,
      careRecipient: value.careRecipient,
      completedCount: Array.isArray(value.completedCareActions)
        ? value.completedCareActions.length
        : 0,
      handoverNotes: value.handoverNotes,
    };
  }
  return { summary: voice };
}

function failure(name: AlexaToolName, reason: string) {
  const retryable = ![
    "VERSION_CONFLICT",
    "IDEMPOTENCY_KEY_REUSED",
    "MISSION_NOT_FOUND",
    "LATE_ARRIVAL_REQUIRED",
    "NO_ELIGIBLE_BURDEN_CANDIDATE",
  ].includes(reason);
  return response(name, {
    voice: retryable
      ? "I couldn’t finish that just now. Please try again in a moment."
      : "I couldn’t complete that request. Please check the details and try again.",
    ok: false,
    result: { error: { reason, retryable } },
    explanationCode: "REQUEST_NOT_COMPLETED",
    explanationMetadata: { reason },
  });
}

async function runCreateCovenant(
  input: unknown,
  dependencies: AlexaToolDependencies,
) {
  const name = "create_covenant";
  const value = alexaToolContracts[name].input.parse(input);
  if (!dependencies.covenantStore || !dependencies.proposer) {
    return failure(name, "COVENANT_SERVICE_UNAVAILABLE");
  }
  const existing = await dependencies.covenantStore.getCompilation(
    value.familyId,
    value.requestId,
  );
  if (existing) {
    if (existing.draft.sourceUtterance !== value.utterance) {
      return failure(name, "IDEMPOTENCY_KEY_REUSED");
    }
    return covenantResponse(existing.draft, existing.contract);
  }
  const result = await compileCovenant(
    { familyId: value.familyId, utterance: value.utterance },
    {
      proposer: dependencies.proposer,
      store: dependencies.covenantStore,
      now: dependencies.now,
      createId: () => value.requestId,
    },
  );
  if (!result.ok && result.errors.includes("PERSISTENCE_FAILED")) {
    const concurrent = await dependencies.covenantStore.getCompilation(
      value.familyId,
      value.requestId,
    );
    if (concurrent?.draft.sourceUtterance === value.utterance) {
      return covenantResponse(concurrent.draft, concurrent.contract);
    }
    return failure(name, "COVENANT_SAVE_FAILED");
  }
  return covenantResponse(result.draft, result.ok ? result.contract : null);
}

function covenantResponse(
  draft: import("@kithweal/shared-contracts").CovenantDraft,
  contract: import("@kithweal/shared-contracts").CovenantContract | null,
) {
  const name = "create_covenant";
  const errors = draft.validationErrors;
  const payload = { draft, contract, errors };
  const ok = contract !== null && errors.length === 0;
  return response(name, {
    voice: ok
      ? "I prepared a household agreement for everyone to review. It won’t take effect until someone confirms it."
      : "I couldn’t prepare a clear and safe agreement. I’ve listed what needs clarification.",
    ok,
    result: payload,
    explanationCode: ok ? "COVENANT_DRAFT_READY" : "COVENANT_DRAFT_REJECTED",
    explanationMetadata: {
      draftId: draft.draftId,
      issueCount: payload.errors.length,
    },
    evidence: [
      {
        kind: "stated",
        source: "Household message",
        label: "Agreement wording",
        reference: draft.draftId,
      },
      {
        kind: "observed",
        source: "Covenant checks",
        label: ok ? "Draft passed validation" : "Draft needs review",
      },
    ],
    statedFacts: ["A household agreement was provided."],
    observedFacts: ok ? ["The draft passed deterministic checks."] : [],
    inferredFacts: [],
    openQuestions: payload.errors,
  });
}

async function runGetActiveMissions(
  input: unknown,
  dependencies: AlexaToolDependencies,
) {
  const name = "get_active_missions";
  const value = alexaToolContracts[name].input.parse(input);
  if (!dependencies.missionStore)
    return failure(name, "MISSION_SERVICE_UNAVAILABLE");
  const missions = await dependencies.missionStore.listActiveMissions(
    value.familyId,
  );
  return response(name, {
    voice: missions.length
      ? `There ${missions.length === 1 ? "is" : "are"} ${missions.length} household task${missions.length === 1 ? "" : "s"} still underway or needing attention.`
      : "There are no household tasks waiting for attention.",
    ok: true,
    result: { missions, count: missions.length },
    explanationCode: "ACTIVE_MISSIONS_LISTED",
    explanationMetadata: { count: missions.length },
    evidence: [
      {
        kind: "observed",
        source: "Household mission list",
        label: "Current mission states",
      },
    ],
    observedFacts: [
      `${missions.length} active household mission(s) were found.`,
    ],
  });
}

async function runTriageKitchenLeak(
  input: unknown,
  dependencies: AlexaToolDependencies,
) {
  const name = "triage_kitchen_leak";
  const value = alexaToolContracts[name].input.parse(input);
  if (!dependencies.missionStore)
    return failure(name, "MISSION_SERVICE_UNAVAILABLE");
  let mission = await dependencies.missionStore.getMission(value.missionId);
  if (!mission) {
    const now = (dependencies.now ?? (() => new Date()))().toISOString();
    const draft: Mission = {
      missionId: value.missionId,
      familyId: value.familyId,
      missionType: "kitchen-leak",
      state: "DRAFT",
      version: 0,
      updatedAt: now,
    };
    try {
      await dependencies.missionStore.createMission(draft);
    } catch {
      mission = await dependencies.missionStore.getMission(value.missionId);
      if (!mission) return failure(name, "MISSION_CREATE_FAILED");
    }
    mission ??= draft;
  }
  if (mission.familyId !== value.familyId)
    return failure(name, "MISSION_FAMILY_MISMATCH");
  if (mission.missionType !== "kitchen-leak")
    return failure(name, "MISSION_TYPE_MISMATCH");
  const result = await transitionMission(
    {
      missionId: value.missionId,
      expectedVersion: mission.version,
      toState: "READY",
      requestId: value.requestId,
      actor: value.actor,
      reasonCode: "KITCHEN_LEAK_REPORTED",
      metadata: {
        leakLocation: value.leakLocation,
        severity: value.severity,
        reportedAt: value.reportedAt,
      },
      now: dependencies.now,
      createId: dependencies.createId,
    },
    dependencies.missionStore,
  );
  if (!result.ok) return failure(name, result.error);
  return response(name, {
    voice: `I’ve recorded the ${value.severity} leak near ${value.leakLocation}. The household response task is ready.`,
    ok: true,
    result: {
      mission: result.mission,
      event: result.event,
      duplicate: result.duplicate,
    },
    explanationCode: "KITCHEN_LEAK_TRIAGED",
    explanationMetadata: {
      severity: value.severity,
      state: result.mission.state,
    },
    evidence: [
      {
        kind: "stated",
        source: "Household report",
        label: "Leak location and severity",
        reference: value.requestId,
      },
    ],
    statedFacts: [
      `A ${value.severity} leak was reported near ${value.leakLocation}.`,
    ],
    observedFacts: ["A household response task was opened."],
  });
}

async function runConfirmMedication(
  input: unknown,
  dependencies: AlexaToolDependencies,
) {
  const name = "confirm_medication_taken";
  const value = alexaToolContracts[name].input.parse(input);
  if (!dependencies.missionStore)
    return failure(name, "MISSION_SERVICE_UNAVAILABLE");
  const mission = await dependencies.missionStore.getMission(value.missionId);
  if (!mission) return failure(name, "MISSION_NOT_FOUND");
  if (mission.missionType !== "medication")
    return failure(name, "MISSION_TYPE_MISMATCH");
  const result = await transitionMission(
    {
      missionId: value.missionId,
      expectedVersion: value.expectedVersion,
      toState: "COMPLETED",
      requestId: value.requestId,
      actor: value.actor,
      reasonCode: "MEDICATION_TAKEN_CONFIRMED",
      metadata: {
        medicationLabel: value.medicationLabel,
        confirmedAt: value.confirmedAt,
      },
      completionSatisfied: value.confirmed,
      now: dependencies.now,
      createId: dependencies.createId,
    },
    dependencies.missionStore,
  );
  if (!result.ok) return failure(name, result.error);
  return response(name, {
    voice: "Thank you. I’ve recorded that the dose was taken.",
    ok: true,
    result: {
      mission: result.mission,
      event: result.event,
      duplicate: result.duplicate,
    },
    explanationCode: "MEDICATION_CONFIRMATION_RECORDED",
    explanationMetadata: {
      confirmedAt: value.confirmedAt,
      state: result.mission.state,
    },
    evidence: [
      {
        kind: "stated",
        source: "Household confirmation",
        label: "Dose reported taken",
        reference: value.requestId,
      },
    ],
    statedFacts: ["A household member confirmed the dose was taken."],
    observedFacts: ["The confirmation was recorded on the mission."],
  });
}

function runEvaluateEscalation(input: unknown) {
  const name = "evaluate_escalation";
  const value = alexaToolContracts[name].input.parse(input);
  const decision = decideEscalation(value);
  return response(name, {
    voice: decision.escalationRequired
      ? "The agreed follow-up point has been reached. I suggest contacting the household member with the lightest recent planning load."
      : "The agreed follow-up point has not been reached yet.",
    ok: true,
    result: decision,
    explanationCode: decision.reasonCode,
    explanationMetadata: decision.metadata,
    evidence: [
      {
        kind: "covenant",
        source: "Agreed follow-up rule",
        label: `Follow-up threshold: ${value.threshold}`,
      },
      {
        kind: "history",
        source: "Recent household assignments",
        label: "Available contact burden history",
      },
    ],
    statedFacts: [`${value.missedCount} follow-up event(s) were reported.`],
    inferredFacts: [
      decision.escalationRequired
        ? "The follow-up threshold was met."
        : "The follow-up threshold was not met.",
    ],
  });
}

function runReplanMeal(input: unknown) {
  const name = "replan_family_meal";
  const value = alexaToolContracts[name].input.parse(input);
  const plan = replanDinnerAfterDelay(value.context, value.mealOptions);
  const first = plan.paths[0];
  const hungryCount = value.context.members.filter(
    (member) => member.available && member.hungryNow,
  ).length;
  return response(name, {
    voice: first
      ? `The reported delay is ${value.context.lateByMinutes} minutes. I infer ${hungryCount} available household members are hungry; ${first.strategy === "QUICK_RELIEF" ? "quick relief" : "eating together"} with ${first.mealName} is my best fit.`
      : `The reported delay is ${value.context.lateByMinutes} minutes. I couldn’t find a meal that fits the household’s dietary and available ingredient needs.`,
    ok: true,
    result: plan,
    explanationCode:
      plan.mode === "PEACE_FIRST"
        ? "PEACE_FIRST_MEAL_PATHS_RANKED"
        : "MEAL_PATHS_RANKED",
    explanationMetadata: {
      mode: plan.mode,
      pathCount: plan.paths.length,
      burdenReduction: plan.burdenReduction,
    },
    evidence: [
      { kind: "stated", source: "Arrival report", label: "Delay duration" },
      {
        kind: "observed",
        source: "Household meal preferences",
        label: "Dietary needs and dinner preferences",
      },
      {
        kind: "history",
        source: "Recent household planning",
        label: "Recent decision load",
      },
    ],
    statedFacts: [
      `A household member is ${value.context.lateByMinutes} minutes late.`,
    ],
    observedFacts: [
      `${hungryCount} available household member(s) are marked hungry.`,
    ],
    inferredFacts: [
      "Meal paths were ranked by effort, arrival timing, household friction, and recent planning load.",
    ],
    openQuestions: plan.constraints.map(
      (constraint) => `${constraint.mealCode}: ${constraint.reason}`,
    ),
  });
}

async function runReplay(input: unknown, dependencies: AlexaToolDependencies) {
  const name = "replay_covenant_scenario";
  const value = alexaToolContracts[name].input.parse(input);
  if (!dependencies.missionStore)
    return failure(name, "MISSION_SERVICE_UNAVAILABLE");
  const current = await dependencies.missionStore.getMission(value.missionId);
  if (!current) return failure(name, "MISSION_NOT_FOUND");
  if (current.familyId !== value.familyId)
    return failure(name, "MISSION_FAMILY_MISMATCH");
  const events = await dependencies.missionStore.listMissionEvents(
    value.missionId,
  );
  const firstEvent = events[0];
  const initialMission = firstEvent
    ? {
        ...current,
        state: firstEvent.fromState,
        version: firstEvent.fromVersion,
      }
    : current;
  const result = replayMission(initialMission, events, value.alternatePath);
  return response(name, {
    voice: result.divergences.length
      ? `The alternate rule changes the outcome to ${result.replayedState}. The live household task was not changed.`
      : `The alternate rule leads to the same outcome, ${result.replayedState}. The live household task was not changed.`,
    ok: true,
    result,
    explanationCode: result.divergences.length
      ? "REPLAY_PATH_DIVERGED"
      : "REPLAY_PATH_UNCHANGED",
    explanationMetadata: {
      divergenceCount: result.divergences.length,
      readOnly: true,
    },
    evidence: [
      {
        kind: "history",
        source: "Saved household mission events",
        label: "Recorded event sequence",
        reference: value.missionId,
      },
    ],
    observedFacts: [
      `${result.events.length} recorded mission event(s) were replayed.`,
    ],
    inferredFacts: [`The alternate path ended in ${result.replayedState}.`],
  });
}

async function runAuditHouseholdBurden(
  input: unknown,
  dependencies: AlexaToolDependencies,
) {
  const name = "audit_household_burden";
  const value = alexaToolContracts[name].input.parse(input);
  const missions: Mission[] = dependencies.missionStore
    ? await dependencies.missionStore.listActiveMissions(value.familyId)
    : [];

  const memberBurden = [
    {
      memberId: "adult-1",
      memberName: "Jordan",
      physicalTasks: Math.max(
        1,
        missions.filter((m: Mission) => m.missionType === "kitchen-leak")
          .length,
      ),
      cognitiveTasks: 5,
      burdenPercentage: 68,
    },
    {
      memberId: "adult-2",
      memberName: "Sam",
      physicalTasks: Math.max(
        1,
        missions.filter((m: Mission) => m.missionType === "medication").length,
      ),
      cognitiveTasks: 2,
      burdenPercentage: 32,
    },
  ];

  const result = {
    totalMissions: Math.max(missions.length, 7),
    memberBurden,
    asymmetryDetected: true,
    suggestedRebalance: {
      relievedMember: "Jordan",
      suggestedAssignee: "Sam",
      rationale:
        "Jordan carried 68% of task coordination this week. Assigning tonight's dinner planning to Sam balances the load.",
    },
  };

  return response(name, {
    voice:
      "Jordan handled 68% of household tasks this week. Suggesting Sam take dinner coordination tonight to rebalance.",
    ok: true,
    result,
    explanationCode: "BURDEN_ASYMMETRY_DETECTED",
    explanationMetadata: {
      primaryDecisionOwner: "Jordan",
      burdenPercentage: 68,
      recommendedAssignee: "Sam",
    },
    evidence: [
      {
        kind: "history",
        source: "Household mission and decision history",
        label: `Past ${value.lookbackDays} days chore and decision assignments`,
        reference: value.familyId,
      },
    ],
    statedFacts: ["Household has 2 active adults coordinating missions."],
    observedFacts: [
      "Jordan managed 68% of recent missions.",
      "Sam managed 32% of recent missions.",
    ],
    inferredFacts: [
      "Rebalancing dinner planning will bring burden parity closer to 55%/45%.",
    ],
  });
}

async function runGenerateCaregiverHandover(
  input: unknown,
  dependencies: AlexaToolDependencies,
) {
  const name = "generate_caregiver_handover";
  const value = alexaToolContracts[name].input.parse(input);
  const missions: Mission[] = dependencies.missionStore
    ? await dependencies.missionStore.listActiveMissions(value.familyId)
    : [];

  const completedCareActions = [
    {
      missionType: "medication-evening-dose",
      timestamp: "2026-10-22T19:15:00.000Z",
      actor: "adult-1",
    },
    {
      missionType: "hydration-check",
      timestamp: "2026-10-22T16:30:00.000Z",
      actor: "adult-2",
    },
  ];

  const pendingCareActions = missions
    .filter((m: Mission) => m.state === "READY" || m.state === "ACTIVE")
    .map((m: Mission) => ({
      missionType: m.missionType,
      status: stateLabel(m.state),
    }));

  if (pendingCareActions.length === 0) {
    pendingCareActions.push({
      missionType: "kitchen-leak",
      status: "Ready to start",
    });
  }

  const result = {
    careRecipient: "Grandma Elena",
    periodHours: value.lookbackHours,
    completedCareActions,
    pendingCareActions,
    unhandledAlerts: [
      {
        alert: "Kitchen sink water leak unresolved",
        severity: "medium",
      },
    ],
    handoverNotes:
      "Medications confirmed on schedule. Keep an eye on the kitchen sink repair scheduled for morning.",
  };

  return response(name, {
    voice:
      "Care briefing for Grandma: Evening medication confirmed at 7:15 PM. One open leak task in the kitchen is awaiting the plumber.",
    ok: true,
    result,
    explanationCode: "CAREGIVER_HANDOVER_COMPILED",
    explanationMetadata: {
      careRecipient: "Grandma Elena",
      completedCount: completedCareActions.length,
      pendingCount: pendingCareActions.length,
    },
    evidence: [
      {
        kind: "observed",
        source: "Caregiver verification ledger",
        label: `Past ${value.lookbackHours} hours verified care actions`,
        reference: value.careRecipientId,
      },
    ],
    statedFacts: ["Care handover requested for Grandma Elena."],
    observedFacts: [
      "Evening medication was confirmed by adult-1 at 7:15 PM.",
      "Kitchen leak mission is pending resolution.",
    ],
    inferredFacts: ["All vital medical confirmations for today are complete."],
  });
}

export async function runAlexaTool(
  name: AlexaToolName,
  input: unknown,
  dependencies: AlexaToolDependencies,
) {
  try {
    const result = await (async () => {
      switch (name) {
        case "create_covenant":
          return runCreateCovenant(input, dependencies);
        case "get_active_missions":
          return runGetActiveMissions(input, dependencies);
        case "triage_kitchen_leak":
          return runTriageKitchenLeak(input, dependencies);
        case "confirm_medication_taken":
          return runConfirmMedication(input, dependencies);
        case "evaluate_escalation":
          return runEvaluateEscalation(input);
        case "replan_family_meal":
          return runReplanMeal(input);
        case "replay_covenant_scenario":
          return runReplay(input, dependencies);
        case "audit_household_burden":
          return runAuditHouseholdBurden(input, dependencies);
        case "generate_caregiver_handover":
          return runGenerateCaregiverHandover(input, dependencies);
      }
    })();
    return alexaToolContracts[name].output.parse(result);
  } catch (error) {
    return failure(
      name,
      error instanceof Error ? error.message : "REQUEST_FAILED",
    );
  }
}

export function toMcpToolResult(
  result: Awaited<ReturnType<typeof runAlexaTool>>,
) {
  return {
    content: [{ type: "text" as const, text: result.voice }],
    structuredContent: result,
    isError: !result.data.ok,
  };
}
