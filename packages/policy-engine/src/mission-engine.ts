import { randomUUID } from "node:crypto";
import {
  MissionEventSchema,
  MissionSchema,
  type Mission,
  type MissionEvent,
  type MissionState,
  type MissionStore,
} from "@kithweal/shared-contracts";
import { LEGAL_MISSION_TRANSITIONS } from "@kithweal/household-covenant-schema";

export { LEGAL_MISSION_TRANSITIONS } from "@kithweal/household-covenant-schema";

export interface TransitionRequest {
  missionId: string;
  expectedVersion: number;
  toState: MissionState;
  requestId: string;
  actor: string;
  reasonCode: string;
  metadata?: Record<string, unknown>;
  completionSatisfied?: boolean;
  burdenBalance?: {
    candidates: string[];
    scores: BurdenScore[];
    excludedMembers?: string[];
    careTask?: boolean;
  };
  now?: () => Date;
  createId?: () => string;
}

export type TransitionResult =
  | { ok: true; duplicate: boolean; mission: Mission; event: MissionEvent }
  | { ok: false; error: string; mission?: Mission };

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function requestFingerprint(
  request: TransitionRequest,
  actor: string,
  reasonCode: string,
): string {
  return stableJson({
    toState: request.toState,
    actor,
    reasonCode,
    metadata: request.metadata ?? {},
    completionSatisfied: request.completionSatisfied ?? false,
    burdenBalance: request.burdenBalance ?? null,
  });
}

export async function transitionMission(
  request: TransitionRequest,
  store: MissionStore,
): Promise<TransitionResult> {
  const requestId = request.requestId.trim();
  const actor = request.actor.trim();
  const reasonCode = request.reasonCode.trim();
  if (!requestId) return { ok: false, error: "MISSING_REQUEST_ID" };
  if (!actor) return { ok: false, error: "MISSING_ACTOR" };
  if (!reasonCode) return { ok: false, error: "MISSING_EXPLANATION_CODE" };

  const priorEvent = await store.getEventByRequestId(
    request.missionId,
    requestId,
  );
  if (priorEvent) {
    if (
      priorEvent.toState !== request.toState ||
      priorEvent.actor !== actor ||
      priorEvent.explanation.code !== reasonCode ||
      priorEvent.requestFingerprint !==
        requestFingerprint(request, actor, reasonCode)
    ) {
      return { ok: false, error: "IDEMPOTENCY_KEY_REUSED" };
    }
    const current = await store.getMission(request.missionId);
    if (!current) return { ok: false, error: "MISSION_NOT_FOUND" };
    return { ok: true, duplicate: true, mission: current, event: priorEvent };
  }

  const current = await store.getMission(request.missionId);
  if (!current) return { ok: false, error: "MISSION_NOT_FOUND" };
  if (current.version !== request.expectedVersion) {
    return { ok: false, error: "VERSION_CONFLICT", mission: current };
  }
  if (!LEGAL_MISSION_TRANSITIONS[current.state].includes(request.toState)) {
    return {
      ok: false,
      error: `ILLEGAL_TRANSITION:${current.state}->${request.toState}`,
      mission: current,
    };
  }
  if (request.toState === "COMPLETED" && !request.completionSatisfied) {
    return {
      ok: false,
      error: "COMPLETION_GATE_UNSATISFIED",
      mission: current,
    };
  }
  if (
    current.state === "ESCALATION_PENDING" &&
    request.toState === "ESCALATED" &&
    (() => {
      const decision = request.metadata?.escalationDecision;
      return (
        !decision ||
        typeof decision !== "object" ||
        (decision as Record<string, unknown>).escalationRequired !== true ||
        typeof (decision as Record<string, unknown>).target !== "string" ||
        !(decision as Record<string, unknown>).target ||
        typeof (decision as Record<string, unknown>).reasonCode !== "string"
      );
    })()
  ) {
    return {
      ok: false,
      error: "ESCALATION_DECISION_REQUIRED",
      mission: current,
    };
  }

  const now = (request.now ?? (() => new Date()))().toISOString();
  const burden =
    request.burdenBalance && !request.burdenBalance.careTask
      ? balanceBurden(
          request.burdenBalance.candidates,
          request.burdenBalance.scores,
          request.burdenBalance.excludedMembers,
        )
      : null;
  if (
    request.burdenBalance &&
    !request.burdenBalance.careTask &&
    !burden?.assignee
  ) {
    return {
      ok: false,
      error: "NO_ELIGIBLE_BURDEN_CANDIDATE",
      mission: current,
    };
  }
  const explanationMetadata = {
    ...(request.metadata ?? {}),
    ...(burden ? { burdenDecision: burden } : {}),
  };
  const event = MissionEventSchema.parse({
    missionId: current.missionId,
    eventId: (request.createId ?? randomUUID)(),
    requestId,
    requestFingerprint: requestFingerprint(request, actor, reasonCode),
    eventType: "STATE_TRANSITION",
    fromState: current.state,
    toState: request.toState,
    fromVersion: current.version,
    toVersion: current.version + 1,
    actor,
    timestamp: now,
    explanation: { code: reasonCode, metadata: explanationMetadata },
  });
  const mission = MissionSchema.parse({
    ...current,
    state: request.toState,
    version: current.version + 1,
    updatedAt: now,
    ...(burden?.assignee
      ? {
          assignedTo: burden.assignee,
          burdenScore:
            request.burdenBalance?.scores.find(
              (score) => score.memberId === burden.assignee,
            )?.score ?? 0,
        }
      : {}),
  });
  const result = await store.commitTransition(current.version, mission, event);
  if (result === "version-conflict") {
    return {
      ok: false,
      error: "VERSION_CONFLICT",
      mission: (await store.getMission(request.missionId)) ?? undefined,
    };
  }
  if (result === "duplicate") {
    const duplicate = await store.getEventByRequestId(
      request.missionId,
      requestId,
    );
    const latest = await store.getMission(request.missionId);
    if (!duplicate || !latest)
      return { ok: false, error: "IDEMPOTENCY_RETRY_FAILED" };
    if (
      duplicate.toState !== request.toState ||
      duplicate.actor !== actor ||
      duplicate.explanation.code !== reasonCode ||
      duplicate.requestFingerprint !==
        requestFingerprint(request, actor, reasonCode)
    )
      return { ok: false, error: "IDEMPOTENCY_KEY_REUSED" };
    return { ok: true, duplicate: true, mission: latest, event: duplicate };
  }
  return { ok: true, duplicate: false, mission, event };
}

export interface BurdenScore {
  memberId: string;
  score: number;
  lastAssignedAt: string;
}

export function balanceBurden(
  candidates: string[],
  scores: BurdenScore[],
  excludedMembers: string[] = [],
): { assignee: string | null; excluded: string[]; reason: string } {
  const eligibleIds = [...new Set(candidates)].filter(
    (member) => !excludedMembers.includes(member),
  );
  if (!eligibleIds.length) {
    return {
      assignee: null,
      excluded: [...excludedMembers],
      reason: "NO_ELIGIBLE_CANDIDATES",
    };
  }
  const byId = new Map(scores.map((entry) => [entry.memberId, entry]));
  const eligible = eligibleIds.map(
    (memberId) =>
      byId.get(memberId) ?? { memberId, score: 0, lastAssignedAt: "" },
  );
  const ordered = eligible.sort(
    (a, b) =>
      a.score - b.score || a.lastAssignedAt.localeCompare(b.lastAssignedAt),
  );
  return {
    assignee: ordered[0].memberId,
    excluded: [...excludedMembers],
    reason: byId.has(ordered[0].memberId)
      ? "LOWEST_BURDEN_THEN_OLDEST"
      : "NO_BURDEN_HISTORY",
  };
}

export function decideEscalation(input: {
  missedCount: number;
  threshold: number;
  targetCandidates: string[];
  burdenScores: BurdenScore[];
  excludedMembers?: string[];
}): {
  escalationRequired: boolean;
  target: string | null;
  reasonCode: string;
  metadata: Record<string, unknown>;
} {
  if (
    !Number.isInteger(input.missedCount) ||
    input.missedCount < 0 ||
    input.threshold < 1
  ) {
    throw new Error("INVALID_ESCALATION_THRESHOLD_INPUT");
  }
  if (input.missedCount < input.threshold) {
    return {
      escalationRequired: false,
      target: null,
      reasonCode: "ESCALATION_THRESHOLD_NOT_MET",
      metadata: { missedCount: input.missedCount, threshold: input.threshold },
    };
  }
  const owner = balanceBurden(
    input.targetCandidates,
    input.burdenScores,
    input.excludedMembers,
  );
  if (!owner.assignee) {
    return {
      escalationRequired: false,
      target: null,
      reasonCode: owner.reason,
      metadata: { missedCount: input.missedCount, threshold: input.threshold },
    };
  }
  return {
    escalationRequired: true,
    target: owner.assignee,
    reasonCode: "ESCALATION_THRESHOLD_EXCEEDED",
    metadata: {
      missedCount: input.missedCount,
      threshold: input.threshold,
      target: owner.assignee,
      burdenReason: owner.reason,
      excludedMembers: owner.excluded,
    },
  };
}
