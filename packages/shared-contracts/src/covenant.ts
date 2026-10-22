import type {
  CovenantContract,
  CovenantDraft,
  CovenantType,
} from "@kithweal/household-covenant-schema";

export {
  BoundarySchema,
  ConditionSchema,
  CovenantContractSchema,
  CovenantDraftSchema,
  CovenantExceptionSchema,
  CovenantProposalSchema,
  CovenantRuleSchema,
  DignityConstraintsSchema,
  EscalationRuleSchema,
  EscalationStepSchema,
  MealModePreferencesSchema,
  QuietHoursSchema,
} from "@kithweal/household-covenant-schema";
export type {
  Condition,
  CovenantContract,
  CovenantDraft,
  CovenantProposal,
  CovenantRule,
  CovenantType,
  EscalationStep,
} from "@kithweal/household-covenant-schema";

export interface CovenantCompilationStore {
  getActiveCovenant(
    familyId: string,
    type: CovenantType,
  ): Promise<CovenantContract | null>;
  getCompilation(
    familyId: string,
    draftId: string,
  ): Promise<{
    draft: CovenantDraft;
    contract: CovenantContract | null;
  } | null>;
  saveCompilation(
    draft: CovenantDraft,
    contract: CovenantContract | null,
  ): Promise<void>;
}
