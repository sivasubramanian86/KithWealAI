import { randomUUID } from "node:crypto";
import {
  CovenantContractSchema,
  CovenantDraftSchema,
  CovenantProposalSchema,
  type CovenantCompilationStore,
  type CovenantContract,
  type CovenantDraft,
} from "@kithweal/shared-contracts";
import { normalizeAndValidateCovenant } from "./covenant-validator.js";

export interface CovenantProposalProvider {
  propose(utterance: string): Promise<unknown>;
}

export interface CompileCovenantInput {
  familyId: string;
  utterance: string;
}

export interface CompileCovenantDependencies {
  proposer: CovenantProposalProvider;
  store: CovenantCompilationStore;
  now?: () => Date;
  createId?: () => string;
}

export type CompileCovenantResult =
  | { ok: true; draft: CovenantDraft; contract: CovenantContract }
  | { ok: false; draft: CovenantDraft; errors: string[] };

function formatValidationIssues(
  prefix: string,
  issues: ReadonlyArray<{ path: PropertyKey[] }>,
): string[] {
  return issues.map((issue) => {
    const path = issue.path.map(String).join(".");
    return `${prefix}:${path || "root"}`;
  });
}

export async function compileCovenant(
  input: CompileCovenantInput,
  dependencies: CompileCovenantDependencies,
): Promise<CompileCovenantResult> {
  const familyId = input.familyId.trim();
  const now = dependencies.now ?? (() => new Date());
  const draftId = (dependencies.createId ?? randomUUID)();
  const compiledAt = now().toISOString();
  const errors: string[] = [];
  let proposal = null as CovenantDraft["proposal"];

  if (!familyId) errors.push("MISSING_FAMILY_ID");
  if (!input.utterance.trim()) errors.push("MISSING_SOURCE_UTTERANCE");

  if (errors.length === 0) {
    try {
      const result = CovenantProposalSchema.safeParse(
        await dependencies.proposer.propose(input.utterance),
      );
      if (result.success) proposal = result.data;
      else {
        errors.push(
          ...formatValidationIssues(
            "MODEL_OUTPUT_INVALID",
            result.error.issues,
          ),
        );
      }
    } catch {
      errors.push("PROPOSAL_PROVIDER_FAILED");
    }
  }

  let contract: CovenantContract | null = null;
  if (proposal && errors.length === 0) {
    const initialValidation = normalizeAndValidateCovenant(proposal);
    errors.push(...initialValidation.errors);
    try {
      if (initialValidation.fields && errors.length === 0) {
        const active = await dependencies.store.getActiveCovenant(
          familyId,
          initialValidation.fields.type,
        );
        const validation = normalizeAndValidateCovenant(proposal, active);
        errors.push(...validation.errors);
        if (validation.fields) {
          const nextContract = CovenantContractSchema.safeParse({
            ...validation.fields,
            familyId,
            covenantId: active?.covenantId ?? draftId,
            version: (active?.version ?? 0) + 1,
            activatedBy: null,
            createdAt: compiledAt,
            status: "draft",
          });
          if (nextContract.success) contract = nextContract.data;
          else {
            errors.push(
              ...formatValidationIssues(
                "NORMALIZED_CONTRACT_INVALID",
                nextContract.error.issues,
              ),
            );
          }
        }
      }
    } catch {
      errors.push("ACTIVE_COVENANT_LOOKUP_FAILED");
    }
  }

  const draft: CovenantDraft = {
    familyId,
    draftId,
    sourceUtterance: input.utterance,
    compiledAt,
    compiledBy: "bedrock",
    proposal,
    validationErrors: [...new Set(errors)],
  };
  if (!CovenantDraftSchema.safeParse(draft).success)
    return { ok: false, draft, errors: ["DRAFT_RECORD_INVALID"] };
  if (!familyId) return { ok: false, draft, errors: draft.validationErrors };

  try {
    await dependencies.store.saveCompilation(draft, contract);
  } catch {
    return { ok: false, draft, errors: ["PERSISTENCE_FAILED"] };
  }

  if (contract && errors.length === 0) return { ok: true, draft, contract };
  return { ok: false, draft, errors: [...new Set(errors)] };
}
