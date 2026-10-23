import { z } from "zod";
import {
  CovenantContractSchema,
  CovenantDraftSchema,
  MealContextSchema,
  MealOptionSchema,
  MealPathSchema,
  MissionEventSchema,
  MissionSchema,
  MissionStateSchema,
} from "@kithweal/shared-contracts";

export const EpistemicSummarySchema = z
  .object({
    statedFacts: z.array(z.string()),
    observedFacts: z.array(z.string()),
    inferredFacts: z.array(z.string()),
    openQuestions: z.array(z.string()),
  })
  .strict();

export const ExplanationMetadataSchema = z
  .object({
    code: z.string().min(1),
    metadata: z.record(z.string(), z.unknown()),
  })
  .strict();

export const EvidenceMetadataSchema = z
  .object({
    items: z.array(
      z
        .object({
          kind: z.enum([
            "stated",
            "observed",
            "inferred",
            "covenant",
            "history",
          ]),
          source: z.string().min(1),
          label: z.string().min(1),
          reference: z.string().optional(),
        })
        .strict(),
    ),
  })
  .strict();

export const UiPayloadSchema = z
  .object({
    component: z.string().min(1),
    compact: z.record(z.string(), z.unknown()),
    fullscreen: z.record(z.string(), z.unknown()),
  })
  .strict();

const ToolFailureSchema = z.object({
  error: z.object({ reason: z.string(), retryable: z.boolean() }).strict(),
});

function responseSchema(result: z.ZodType) {
  return z
    .object({
      voice: z.string().min(1),
      data: z
        .object({
          ok: z.boolean(),
          result: result.or(ToolFailureSchema),
          explanation: ExplanationMetadataSchema,
          evidence: EvidenceMetadataSchema,
          epistemicSummary: EpistemicSummarySchema,
          _ui: UiPayloadSchema,
        })
        .strict(),
    })
    .strict();
}

export const createCovenantInputSchema = z
  .object({
    familyId: z.string().min(1),
    utterance: z.string().min(1),
    requestId: z.string().min(1),
  })
  .strict();
export const getActiveMissionsInputSchema = z
  .object({ familyId: z.string().min(1) })
  .strict();
export const triageKitchenLeakInputSchema = z
  .object({
    familyId: z.string().min(1),
    missionId: z.string().min(1),
    requestId: z.string().min(1),
    actor: z.string().min(1),
    leakLocation: z.string().min(1),
    severity: z.enum(["low", "medium", "high"]),
    reportedAt: z.iso.datetime(),
  })
  .strict();
export const confirmMedicationTakenInputSchema = z
  .object({
    missionId: z.string().min(1),
    expectedVersion: z.number().int().nonnegative(),
    requestId: z.string().min(1),
    actor: z.string().min(1),
    medicationLabel: z.string().min(1),
    confirmed: z.literal(true),
    confirmedAt: z.iso.datetime(),
  })
  .strict();
export const evaluateEscalationInputSchema = z
  .object({
    missedCount: z.number().int().nonnegative(),
    threshold: z.number().int().positive(),
    targetCandidates: z.array(z.string()),
    burdenScores: z.array(
      z
        .object({
          memberId: z.string(),
          score: z.number().nonnegative(),
          lastAssignedAt: z.string(),
        })
        .strict(),
    ),
    excludedMembers: z.array(z.string()).optional(),
  })
  .strict();
export const replanFamilyMealInputSchema = z
  .object({
    context: MealContextSchema,
    mealOptions: z.array(MealOptionSchema),
  })
  .strict();
export const replayCovenantScenarioInputSchema = z
  .object({
    familyId: z.string().min(1),
    missionId: z.string().min(1),
    alternatePath: z.record(z.string(), MissionStateSchema).optional(),
  })
  .strict();

const createCovenantResultSchema = z.union([
  z.object({
    draft: CovenantDraftSchema,
    contract: CovenantContractSchema,
    errors: z.array(z.string()),
  }),
  z.object({
    draft: CovenantDraftSchema,
    contract: z.null(),
    errors: z.array(z.string()),
  }),
]);
const activeMissionsResultSchema = z.object({
  missions: z.array(MissionSchema),
  count: z.number().int().nonnegative(),
});
const missionTransitionResultSchema = z.object({
  mission: MissionSchema,
  event: MissionEventSchema,
  duplicate: z.boolean().optional(),
});
const escalationResultSchema = z.object({
  escalationRequired: z.boolean(),
  target: z.string().nullable(),
  reasonCode: z.string(),
  metadata: z.record(z.string(), z.unknown()),
});
const mealPlanResultSchema = z.object({
  mode: z.enum(["PEACE_FIRST", "BALANCED"]),
  paths: z.array(MealPathSchema).max(3),
  decisionOwner: z.string().nullable(),
  burdenReduction: z
    .object({
      burdenType: z.literal("dinner-planning"),
      relievedRole: z.string(),
      assignedRole: z.string(),
    })
    .nullable(),
  constraints: z.array(z.object({ mealCode: z.string(), reason: z.string() })),
  repeatedMealFallback: z.boolean(),
});
const replayResultSchema = z.object({
  originalState: MissionStateSchema,
  replayedState: MissionStateSchema,
  divergences: z.array(
    z.object({
      requestId: z.string(),
      recordedState: MissionStateSchema,
      replayedState: MissionStateSchema,
    }),
  ),
  events: z.array(MissionEventSchema),
});

export const auditHouseholdBurdenInputSchema = z
  .object({
    familyId: z.string().min(1),
    lookbackDays: z.number().int().min(1).max(30).default(7),
  })
  .strict();

export const householdBurdenResultSchema = z
  .object({
    totalMissions: z.number().int().nonnegative(),
    memberBurden: z.array(
      z.object({
        memberId: z.string().min(1),
        memberName: z.string().min(1),
        physicalTasks: z.number().int().nonnegative(),
        cognitiveTasks: z.number().int().nonnegative(),
        burdenPercentage: z.number().min(0).max(100),
      }),
    ),
    asymmetryDetected: z.boolean(),
    suggestedRebalance: z
      .object({
        relievedMember: z.string().min(1),
        suggestedAssignee: z.string().min(1),
        rationale: z.string().min(1),
      })
      .optional(),
  })
  .strict();

export const generateCaregiverHandoverInputSchema = z
  .object({
    familyId: z.string().min(1),
    careRecipientId: z.string().min(1),
    lookbackHours: z.number().int().min(1).max(48).default(12),
  })
  .strict();

export const caregiverHandoverResultSchema = z
  .object({
    careRecipient: z.string().min(1),
    periodHours: z.number().int().positive(),
    completedCareActions: z.array(
      z.object({
        missionType: z.string().min(1),
        timestamp: z.string().min(1),
        actor: z.string().min(1),
      }),
    ),
    pendingCareActions: z.array(
      z.object({
        missionType: z.string().min(1),
        status: z.string().min(1),
      }),
    ),
    unhandledAlerts: z.array(
      z.object({
        alert: z.string().min(1),
        severity: z.string().min(1),
      }),
    ),
    handoverNotes: z.string().min(1),
  })
  .strict();

export const alexaToolContracts = {
  create_covenant: {
    description:
      "Turn a household agreement into a draft for everyone to review before it takes effect.",
    input: createCovenantInputSchema,
    output: responseSchema(createCovenantResultSchema),
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  get_active_missions: {
    description:
      "Show household tasks that are still underway or need attention.",
    input: getActiveMissionsInputSchema,
    output: responseSchema(activeMissionsResultSchema),
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  triage_kitchen_leak: {
    description:
      "Record a reported kitchen leak and open a household response task.",
    input: triageKitchenLeakInputSchema,
    output: responseSchema(missionTransitionResultSchema),
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  confirm_medication_taken: {
    description:
      "Record a household member's confirmation that a medication dose was taken.",
    input: confirmMedicationTakenInputSchema,
    output: responseSchema(missionTransitionResultSchema),
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  evaluate_escalation: {
    description:
      "Check whether an agreed follow-up threshold has been reached and who is the fairest available contact.",
    input: evaluateEscalationInputSchema,
    output: responseSchema(escalationResultSchema),
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  replan_family_meal: {
    description:
      "Offer a few practical dinner paths when someone is delayed, balancing hunger, dietary needs, effort, and togetherness.",
    input: replanFamilyMealInputSchema,
    output: responseSchema(mealPlanResultSchema),
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  replay_covenant_scenario: {
    description:
      "Compare an alternate household rule against a saved mission history without changing the live task.",
    input: replayCovenantScenarioInputSchema,
    output: responseSchema(replayResultSchema),
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  audit_household_burden: {
    description:
      "Audit physical and mental chore burden distribution across household members to prevent burnout and suggest fair rotations.",
    input: auditHouseholdBurdenInputSchema,
    output: responseSchema(householdBurdenResultSchema),
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  generate_caregiver_handover: {
    description:
      "Generate an explainable caregiving shift handover briefing summarizing medication confirmations, vital checks, and active tasks.",
    input: generateCaregiverHandoverInputSchema,
    output: responseSchema(caregiverHandoverResultSchema),
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
} as const;

export type AlexaToolName = keyof typeof alexaToolContracts;
export const commonToolFailureSchema = ToolFailureSchema;
