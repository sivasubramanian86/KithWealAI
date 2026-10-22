# Design Document

## Overview

KithWealAI is an Alexa+ household covenant engine. This document is the implementation-grade
design for its covenant engine, mission lifecycle, Meal Peace Mode, burden balancing, and
counterfactual replay subsystems. Every section is written to be directly buildable: interfaces
are copy-pasteable TypeScript, sequence diagrams drive implementation order, and table designs
include access patterns and condition expressions. Vague architecture prose has been replaced
with contracts, algorithms, and decision tables.

The system is delivered as a TypeScript monorepo with three runtime boundaries: a static
simulator UI (Vite/React on GitHub Pages), an MCP server (AWS Lambda Function URL, Streamable
HTTP, MCP spec 2025-11-25+), and a DynamoDB single-table store. A companion open-source
package (`household-covenant-schema`) provides Zod schemas and validators with no AWS
dependencies.

---

## Architecture

### System Context

### 1. System Context Diagram

```
╔══════════════════════════════════════════════════════════════════════╗
║  HOUSEHOLD USERS                                                     ║
║  Nne (elder) · Emeka (primary) · Adaeze · Kofi                      ║
╚══════════════════════════╤═══════════════════════════════════════════╝
                           │ voice utterance or text
                           ▼
╔══════════════════════════════════════════════════════════════════════╗
║  SIMULATOR UI  [static site — GitHub Pages / Amplify]               ║
║  Vite + React + TypeScript                                          ║
║  Web Speech API  →  transcript string                               ║
║  Web Speech Synthesis API  ←  voice: string                         ║
║  Disclaimer banner (non-dismissible, always visible)                ║
║  Label: "Not an official Amazon or Alexa product"                   ║
╚══════════════════════════╤═══════════════════════════════════════════╝
                           │ HTTPS POST /mcp
                           │ Content-Type: application/json
                           │ MCP Streamable HTTP (spec 2025-11-25+)
                           ▼
╔══════════════════════════════════════════════════════════════════════╗
║  AWS LAMBDA FUNCTION URL  (public, auth: NONE for demo)             ║
║  Runtime: Node.js 20.x · Memory: 512 MB · Timeout: 30s             ║
║                                                                      ║
║  ┌──────────────────┐   ┌───────────────────┐   ┌───────────────┐  ║
║  │  MCP Protocol    │   │  Covenant Engine  │   │  Mission      │  ║
║  │  Layer           │──▶│  (deterministic)  │──▶│  State        │  ║
║  │  lambda.ts       │   │  covenantEngine   │   │  Machine      │  ║
║  │  server.ts       │   │  .ts              │   │  .ts          │  ║
║  └──────────────────┘   └───────────────────┘   └───────────────┘  ║
║                                  │                       │          ║
║                         ┌────────▼───────┐   ┌──────────▼───────┐  ║
║                         │ Burden         │   │ Replay           │  ║
║                         │ Balancer       │   │ Engine           │  ║
║                         │ (pure fn)      │   │ (read-only)      │  ║
║                         └────────┬───────┘   └──────────┬───────┘  ║
║                                  │                       │          ║
║  ┌───────────────────────────────▼───────────────────────▼───────┐  ║
║  │  DynamoDB Repository  (thin adapter, no business logic)       │  ║
║  │  dynamoRepository.ts                                          │  ║
║  └───────────────────────────────────────────────────────────────┘  ║
║  ┌────────────────────────────────────────────────────────────────┐  ║
║  │  Bedrock Gateway  (NLU + voice narration only)                 │  ║
║  │  bedrockGateway.ts   →   amazon.nova-lite-v1:0                 │  ║
║  └────────────────────────────────────────────────────────────────┘  ║
╚══════════════════════════╤═══════════════════════════════════════════╝
                           │ AWS SDK v3
                           ▼
╔══════════════════════════════════════════════════════════════════════╗
║  AWS DynamoDB  (on-demand billing, single-table design)             ║
║  Table: kithweal  (PK: pk  SK: sk)                                  ║
╚══════════════════════════════════════════════════════════════════════╝
                           │
╔══════════════════════════▼═══════════════════════════════════════════╗
║  COMPANION OSS PACKAGE  [separate public GitHub repo]               ║
║  household-covenant-schema                                          ║
║  Pure TypeScript · MIT · Zero AWS deps · Zod schemas + validators  ║
╚══════════════════════════════════════════════════════════════════════╝
```

**External boundary:** The simulator calls only the Lambda Function URL. It has no direct
DynamoDB or Bedrock access. The Lambda never calls back to the simulator.

**Trust boundary:** Bedrock is called only from inside `bedrockGateway.ts`. No tool handler
calls Bedrock directly. The gateway enforces system prompt injection and dignity constraints
before any output reaches the `voice` field.

---

### 2. Container Architecture

### 2.1 Package graph

```
household-covenant-schema (OSS, separate repo)
        │
        └── depended on by ──▶  @kithweal/shared-contracts
                                       │
                      ┌────────────────┴─────────────────┐
                      ▼                                   ▼
           @kithweal/mcp-server                @kithweal/simulator-ui
           (Lambda, Node.js 20.x)              (Vite/React, static)
                      │
                   infra/
                   (AWS CDK, TypeScript)
```

### 2.2 Internal structure of `@kithweal/mcp-server`

```
src/
  lambda.ts              ← Lambda Function URL entry point
  server.ts              ← MCP Streamable HTTP handler, tool registry
  tools/
    covenant/
      createCovenant.ts
      getCovenant.ts
      compileCovenant.ts ← draft → contract pipeline
      confirmCovenant.ts
    mission/
      openMission.ts
      advanceMission.ts
      escalateMission.ts
      closeMission.ts
    care/
      checkIn.ts
      remindMedication.ts
      escalateCare.ts
    meal/
      proposeMealPlan.ts
      replanMeal.ts
      recordMealDecision.ts
    burden/
      queryBurden.ts
      suggestReassignment.ts
    replay/
      recordReplayEvent.ts
      replayCounterfactual.ts
    audit/
      getAuditLog.ts     ← read-only, used by simulator + E2E tests
  engine/
    covenantEngine.ts    ← PolicyDecision evaluator (pure)
    covenantCompiler.ts  ← NL → CovenantDraft (calls Bedrock once)
    covenantValidator.ts ← CovenantDraft → CovenantContract (pure)
    missionStateMachine.ts
    burdenBalancer.ts
    replayEngine.ts
    mealPeaceEngine.ts
  gateway/
    bedrockGateway.ts
    dynamoRepository.ts
  seed/
    seed.ts
```

### 2.3 Layering rules (enforced by code review)

| Rule | Consequence of violation |
|------|--------------------------|
| Tool handlers call engine functions and the DynamoDB repository; they do not call each other | Prevents hidden coupling between tools |
| Engine functions take plain objects; they do not import from `gateway/` | Keeps engine layer unit-testable without AWS mocks |
| `bedrockGateway.ts` is the only file that imports `@aws-sdk/client-bedrock-runtime` | Makes Bedrock replacement or mocking a single-file change |
| `dynamoRepository.ts` is the only file that imports `@aws-sdk/lib-dynamodb` | Same isolation for DynamoDB |
| Tool handlers assemble `epistemicSummary` from engine outputs before calling Bedrock | Bedrock receives structured data, not raw user utterances |

---

---

## Components and Interfaces

### 3. TypeScript Interfaces

All interfaces live in `@kithweal/shared-contracts/src/`. They are the source of truth for both
the server and the simulator UI. Zod schemas are derived from these interfaces; the types below
represent the inferred TypeScript types.

```typescript
// ─── Covenant ────────────────────────────────────────────────────────────────

type CovenantType = 'plumbing' | 'medication' | 'meal';
type CovenantStatus = 'draft' | 'active' | 'superseded';
type SensitivityLevel = 'low' | 'medium' | 'high';
type CompletionSemantics =
  | 'explicit-confirmation-required'
  | 'timeout-with-no-escalation'
  | 'all-checklist-steps-confirmed';
type AmbiguityPolicy = 'escalate-on-unresolved' | 'hold-and-retry';

interface QuietHours {
  startHH: number;   // 0–23
  startMM: number;   // 0–59
  endHH: number;
  endMM: number;
  timezone: string;  // IANA tz string e.g. "America/Los_Angeles"
  override?: string; // machine-readable condition code that bypasses quiet hours
}

interface EscalationStep {
  stepIndex: number;          // 1-based, monotonically increasing
  action: string;             // machine-readable action code e.g. 'NOTIFY_ROLE'
  targetRole: string;         // role from boundRoles[], not a person name
  windowMinutes: number;      // how long to wait before proceeding to next step
  severity: 'normal' | 'urgent';
}

interface EscalationRule {
  threshold: number;
  thresholdUnit: string;      // e.g. 'missed-doses', 'severity-level', 'minutes'
  escalationSteps: EscalationStep[];
  fastEscalation?: boolean;
  fastEscalationCondition?: string; // machine-readable condition code
}

interface CovenantRule {
  ruleId: string;
  description: string;        // human-readable only; not evaluated by engine
  condition: string;          // machine-readable condition code
  escalationRule?: EscalationRule;
  checklistSteps?: string[];  // ordered action codes for checklist-based completion
}

interface DignityConstraints {
  prohibitedPatterns: string[];    // regex patterns; matched against Bedrock output
  prohibitedEscalationTargets: string[];  // roles that must not receive certain events
  fallbackTemplateKey: string;     // key into static template map
}

interface CovenantException {
  exceptionId: string;
  condition: string;           // machine-readable condition code
  overrides: Partial<CovenantRule>;
  activatedBy: string;
}

interface CovenantDraft {
  familyId: string;
  draftId: string;
  type: CovenantType;
  sourceUtterance: string;     // original natural language input
  compiledAt: string;          // ISO 8601
  compiledBy: 'bedrock' | 'user';
  boundRoles: string[];
  trigger: string;
  boundary: string;
  sensitivity: SensitivityLevel;
  quietHours?: QuietHours;
  escalationPath: EscalationStep[];
  completionSemantics: CompletionSemantics;
  ambiguityPolicy: AmbiguityPolicy;
  exceptions: CovenantException[];
  dignityConstraints?: DignityConstraints;
  rules: CovenantRule[];
  validationErrors: string[];  // populated by covenantValidator; empty = ready to confirm
}

interface CovenantContract {
  familyId: string;
  covenantId: string;
  version: number;             // positive integer, monotonically increasing
  type: CovenantType;
  boundRoles: string[];
  trigger: string;
  boundary: string;
  sensitivity: SensitivityLevel;
  quietHours?: QuietHours;
  escalationPath: EscalationStep[];
  completionSemantics: CompletionSemantics;
  ambiguityPolicy: AmbiguityPolicy;
  exceptions: CovenantException[];
  dignityConstraints?: DignityConstraints;
  rules: CovenantRule[];
  activatedBy: string;
  createdAt: string;
  status: CovenantStatus;
}

// ─── Mission ─────────────────────────────────────────────────────────────────

type MissionState = 'OPEN' | 'TRIAGING' | 'ACTIVE' | 'ESCALATED' | 'CLOSED';
type MissionClass = 'safety' | 'care' | 'harmony';
type FactType = 'stated' | 'observed' | 'inferred' | 'recommended';
type ConfidenceLevel = 'high' | 'medium' | 'low';

interface InferredFact {
  claim: string;
  confidence: ConfidenceLevel;
  basis: string;  // what observation led to this inference
}

interface EpistemicSummary {
  statedFacts: string[];
  observedFacts: string[];
  inferredFacts: InferredFact[];
  openQuestions: string[];
}

interface PolicyBasis {
  ruleId: string;
  covenantVersion: number;
  evaluatedInputs: Record<string, unknown>;  // the values that satisfied the condition
}

interface Mission {
  familyId: string;
  missionId: string;
  missionClass: MissionClass;
  subtype: string;
  state: MissionState;
  covenantId: string;
  covenantVersion: number;
  openedAt: string;
  closedAt?: string;
  planConfirmed: boolean;   // TRU-002: false until user explicitly confirms
}

interface MissionEvent {
  missionId: string;
  eventId: string;                      // `{ISO8601}#{ulid}`
  eventType: string;
  actor: string;                        // tool name or member role
  payload: Record<string, unknown>;
  factType: FactType;
  timestamp: string;
  covenantVersion: number;
  requestId: string;                    // idempotency key
  policyBasis?: PolicyBasis;
  transitionReason?: string;            // machine-readable reason code
  machineReadableReason?: string;       // for escalation events e.g. THRESHOLD_EXCEEDED:missedDoseCount:1:threshold:1
}

interface EscalationDecision {
  escalationRequired: boolean;
  stepIndex: number;
  targetRole: string;
  windowMinutes: number;
  severity: 'normal' | 'urgent';
  machineReadableReason: string;        // AUD-006
  policyBasis: PolicyBasis;
  deferredByQuietHours: boolean;
  deferUntil?: string;                  // ISO 8601; set when deferredByQuietHours = true
}

// ─── Evidence and Attribution ─────────────────────────────────────────────────

interface EvidenceRecord {
  evidenceId: string;
  missionId: string;
  claim: string;
  factType: FactType;
  confidence: ConfidenceLevel;
  source: 'user-voice' | 'structured-input' | 'engine-inference' | 'covenant-rule';
  recordedAt: string;
  confirmedAt?: string;    // set when user explicitly confirms an inferred claim
  refutedAt?: string;      // set when user explicitly refutes an inferred claim
}

// ─── Burden ───────────────────────────────────────────────────────────────────

interface BurdenLedgerEntry {
  familyId: string;
  memberId: string;
  windowStart: string;      // ISO 8601 date (YYYY-MM-DD), start of 7-day window
  assignedCount: number;
  taskTypes: string[];      // distinct task type codes accumulated in this window
  lastAssignedAt: string;
  ttl: number;              // Unix epoch seconds; set to windowStart + 8 days
}

interface BurdenScore {
  memberId: string;
  score: number;            // sum of assignedCount over active windows
  lastAssignedAt: string;
  taskTypeCounts: Record<string, number>;
}

// ─── Meal Peace ───────────────────────────────────────────────────────────────

type SatisfactionRisk = 'low' | 'medium' | 'high';

interface MealContext {
  familyId: string;
  reportedArrivalTime?: string;   // ISO 8601 or relative e.g. "+45min"
  lateMembers: string[];          // member roles
  pantryState: string[];          // ingredient codes from meal covenant
  dietaryConstraints: string[];   // constraint codes from meal covenant
  scheduledDinnerTime?: string;   // HH:MM from covenant
  peacePriority: boolean;         // from meal covenant
  recentMeals: string[];          // last N meal codes accepted
  burdenScores: BurdenScore[];
}

interface MealPath {
  mealCode: string;
  mealName: string;
  prepMinutes: number;
  arrivalAlignment: 'good' | 'tight' | 'poor'; // relative to lateBy + prepMinutes
  satisfactionRisk: SatisfactionRisk;
  tradeoff: string;               // plain-language explanation of the trade-off
  excludedReason?: string;        // populated when this path was excluded; absent from proposal
  dietaryConflict?: string;       // populated when a constraint blocks this path
}

// ─── Replay ───────────────────────────────────────────────────────────────────

type ReplayOverrideType = 'threshold' | 'timing-window' | 'escalation-target';

interface ReplayScenario {
  replayId: string;
  familyId: string;
  sourceMissionId: string;
  overrideType: ReplayOverrideType;
  overrideDescription: string;    // human-readable e.g. "2 missed doses instead of 1"
  hypotheticalRules: Partial<CovenantContract>;
  createdAt: string;
}

interface DivergencePoint {
  index: number;                  // 0-based index into replayedEvents
  eventType: string;
  originalDecision: string;       // machine-readable decision code
  hypotheticalDecision: string;
  divergenceExplanation: string;  // spoken-language explanation
}

interface ReplayResult {
  replayId: string;
  sourceMissionId: string;
  originalOutcome: MissionState;
  hypotheticalOutcome: MissionState;
  divergencePoints: DivergencePoint[];    // all divergences, not just first
  noDivergence: boolean;
  replayedEvents: MissionEvent[];         // snapshot; read-only
  voiceSummary: string;                   // retrospective framing (RPL-006)
  createdAt: string;
}

// ─── MCP Response envelope ───────────────────────────────────────────────────

interface McpToolResponse<T> {
  voice: string;           // 1–2 natural spoken sentences; never exposes JSON keys
  data: T;
  epistemicSummary: EpistemicSummary;
}

interface ErrorData {
  error: true;
  reason: string;
  retryable: boolean;
  transitionError?: boolean;
}
```

---

### 4. Mission Lifecycle State Machine

### 4.1 Legal transition table

```typescript
// missionStateMachine.ts
const LEGAL_TRANSITIONS: Record<MissionState, MissionState[]> = {
  OPEN:      ['TRIAGING', 'CLOSED'],
  TRIAGING:  ['ACTIVE',   'CLOSED'],
  ACTIVE:    ['ESCALATED','CLOSED'],
  ESCALATED: ['CLOSED'],
  CLOSED:    [],
};

function transition(
  current: MissionState,
  requested: MissionState,
): { ok: true } | { ok: false; error: string } {
  if (LEGAL_TRANSITIONS[current].includes(requested)) return { ok: true };
  return {
    ok: false,
    error: `ILLEGAL_TRANSITION:${current}→${requested}`,
  };
}
```

### 4.2 State semantics

| State | Meaning | Who may advance it |
|-------|---------|-------------------|
| `OPEN` | Mission created; covenant locked; sensitivity check in progress | System (auto-advances to TRIAGING for low/medium sensitivity) |
| `TRIAGING` | Checklist step presented; awaiting confirmation | User voice confirmation |
| `ACTIVE` | Triage complete; primary action underway | User voice confirmation |
| `ESCALATED` | Covenant escalation threshold crossed; external action required | User or covenant timer |
| `CLOSED` | Mission complete; completionSemantics satisfied | User or covenant timeout |

### 4.3 Completion gate

`closeMission` enforces `completionSemantics` before writing the CLOSED transition:

```typescript
function checkCompletionGate(
  mission: Mission,
  covenant: CovenantContract,
  confirmedSteps: string[],
): { allowed: true } | { allowed: false; reason: string } {
  switch (covenant.completionSemantics) {
    case 'explicit-confirmation-required':
      if (!mission.planConfirmed)
        return { allowed: false, reason: 'AWAITING_EXPLICIT_CONFIRMATION' };
      break;
    case 'all-checklist-steps-confirmed':
      const required = covenant.rules.flatMap(r => r.checklistSteps ?? []);
      const missing = required.filter(s => !confirmedSteps.includes(s));
      if (missing.length > 0)
        return { allowed: false, reason: `CHECKLIST_INCOMPLETE:${missing.join(',')}` };
      break;
    case 'timeout-with-no-escalation':
      // caller checks elapsed time before calling closeMission
      break;
  }
  return { allowed: true };
}
```

### 4.4 State machine state diagram (text)

```
         ┌──────────────────────────────────────────┐
         │                                          │
    ┌────▼────┐   auto (low/med sensitivity)   ┌───▼──────┐
    │  OPEN   │──────────────────────────────▶ │ TRIAGING │
    └────┬────┘                                └────┬─────┘
         │                                          │ user confirms
         │ covenant: no-action-needed               │ triage step
         │                                          ▼
         │                                    ┌──────────┐
         │                                    │  ACTIVE  │
         │                                    └────┬─────┘
         │                                         │ threshold crossed
         │                                         ▼
         │                                   ┌───────────┐
         │                                   │ ESCALATED │
         │                                   └─────┬─────┘
         │                                         │
         └──────────────────────┬──────────────────┘
                                │ completion gate satisfied
                                ▼
                           ┌─────────┐
                           │ CLOSED  │
                           └─────────┘
```

---

### 5. Covenant Compilation Pipeline

### 5.1 Four-stage pipeline

```
[User utterance]
      │
      ▼  Stage 1: NLU extraction (Bedrock, once per compilation)
[CovenantDraft — raw fields, may have gaps]
      │
      ▼  Stage 2: Structural validation (covenantValidator.ts — pure)
[CovenantDraft — validationErrors[] populated]
      │
      ▼  Stage 3: User confirmation (tool: confirmCovenant)
[Confirmed CovenantDraft]
      │
      ▼  Stage 4: Persist as CovenantContract (dynamoRepository)
[CovenantContract — status: 'active', version N]
```

### 5.2 Stage 1 — NLU extraction (`covenantCompiler.ts`)

Bedrock is called **once** per compilation with a structured extraction prompt.
The prompt instructs the model to fill the `CovenantDraft` fields from the utterance.
Fields the model cannot determine are left as empty strings or empty arrays.

```typescript
const EXTRACTION_SYSTEM_PROMPT = `
You are a household policy compiler. Extract structured covenant fields from the
utterance provided. You must output valid JSON matching the CovenantDraft schema.
Do NOT invent values you cannot extract. Leave unknown fields as empty strings.
Do NOT make policy decisions. Do NOT authorize actions.
Prohibited: any phrase about sending notifications, escalating emergencies,
or contacting emergency services.
`;
```

The model output is parsed with `CovenantDraftSchema.safeParse()`. If parsing fails, the
compilation fails and the utterance is returned with `validationErrors: ['MODEL_OUTPUT_INVALID']`.

### 5.3 Stage 2 — Structural validation (`covenantValidator.ts`)

Pure function. No I/O.

```typescript
function validateCovenantDraft(draft: CovenantDraft): CovenantDraft {
  const errors: string[] = [];

  if (draft.boundRoles.length === 0)
    errors.push('MISSING_BOUND_ROLES');
  if (!draft.trigger)
    errors.push('MISSING_TRIGGER');
  if (!draft.boundary)
    errors.push('MISSING_BOUNDARY');
  if (!draft.completionSemantics)
    errors.push('MISSING_COMPLETION_SEMANTICS');

  // Escalation path must have monotonically increasing stepIndex values
  draft.escalationPath.forEach((step, i) => {
    if (step.stepIndex !== i + 1)
      errors.push(`ESCALATION_STEP_INDEX_GAP:step${i}`);
  });

  // If completionSemantics is 'all-checklist-steps-confirmed',
  // at least one rule must have checklistSteps
  if (
    draft.completionSemantics === 'all-checklist-steps-confirmed' &&
    draft.rules.every(r => !r.checklistSteps?.length)
  ) errors.push('CHECKLIST_STEPS_REQUIRED_BUT_MISSING');

  // Exception overrides must not introduce new ruleIds not present in rules[]
  const knownRuleIds = new Set(draft.rules.map(r => r.ruleId));
  draft.exceptions.forEach(ex => {
    if (ex.overrides.ruleId && !knownRuleIds.has(ex.overrides.ruleId))
      errors.push(`EXCEPTION_REFERENCES_UNKNOWN_RULE:${ex.exceptionId}`);
  });

  return { ...draft, validationErrors: errors };
}
```

### 5.4 Stage 4 — Versioning on persist

```typescript
async function persistCovenantContract(
  draft: CovenantDraft,
  repo: DynamoRepository,
): Promise<CovenantContract> {
  // Fetch current active version (may be null for new covenant)
  const existing = await repo.getActiveCovenant(draft.familyId, draft.type);

  if (existing) {
    // Supersede old version
    await repo.putCovenant({ ...existing, status: 'superseded' });
  }

  const contract: CovenantContract = {
    ...draft,
    covenantId: existing?.covenantId ?? ulid(),
    version: (existing?.version ?? 0) + 1,
    status: 'active',
    activatedBy: draft.compiledBy === 'user' ? 'user-confirmed' : 'auto',
    createdAt: new Date().toISOString(),
  };

  // Conditional write: attribute_not_exists(pk) for this exact version
  await repo.putCovenant(contract);
  return contract;
}
```

---

### 6. Meal Peace Mode Decision Pipeline

### 6.1 Pipeline stages (`mealPeaceEngine.ts`)

```
[MealContext input]
      │
      ▼  Step 1: Filter excluded meals (recent + dietary conflicts)
[candidateMeals: MealPath[]]
      │
      ▼  Step 2: Score each candidate
[scoredMeals: (MealPath & { score: number })[]]
      │
      ▼  Step 3: Apply peacePriority ranking
[rankedMeals: MealPath[]]
      │
      ▼  Step 4: Cap at 3, enrich trade-off field
[proposal: MealPath[]]    ← max 3 items
      │
      ▼  Step 5: Suggest decision owner via burden balancer
[decisionOwner: string, burdenReduction: BurdenReduction]
      │
      ▼  Step 6: Assemble EpistemicSummary
[epistemicSummary: EpistemicSummary]
      │
      ▼  Step 7: Generate voice via Bedrock (or template fallback)
[McpToolResponse<MealPlanData>]
```

### 6.2 Scoring function

```typescript
interface ScoredMealPath extends MealPath {
  score: number;  // lower = better
}

function scoreMealPath(path: MealPath, ctx: MealContext): number {
  let score = 0;

  // Arrival alignment penalty
  if (path.arrivalAlignment === 'tight') score += 10;
  if (path.arrivalAlignment === 'poor')  score += 30;

  // Satisfaction risk penalty
  if (path.satisfactionRisk === 'medium') score += 5;
  if (path.satisfactionRisk === 'high')   score += 20;

  // Peace priority: add extra penalty for high-effort meals
  if (ctx.peacePriority && path.prepMinutes > 25) score += 15;

  return score;
}
```

### 6.3 Arrival alignment computation

```typescript
function computeArrival(
  lateByMinutes: number,
  scheduledDinnerTime: string,  // HH:MM
  prepMinutes: number,
): 'good' | 'tight' | 'poor' {
  // "good": prep finishes within 5 min of arrival
  // "tight": prep finishes 6–15 min after arrival (food waits or is rushed)
  // "poor": prep finishes >15 min after arrival
  const GOOD_WINDOW = 5;
  const TIGHT_WINDOW = 15;
  const delta = Math.abs(lateByMinutes - prepMinutes);
  if (delta <= GOOD_WINDOW) return 'good';
  if (delta <= TIGHT_WINDOW) return 'tight';
  return 'poor';
}
```

### 6.4 Exclusion rules

```typescript
function filterExcludedMeals(
  candidates: MealPath[],
  ctx: MealContext,
): { included: MealPath[]; excluded: MealPath[] } {
  return candidates.reduce(
    (acc, path) => {
      // Rule 1: dietary conflict
      if (ctx.dietaryConstraints.some(c => path.mealCode.includes(c))) {
        acc.excluded.push({ ...path, excludedReason: `DIETARY_CONFLICT:${path.mealCode}`, dietaryConflict: 'true' });
        return acc;
      }
      // Rule 2: recent repetition (last accepted meal)
      if (ctx.recentMeals[0] === path.mealCode) {
        acc.excluded.push({ ...path, excludedReason: 'RECENT_REPETITION' });
        return acc;
      }
      acc.included.push(path);
      return acc;
    },
    { included: [] as MealPath[], excluded: [] as MealPath[] },
  );
}
```

---

### 7. Burden Balancing Logic

### 7.1 Score computation (`burdenBalancer.ts`)

```typescript
const WINDOW_DAYS = 7;

function computeScores(
  entries: BurdenLedgerEntry[],
  asOf: Date,
): BurdenScore[] {
  const windowStart = new Date(asOf);
  windowStart.setDate(windowStart.getDate() - WINDOW_DAYS);

  // Filter to active window; exclude care tasks
  const active = entries.filter(e => {
    const ws = new Date(e.windowStart);
    return (
      ws >= windowStart &&
      !e.taskTypes.includes('care')
    );
  });

  // Group by memberId
  const grouped = active.reduce<Record<string, BurdenLedgerEntry[]>>(
    (acc, e) => {
      acc[e.memberId] = [...(acc[e.memberId] ?? []), e];
      return acc;
    },
    {},
  );

  return Object.entries(grouped).map(([memberId, es]) => ({
    memberId,
    score: es.reduce((s, e) => s + e.assignedCount, 0),
    lastAssignedAt: es.reduce(
      (latest, e) => (e.lastAssignedAt > latest ? e.lastAssignedAt : latest),
      '',
    ),
    taskTypeCounts: es.reduce<Record<string, number>>((counts, e) => {
      e.taskTypes.forEach(t => { counts[t] = (counts[t] ?? 0) + 1; });
      return counts;
    }, {}),
  }));
}
```

### 7.2 Owner suggestion with 2× median exclusion

```typescript
function suggestOwner(
  scores: BurdenScore[],
  candidates: string[],
): { memberId: string; excluded: string[]; reason: string } {
  const eligible = scores.filter(s => candidates.includes(s.memberId));

  if (eligible.length === 0)
    return { memberId: candidates[0], excluded: [], reason: 'NO_BURDEN_HISTORY' };

  const values = eligible.map(s => s.score).sort((a, b) => a - b);
  const median = values[Math.floor(values.length / 2)];

  // Exclude candidates whose score >= 2× median
  const excluded = eligible
    .filter(s => s.score >= 2 * median)
    .map(s => s.memberId);

  const remaining = eligible.filter(s => !excluded.includes(s.memberId));
  if (remaining.length === 0) {
    // All excluded — fall back to least-recently-assigned
    const fallback = eligible.sort(
      (a, b) => (a.lastAssignedAt < b.lastAssignedAt ? -1 : 1),
    )[0];
    return {
      memberId: fallback.memberId,
      excluded,
      reason: 'ALL_OVER_MEDIAN_FALLBACK_TO_LRU',
    };
  }

  // Pick lowest scorer among remaining; tie-break by oldest lastAssignedAt
  const winner = remaining.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    return a.lastAssignedAt < b.lastAssignedAt ? -1 : 1;
  })[0];

  return {
    memberId: winner.memberId,
    excluded,
    reason: excluded.length > 0 ? 'EXCLUDED_OVER_2X_MEDIAN' : 'LOWEST_SCORE',
  };
}
```

### 7.3 Escalation target selection

Before invoking an escalation step, `escalateMission.ts` calls `suggestEscalationTarget`:

```typescript
function suggestEscalationTarget(
  escalationStep: EscalationStep,
  scores: BurdenScore[],
  roleMap: Record<string, string[]>,  // role → [memberId, ...]
): string {
  const candidates = roleMap[escalationStep.targetRole] ?? [];
  const result = suggestOwner(scores, candidates);
  return result.memberId;
}
```

This satisfies BUR-008: the escalation goes to the least-recently-burdened valid contact,
not always the first-listed.

---

### 8. Counterfactual Replay Design

### 8.1 Replay engine (`replayEngine.ts`)

```typescript
function replay(
  scenario: ReplayScenario,
  events: MissionEvent[],
  hypotheticalCovenant: CovenantContract,
): ReplayResult {
  const divergencePoints: DivergencePoint[] = [];
  let hypotheticalState: MissionState = 'OPEN';

  for (let i = 0; i < events.length; i++) {
    const event = events[i];

    // Re-evaluate the event against the hypothetical covenant
    const hypoDecision = covenantEngine.evaluate(hypotheticalCovenant, event);
    // Re-evaluate against the original covenant (stored in policyBasis)
    const origDecision = event.policyBasis?.evaluatedInputs?.decision as string
      ?? 'UNKNOWN';

    const hypoCode = hypoDecision.allowed
      ? (hypoDecision.nextState ?? hypoDecision.escalationRequired ? 'ESCALATE' : 'CONTINUE')
      : 'BLOCKED';

    if (hypoCode !== origDecision) {
      divergencePoints.push({
        index: i,
        eventType: event.eventType,
        originalDecision: origDecision,
        hypotheticalDecision: hypoCode,
        divergenceExplanation: buildDivergenceExplanation(
          scenario.overrideType,
          scenario.overrideDescription,
          event,
          origDecision,
          hypoCode,
        ),
      });
    }

    // Track hypothetical state independently
    if (hypoDecision.nextState) {
      hypotheticalState = hypoDecision.nextState;
    }
  }

  const originalOutcome = events.at(-1)?.payload?.state as MissionState ?? 'UNKNOWN' as MissionState;

  return {
    replayId: ulid(),
    sourceMissionId: scenario.sourceMissionId,
    originalOutcome,
    hypotheticalOutcome: hypotheticalState,
    divergencePoints,
    noDivergence: divergencePoints.length === 0,
    replayedEvents: events,  // snapshot reference; caller must not mutate
    voiceSummary: buildVoiceSummary(divergencePoints, scenario),
    createdAt: new Date().toISOString(),
  };
}
```

### 8.2 Voice summary framing (RPL-006)

```typescript
function buildVoiceSummary(
  points: DivergencePoint[],
  scenario: ReplayScenario,
): string {
  if (points.length === 0) {
    return `Under your hypothetical rule — ${scenario.overrideDescription} — the outcome would have been identical.`;
  }
  const first = points[0];
  return `If ${scenario.overrideDescription}, the path would have diverged at step ${first.index + 1}. ${first.divergenceExplanation}`;
}
```

### 8.3 Read-only contract

`replayCounterfactual` writes only to `kithweal_replay_artifacts` (a new artifact row).
It reads from `kithweal_events` and `kithweal_covenants` but writes nothing to those tables.
The `replayedEvents` snapshot in the artifact is a copy made at replay time; it is never a live reference.

---

### 9. MCP Server Transport and Contract Design

### 9.1 Lambda Function URL handler (`lambda.ts`)

```typescript
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';

export const handler = async (
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyResultV2> => {
  // CORS preflight
  if (event.requestContext.http.method === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      },
      body: '',
    };
  }

  try {
    const mcpRequest = JSON.parse(event.body ?? '{}');
    const mcpResponse = await mcpServer.handleRequest(mcpRequest);
    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
      body: JSON.stringify(mcpResponse),
    };
  } catch (err) {
    // MCP spec: never return HTTP 500 to MCP client
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({
        voice: "I wasn't able to complete that. Your household data is safe and unchanged.",
        data: { error: true, reason: 'INTERNAL_ERROR', retryable: true },
        epistemicSummary: { statedFacts: [], observedFacts: [], inferredFacts: [], openQuestions: [] },
      }),
    };
  }
};
```

### 9.2 Tool registration (`server.ts`)

Each tool is registered with a schema, handler, and annotations block:

```typescript
server.tool(
  'openMission',
  {
    description: 'Open a new household mission under the active covenant',
    inputSchema: z.object({
      familyId: z.string(),
      missionClass: z.enum(['safety', 'care', 'harmony']),
      trigger: z.string(),
      subtype: z.string(),
      requestId: z.string().uuid(),
    }),
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  async (input) => openMissionHandler(input),
);
```

### 9.3 Tool handler pattern (all handlers follow this exactly)

```typescript
// openMission.ts
export async function openMissionHandler(
  input: OpenMissionInput,
): Promise<McpToolResponse<OpenMissionData>> {
  // 1. Idempotency check
  const existing = await repo.getEventByRequestId(input.requestId);
  if (existing) return existing.cachedResponse as McpToolResponse<OpenMissionData>;

  // 2. Resolve covenant (fail fast if none)
  const covenant = await repo.getActiveCovenant(input.familyId, covenantTypeForTrigger(input.trigger));
  if (!covenant) {
    return {
      voice: "There's no active covenant for this situation. You'll need to set one up first.",
      data: { error: true, reason: 'NO_ACTIVE_COVENANT', retryable: false },
      epistemicSummary: { statedFacts: [input.trigger], observedFacts: [], inferredFacts: [], openQuestions: ['What covenant should govern this mission?'] },
    };
  }

  // 3. Sensitivity gate
  if (covenant.sensitivity === 'high') {
    // return a confirmation-required response; do not open mission yet
    return confirmationRequiredResponse(covenant, input);
  }

  // 4. State machine — initial transition
  const transition = missionStateMachine.transition('OPEN', 'TRIAGING');
  if (!transition.ok) {
    return errorResponse(transition.error, input);
  }

  // 5. Covenant engine — evaluate opening event
  const openingEvent: MissionEvent = buildOpeningEvent(input, covenant);
  const decision = covenantEngine.evaluate(covenant, openingEvent);

  // 6. DynamoDB transaction: write mission + event atomically
  const mission = buildMission(input, covenant, 'TRIAGING');
  await repo.transactWriteMissionAndEvent(mission, openingEvent);

  // 7. Assemble epistemicSummary from structured data — NOT from Bedrock
  const summary: EpistemicSummary = {
    statedFacts: [`Trigger: ${input.trigger}`],
    observedFacts: [`Active covenant: ${covenant.type} v${covenant.version}`],
    inferredFacts: [],
    openQuestions: [covenant.rules[0]?.checklistSteps?.[0] ?? ''],
  };

  // 8. Generate voice via Bedrock (or template fallback)
  const voice = await bedrockGateway.generateVoice({
    mission, covenant, decision, summary,
  }) ?? buildVoiceTemplate(mission, covenant, decision);

  return { voice, data: { mission, nextStep: decision }, epistemicSummary: summary };
}
```

### 9.4 Tool catalog with full signatures

| Tool | Input fields | Output data type | readOnly | destructive | idempotent |
|------|-------------|-----------------|----------|-------------|------------|
| `compileCovenant` | `familyId`, `utterance`, `requestId` | `CovenantDraft` | false | false | true |
| `confirmCovenant` | `familyId`, `draftId`, `requestId` | `CovenantContract` | false | false | true |
| `getCovenant` | `familyId`, `type`, `version?` | `CovenantContract[]` | true | false | true |
| `openMission` | `familyId`, `missionClass`, `trigger`, `subtype`, `requestId` | `Mission` + next step | false | false | true |
| `advanceMission` | `missionId`, `stepCode`, `result`, `requestId` | `Mission` + next step | false | false | true |
| `escalateMission` | `missionId`, `reason`, `requestId` | `EscalationDecision` | false | true | true |
| `closeMission` | `missionId`, `resolution`, `confirmedSteps[]`, `requestId` | `Mission` | false | false | true |
| `checkIn` | `familyId`, `careProfileId`, `windowId` | `{ checkedIn, lastCheckInAt? }` | true | false | true |
| `remindMedication` | `careProfileId`, `doseCode`, `requestId` | `{ reminderSent }` | false | false | true |
| `escalateCare` | `careProfileId`, `missedDoseCount`, `requestId` | `EscalationDecision` | false | true | true |
| `proposeMealPlan` | `familyId`, `scheduleHints` | `MealPath[]` + `BurdenScore[]` | true | false | true |
| `replanMeal` | `familyId`, `lateByMinutes`, `memberRole`, `requestId` | `Mission` + `MealPath[]` | false | false | true |
| `recordMealDecision` | `missionId`, `mealCode`, `decisionOwnerRole`, `requestId` | `Mission` | false | false | true |
| `queryBurden` | `familyId`, `windowDays?` | `BurdenScore[]` | true | false | true |
| `suggestReassignment` | `familyId`, `taskType` | `{ suggested, excluded, reason }` | true | false | true |
| `recordReplayEvent` | `missionId`, `event`, `requestId` | `{ recorded }` | false | false | true |
| `replayCounterfactual` | `sourceMissionId`, `scenario`, `requestId` | `ReplayResult` | true | false | true |
| `getAuditLog` | `missionId` | `MissionEvent[]` | true | false | true |

---

### 10. MCP Apps UI Contract Design

### 10.1 Every `data` response includes a `_ui` hint block

```typescript
interface UiHint {
  cardType:
    | 'mission-status'
    | 'covenant-summary'
    | 'meal-proposal'
    | 'burden-dashboard'
    | 'replay-diff'
    | 'audit-timeline'
    | 'confirmation-required'
    | 'error';
  expandable: boolean;   // true if card has a detail view
  simulated: boolean;    // true if any data in this card is simulated, not live
  simulatedFields?: string[];  // which fields are simulated
}
```

Every `McpToolResponse.data` object includes a `_ui: UiHint` field. The simulator reads
`_ui.cardType` to select the correct React component to render.

### 10.2 Component selection map

```typescript
const CARD_MAP: Record<UiHint['cardType'], React.ComponentType> = {
  'mission-status':        MissionCard,
  'covenant-summary':      CovenantCard,
  'meal-proposal':         MealPlanCard,
  'burden-dashboard':      BurdenDashboard,
  'replay-diff':           ReplayViewer,
  'audit-timeline':        AuditTimeline,
  'confirmation-required': ConfirmationCard,
  'error':                 ErrorCard,
};
```

### 10.3 Compact vs expanded card contract

Every card renders in two modes. The toggle state is local to the component.

**Compact mode** — always visible:
- Mission state badge (colour-coded: OPEN=grey, TRIAGING=yellow, ACTIVE=blue, ESCALATED=red, CLOSED=green)
- One-line summary from `voice` field
- "Simulated" badge if `_ui.simulated === true`

**Expanded mode** — shown on tap/click:
- Full `epistemicSummary` rendered as three labelled sections: "You said", "Your covenant shows", "I'm inferring"
- `openQuestions[]` shown as "Still unclear:" list
- `AuditTimeline` with all events for the current mission
- `policyBasis` for the most recent transition shown as "Authorised by rule {ruleId} v{version}"

### 10.4 Voice output contract (SIM)

The simulator's `VoiceOutput` component:
1. Receives `voice: string` from the tool response
2. Calls `window.speechSynthesis.speak(new SpeechSynthesisUtterance(voice))`
3. Sets `rate = 0.95`, `pitch = 1.0`, `lang = 'en-US'`
4. Never reads aloud any content from `data` — only `voice`
5. Never reads aloud `epistemicSummary` fields directly; they are visual-only
6. Shows a speaking indicator (animated waveform) while `isSpeaking`

---

---

## Data Models

### 11. DynamoDB Single-Table Design

### 11.1 Table name: `kithweal`

Single table with composite key `pk` (partition key, String) + `sk` (sort key, String).
All entity types share the same table. Entity type is encoded in the `pk` and `sk` prefixes.

### 11.2 Entity access patterns

| Entity | pk | sk | Access pattern |
|--------|----|----|---------------|
| CovenantContract | `FAMILY#{familyId}` | `COVENANT#{covenantId}#V#{version}` | GetItem by exact version; Query by pk + sk begins_with `COVENANT#` |
| Active covenant lookup | GSI: `gsiType` = `COVENANT#{type}`, `gsiStatus` = `active` | — | GSI query for active covenant by type |
| Mission | `FAMILY#{familyId}` | `MISSION#{missionId}` | GetItem; Query by pk |
| MissionEvent | `MISSION#{missionId}` | `EVENT#{ISO8601}#{ulid}` | Query by pk; sorted by sk = chronological |
| Idempotency record | `IDEMPOTENCY#{requestId}` | `RESULT` | GetItem; conditional PutItem |
| BurdenLedgerEntry | `FAMILY#{familyId}` | `BURDEN#{memberId}#W#{windowStart}` | Query by pk + sk begins_with `BURDEN#{memberId}` |
| ReplayArtifact | `FAMILY#{familyId}` | `REPLAY#{replayId}` | GetItem; Query by pk |
| CovenantDraft | `FAMILY#{familyId}` | `DRAFT#{draftId}` | GetItem; TTL 24h (drafts not confirmed expire) |

### 11.3 GSI for active covenant lookup

```
GSI name: ActiveCovenantByType
Partition key: gsiType  (String)  e.g. "COVENANT#medication"
Sort key:      gsiStatus (String) e.g. "active"
Projection: ALL
```

Query to get active medication covenant for a family:
```typescript
const result = await ddb.query({
  TableName: 'kithweal',
  IndexName: 'ActiveCovenantByType',
  KeyConditionExpression: 'gsiType = :t AND gsiStatus = :s',
  FilterExpression: 'familyId = :fid',
  ExpressionAttributeValues: {
    ':t': `COVENANT#${type}`,
    ':s': 'active',
    ':fid': familyId,
  },
  Limit: 1,
});
```

### 11.4 Conditional expressions

**Mission state transition** (optimistic lock on current state):
```typescript
await ddb.transactWrite({
  TransactItems: [
    {
      Update: {
        TableName: 'kithweal',
        Key: { pk: `FAMILY#${familyId}`, sk: `MISSION#${missionId}` },
        UpdateExpression: 'SET #state = :newState, updatedAt = :ts',
        ConditionExpression: '#state = :expectedState',
        ExpressionAttributeNames: { '#state': 'state' },
        ExpressionAttributeValues: {
          ':newState': newState,
          ':expectedState': expectedState,
          ':ts': new Date().toISOString(),
        },
      },
    },
    {
      Put: {
        TableName: 'kithweal',
        Item: eventItem,
        ConditionExpression: 'attribute_not_exists(pk)',  // append-only guard
      },
    },
  ],
});
```

**Idempotency check and set** (atomic):
```typescript
try {
  await ddb.put({
    TableName: 'kithweal',
    Item: {
      pk: `IDEMPOTENCY#${requestId}`,
      sk: 'RESULT',
      cachedResponse: JSON.stringify(response),
      ttl: Math.floor(Date.now() / 1000) + 86400,  // 24h TTL
    },
    ConditionExpression: 'attribute_not_exists(pk)',
  });
} catch (e) {
  if (e.name === 'ConditionalCheckFailedException') {
    // Already processed — fetch and return cached response
    const cached = await ddb.get({ ... });
    return JSON.parse(cached.Item.cachedResponse);
  }
  throw e;
}
```

### 11.5 TTL fields

| Entity | TTL field | Expiry |
|--------|-----------|--------|
| `CovenantDraft` | `ttl` | 24 hours after `compiledAt` |
| `BurdenLedgerEntry` | `ttl` | 8 days after `windowStart` |
| Idempotency record | `ttl` | 24 hours after creation |

---

---

## Correctness Properties

### 12. Idempotency and Versioning Strategy

### 12.1 Request-level idempotency

Every state-changing tool call requires a `requestId: UUID` in its input. The handler:

1. Performs a `GetItem` on `IDEMPOTENCY#{requestId}` before any logic.
2. If the item exists: deserialise `cachedResponse` and return it immediately.
3. If the item does not exist: execute the full handler logic.
4. On success: write the idempotency record atomically using `attribute_not_exists(pk)`.
5. If the `Put` raises `ConditionalCheckFailedException`: another concurrent invocation beat us;
   fetch the cached response and return it.

This pattern means the handler logic executes at most once per `requestId` even under Lambda
retries or duplicate network sends from the simulator.

### 12.2 Covenant versioning

```
v1 (status: superseded) ─── v2 (status: superseded) ─── v3 (status: active)
     ▲                             ▲                           ▲
     │                             │                           │
 mission-001               mission-002                  mission-003
 (locked to v1)            (locked to v2)               (locked to v3)
```

- All three versions are present in DynamoDB.
- A mission reads its locked version at open time and uses it for its entire lifetime.
- Replay artifacts snapshot the covenant version alongside each event.
- No migration of missions between covenant versions.

### 12.3 Event ordering guarantee

Event sort key `EVENT#{ISO8601}#{ulid}` gives total ordering within a mission partition:
- ISO 8601 timestamp gives coarse ordering.
- ULID suffix gives monotonic tie-breaking within the same millisecond.
- DynamoDB Query with `ScanIndexForward: true` returns events in creation order.

---

---

## Error Handling

### 13. Fault-Injection Behavior

For each failure mode, the table defines the exact handler behavior. All failures return HTTP 200
to the MCP client with a structured error in `data`.

| Failure | `data` response | `voice` response | DynamoDB writes | Bedrock called |
|---------|----------------|-----------------|-----------------|---------------|
| DynamoDB `TransactWrite` fails (conditional check) | `{ error: true, reason: 'STATE_CONFLICT', retryable: true }` | "Another update happened at the same time. Try again in a moment." | None (transaction rolled back) | No |
| DynamoDB timeout (any operation) | `{ error: true, reason: 'DB_TIMEOUT', retryable: true }` | "I wasn't able to save that right now. Your household data is safe and unchanged." | None | No |
| Bedrock invocation error | `data` unaffected; `voice` falls back to template | Template string from `buildVoiceTemplate()` | Logs `BEDROCK_FAILED` event | No (failed) |
| Bedrock output fails dignity filter | `data` unaffected; `voice` substituted | Fallback template keyed by `dignityConstraints.fallbackTemplateKey` | Logs `DIGNITY_FILTER_APPLIED` event | Yes (output discarded) |
| Zod schema validation failure on input | `{ error: true, reason: 'INVALID_INPUT:${fieldName}', retryable: false }` | "I didn't get all the information I need for that. Could you try again?" | None | No |
| No active covenant found | `{ error: true, reason: 'NO_ACTIVE_COVENANT', retryable: false }` | "There's no active covenant for this situation. You'll need to set one up first." | None | No |
| Illegal state transition | `{ error: true, reason: 'ILLEGAL_TRANSITION:${from}→${to}', transitionError: true, retryable: false }` | "I can't move this mission to that step right now. It's in [current state]." | None | No |
| Lambda timeout (30s) | Lambda returns HTTP 200 with generic error body | "I ran out of time on that request. Please try again." | Depends on where timeout occurred; transaction ensures atomicity | Bedrock may have been called |
| Missing `requestId` | `{ error: true, reason: 'MISSING_REQUEST_ID', retryable: false }` | Rejected at schema validation; never reaches handler | None | No |

### 13.1 Bedrock fallback template system

```typescript
// bedrockGateway.ts
const VOICE_TEMPLATES: Record<string, (ctx: VoiceContext) => string> = {
  'mission-opened-safety': (ctx) =>
    `I've opened a ${ctx.mission.subtype} safety mission. ${ctx.nextStep}.`,
  'mission-opened-care': (ctx) =>
    `I've started a care check-in. ${ctx.nextStep}.`,
  'mission-escalated': (ctx) =>
    `Based on your household's care covenant, I've passed this to the right person to follow up.`,
  'meal-proposed': (ctx) =>
    `Based on what's available, ${ctx.mealPaths[0].mealName} takes about ${ctx.mealPaths[0].prepMinutes} minutes. Want me to go with that?`,
  // ... one template per distinct tool context
};

export async function generateVoice(ctx: VoiceContext): Promise<string> {
  try {
    const result = await bedrockClient.send(/* ... */);
    const output = extractText(result);
    if (failsDignityFilter(output, ctx.covenant?.dignityConstraints)) {
      logDignityFilterApplied(ctx);
      return VOICE_TEMPLATES[ctx.templateKey]?.(ctx) ?? fallbackGeneric(ctx);
    }
    return output;
  } catch {
    return VOICE_TEMPLATES[ctx.templateKey]?.(ctx) ?? fallbackGeneric(ctx);
  }
}
```

---

### 14. Evidence and Attribution Model

### 14.1 `EvidenceRecord` lifecycle

Every factual claim that influences a policy decision is recorded as an `EvidenceRecord` in
`kithweal_events` with `eventType: 'EVIDENCE_RECORDED'`.

```
[User says "the water is near the cabinet"]
        │
        ▼
EvidenceRecord {
  evidenceId: ulid(),
  missionId,
  claim: "water location: near cabinet",
  factType: "stated",
  confidence: "high",
  source: "user-voice",
  recordedAt: ISO8601,
}
        │
        ▼
covenantEngine.evaluate() receives this evidence in the event payload
        │
        ▼
PolicyDecision references evidenceId in policyBasis.evaluatedInputs
```

If the user later says "actually, it was under the sink", a new `EvidenceRecord` with
`factType: 'stated'` is written and the previous one gets `refutedAt` set. The covenant
engine re-evaluates with the updated evidence. Both records remain in the audit log.

### 14.2 `factType` phrasing rules (enforced in `bedrockGateway.ts` system prompt)

```
stated   → "you mentioned", "you said", "you reported", "you told me"
observed → "based on your covenant", "your records show", "according to your household rules"
inferred → "it looks like", "I'm inferring", "given the timing", "I'm assuming"
recommended → "I'd suggest", "the next step would be", "you might consider"
```

The Bedrock system prompt contains these four rows verbatim and instructs the model to use
exactly these patterns for each `factType` in the `epistemicSummary`. Deviation from these
patterns does not fail dignity filtering but is flagged in the Bedrock audit log.

### 14.3 `openQuestions[]` population rules

```typescript
function buildOpenQuestions(
  covenant: CovenantContract,
  mission: Mission,
  confirmedSteps: string[],
): string[] {
  const questions: string[] = [];

  const pendingChecklist = (covenant.rules[0]?.checklistSteps ?? [])
    .filter(s => !confirmedSteps.includes(s));

  if (pendingChecklist.length > 0)
    questions.push(`Checklist step pending: ${pendingChecklist[0]}`);

  if (mission.state === 'TRIAGING' && !mission.planConfirmed)
    questions.push('Waiting for your confirmation to continue.');

  return questions;
}
```

---

### 15. Consent and Security Model

### 15.1 Consent rules for Care Dignity

| Action | Requires consent from |
|--------|----------------------|
| Open a care mission | Any household member with a bound role |
| Send a reminder to the care recipient | System (automatic, per covenant) |
| Notify a family contact | Covenant must list the contact role in `escalationPath`; OR care recipient has set `delegation: true` in their care profile |
| Record a `FAMILY_NOTIFIED` event | Only after the above consent check passes |
| Surface care events in burden dashboard | Never (hard prohibition, no override) |

### 15.2 IAM least-privilege table

```
Lambda execution role:

dynamodb:PutItem        → all 5 entity types in kithweal table
dynamodb:GetItem        → all 5 entity types
dynamodb:Query          → all 5 entity types
dynamodb:UpdateItem     → covenants, missions, burden entries ONLY
                          (NOT events — append-only enforced at IAM level)
dynamodb:TransactWriteItems → all 5 entity types
bedrock:InvokeModel     → arn:aws:bedrock:*::foundation-model/amazon.nova-lite-v1:0
                          arn:aws:bedrock:*::foundation-model/anthropic.claude-3-haiku-*
logs:CreateLogGroup     → Lambda log group
logs:CreateLogStream    → Lambda log stream
logs:PutLogEvents       → Lambda log stream

DENIED (no statement grants):
dynamodb:DeleteItem     → all tables
dynamodb:Scan           → all tables
dynamodb:UpdateItem     → kithweal events (no UpdateItem permission on event sk pattern)
```

### 15.3 Demo security notes

- Lambda Function URL auth: `NONE` for hackathon demo (document this explicitly in `docs/architecture.md`)
- No real PII in seed data; fictional names and fictional medication names only
- No real phone numbers or contact details in any seed or demo data
- Bedrock input: user utterances are passed through `sanitizeUtterance()` before reaching the Bedrock prompt; this strips any content that looks like a system prompt injection attempt (strings containing "ignore previous instructions", "you are now", "disregard")
- Production path (post-hackathon): Lambda Function URL with `AWS_IAM` auth + Cognito-issued tokens

---

### 16. Accessibility and Voice-Only Mode

### 16.1 Voice-only completeness requirement

Every interaction must be completable without looking at the screen. The `voice` field alone
must convey all information needed to make the next decision. Specifically:

| Scenario | Voice-only completeness |
|----------|------------------------|
| Safety mission triage | Voice states the next checklist step and the confirmation phrase ("say 'done' or 'yes'") |
| Care check-in | Voice states what was found and what will happen next; user can say "stop" to cancel |
| Meal re-plan | Voice proposes one primary option and one alternative; user can say "yes", "next option", or "cancel" |
| Replay result | Voice summarises the divergence in one sentence (RPL-006 framing) |

### 16.2 Simulator accessibility requirements

- All interactive elements have `aria-label` attributes
- Voice input button: `aria-label="Tap to speak"`, `aria-pressed={isListening}`
- Mission state badge: `role="status"`, `aria-live="polite"` so screen readers announce state changes
- Audit timeline: `role="log"`, `aria-live="polite"` for incremental event announcements
- Disclaimer banner: `role="banner"`, not dismissible, always in the DOM
- Simulated badges: `aria-label="This data is simulated, not live"`
- Colour is never the only indicator of state — state badge includes text label alongside colour
- Minimum contrast ratio 4.5:1 for all text (WCAG 2.1 AA)

### 16.3 Text input fallback

When `window.SpeechRecognition` is not available:

```typescript
function useSpeechInput() {
  const supported = typeof window !== 'undefined' &&
    ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);

  if (!supported) {
    return {
      isListening: false,
      transcript: '',
      mode: 'text' as const,
      start: () => {},
      stop: () => {},
    };
  }
  // ... full implementation
}
```

The `Home` page renders either `<VoiceInputButton>` or `<TextInputFallback>` based on
`mode === 'text'`. The text fallback is labelled "Text mode — voice not available in this browser."

---

---

## Testing Strategy

### 17. Test Strategy

### 17.1 Unit tests (`packages/mcp-server/tests/unit/`)

All unit tests use Vitest. No AWS SDK calls in unit tests — all I/O is injected as function arguments.

| File | Coverage target | Key cases |
|------|----------------|-----------|
| `covenantEngine.test.ts` | `covenantEngine.evaluate()` | All 3 covenant types; threshold boundary (at, below, above); `fastEscalation` condition; missing covenant returns safe error |
| `covenantValidator.test.ts` | `validateCovenantDraft()` | All 5 validation rules; valid draft passes; each invalid case returns correct error code |
| `missionStateMachine.test.ts` | `transition()` | All 7 legal transitions return `ok: true`; all 13 illegal transitions return `ok: false` with correct code; CLOSED→anything is illegal |
| `burdenBalancer.test.ts` | `computeScores()`, `suggestOwner()` | Score aggregation; 2× median exclusion triggers; tie-break by LRU; care task exclusion; empty candidates returns safe string |
| `replayEngine.test.ts` | `replay()` | Known divergence at index 2; no-divergence identical scenario; divergence at index 0 edge case; all three override types |
| `mealPeaceEngine.test.ts` | `filterExcludedMeals()`, `scoreMealPath()`, `computeArrival()` | Dietary exclusion; repetition exclusion; arrival alignment boundaries; peacePriority scoring |
| `completionGate.test.ts` | `checkCompletionGate()` | All 3 completionSemantics; checklist with missing steps; explicit confirmation not yet set |
| `schemas.test.ts` | All Zod schemas | Valid objects parse; missing required fields fail; enum values validated |

### 17.2 Integration tests (`packages/mcp-server/tests/integration/`)

Integration tests run against a local DynamoDB (DynamoDB Local via Docker) using real AWS SDK calls. They test the repository layer in isolation.

```typescript
// dynamoRepository.integration.test.ts
describe('putEvent append-only guard', () => {
  it('should not allow two events with the same requestId', async () => {
    const event = buildTestEvent({ requestId: 'req-001' });
    await repo.putEvent(event);
    await expect(repo.putEvent(event)).rejects.toThrow('ConditionalCheckFailedException');
  });
});
```

### 17.3 E2E tests (`packages/mcp-server/tests/e2e/`)

E2E tests use Playwright to call the deployed Lambda Function URL (or local dev server). They
verify tool call chains produce the expected audit trails.

```
scenarioA.test.ts  — Kitchen sink leak: OPEN→TRIAGING→ACTIVE→CLOSED; 4 audit events
scenarioB.test.ts  — Medication: checkIn→remindMedication→escalateCare; FAMILY_NOTIFIED event
scenarioC.test.ts  — Dinner: replanMeal→suggestReassignment→recordMealDecision; burden updated
```

Each E2E test ends by calling `getAuditLog` and asserting on `eventType` sequence.

### 17.4 Vitest configuration

```typescript
// vitest.config.ts (root)
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          include: ['packages/*/tests/unit/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        test: {
          include: ['packages/*/tests/integration/**/*.test.ts'],
          environment: 'node',
          setupFiles: ['tests/setup/dynamoLocal.ts'],
        },
      },
    ],
  },
});
```

---

### 18. Sequence Diagrams

### 18.1 Create Covenant

```
User          Simulator      MCP Server       Bedrock        DynamoDB
  │                │                │               │               │
  │ "If the        │                │               │               │
  │  sink leaks,   │                │               │               │
  │  we check the  │                │               │               │
  │  valve first"  │                │               │               │
  │───────────────▶│                │               │               │
  │                │ compileCovenant│               │               │
  │                │ (utterance,    │               │               │
  │                │  requestId)    │               │               │
  │                │───────────────▶│               │               │
  │                │                │ extractFields │               │
  │                │                │──────────────▶│               │
  │                │                │◀── CovenantDraft (raw) ──────│
  │                │                │               │               │
  │                │                │ validateDraft()               │
  │                │                │ (pure, no I/O)                │
  │                │                │               │               │
  │                │                │ write DRAFT#{draftId}         │
  │                │                │──────────────────────────────▶│
  │                │                │               │               │
  │                │◀── CovenantDraft + validationErrors ──────────│
  │                │                │               │               │
  │◀── voice: "Here's what I compiled. Does this look right?" ─────│
  │    data: CovenantDraft          │               │               │
  │                │                │               │               │
  │ "Yes, that's   │                │               │               │
  │  right"        │                │               │               │
  │───────────────▶│                │               │               │
  │                │ confirmCovenant│               │               │
  │                │ (draftId,      │               │               │
  │                │  requestId)    │               │               │
  │                │───────────────▶│               │               │
  │                │                │ getActiveCovenant(type)       │
  │                │                │──────────────────────────────▶│
  │                │                │◀── existing v1 (or null) ─────│
  │                │                │               │               │
  │                │                │ transact:                     │
  │                │                │   supersede v1                │
  │                │                │   put v2 (active)             │
  │                │                │──────────────────────────────▶│
  │                │                │               │               │
  │◀── voice: "Your plumbing covenant is now active (version 2)." ─│
```

### 18.2 Trigger Mission from Covenant

```
User          Simulator      MCP Server     CovenantEngine   DynamoDB
  │                │                │               │               │
  │ "There's water │                │               │               │
  │  near the sink"│                │               │               │
  │───────────────▶│                │               │               │
  │                │ openMission    │               │               │
  │                │ (safety,       │               │               │
  │                │  water-leak,   │               │               │
  │                │  requestId)    │               │               │
  │                │───────────────▶│               │               │
  │                │                │ idempotency check             │
  │                │                │──────────────────────────────▶│
  │                │                │◀── not found ─────────────────│
  │                │                │               │               │
  │                │                │ getActiveCovenant(plumbing)   │
  │                │                │──────────────────────────────▶│
  │                │                │◀── CovenantContract v2 ───────│
  │                │                │               │               │
  │                │                │ sensitivity=low: no gate      │
  │                │                │               │               │
  │                │                │ transition(OPEN→TRIAGING) ok  │
  │                │                │               │               │
  │                │                │ evaluate(covenant, event)     │
  │                │                │──────────────▶│               │
  │                │                │◀── PolicyDecision: TRIAGING   │
  │                │                │               │               │
  │                │                │ transact: put Mission(TRIAGING)
  │                │                │           put EVENT(MISSION_OPENED)
  │                │                │──────────────────────────────▶│
  │                │                │               │               │
  │                │                │ write IDEMPOTENCY#{requestId} │
  │                │                │──────────────────────────────▶│
  │                │                │               │               │
  │◀── voice: "I've opened a Safety Mission. Is the shut-off valve accessible?"
  │    data: { mission, nextStep, _ui: { cardType: 'mission-status' } }
```

### 18.3 Medication Reminder Not Acknowledged

```
User          Simulator      MCP Server     CovenantEngine   DynamoDB
  │                │                │               │               │
  │ "Check if Nne  │                │               │               │
  │  took her      │                │               │               │
  │  Cardiozol"    │                │               │               │
  │───────────────▶│ checkIn        │               │               │
  │                │───────────────▶│               │               │
  │                │                │ query events: CHECKIN#evening  │
  │                │                │──────────────────────────────▶│
  │                │                │◀── empty ─────────────────────│
  │                │                │               │               │
  │◀── voice: "It looks like the evening dose window has passed. I'll send a quiet reminder."
  │                │                │               │               │
  │                │ remindMedication               │               │
  │                │───────────────▶│               │               │
  │                │                │ put EVENT(REMINDER_SENT)      │
  │                │                │──────────────────────────────▶│
  │                │                │               │               │
  │ [no response / │                │               │               │
  │  "she forgot"] │                │               │               │
  │───────────────▶│ escalateCare   │               │               │
  │                │ (missedCount:1)│               │               │
  │                │───────────────▶│               │               │
  │                │                │ checkAmbiguity: not ambiguous │
  │                │                │               │               │
  │                │                │ evaluate(medicationCovenant,  │
  │                │                │   { missedDoseCount: 1 })     │
  │                │                │──────────────▶│               │
  │                │                │◀── EscalationDecision:        │
  │                │                │    step 1, targetRole: family-contact
  │                │                │    severity: normal           │
  │                │                │    deferredByQuietHours: false│
  │                │                │               │               │
  │                │                │ transact: put Mission(ESCALATED)
  │                │                │           put EVENT(ESCALATION_TRIGGERED)
  │                │                │           put EVENT(FAMILY_NOTIFIED, role: family-contact)
  │                │                │──────────────────────────────▶│
  │                │                │               │               │
  │◀── voice: "I've noted this and will let your family contact know, as your care covenant specifies."
  │    data: { escalationDecision, _ui: { cardType: 'mission-status', simulated: true, simulatedFields: ['notification'] } }
```

### 18.4 Kitchen Leak Triage

```
User          Simulator      MCP Server     CovenantEngine   DynamoDB
  │                │                │               │               │
  │ [mission TRIAGING already opened — see 18.2]                    │
  │                │                │               │               │
  │ "Yes, the      │                │               │               │
  │  valve is      │                │               │               │
  │  accessible"   │                │               │               │
  │───────────────▶│ advanceMission │               │               │
  │                │ (step: valve-check, result: confirmed)         │
  │                │───────────────▶│               │               │
  │                │                │ transition(TRIAGING→ACTIVE) ok│
  │                │                │ evaluate(plumbingCovenant,    │
  │                │                │   valveAccessible: true)      │
  │                │                │──────────────▶│               │
  │                │                │◀── PolicyDecision: ACTIVE     │
  │                │                │    policyBasis: rule-001 v2   │
  │                │                │               │               │
  │                │                │ transact: put Mission(ACTIVE)  │
  │                │                │           put EVENT(STATE_ADVANCED, policyBasis)
  │                │                │──────────────────────────────▶│
  │                │                │               │               │
  │◀── voice: "Good. Based on your plumbing covenant, close the valve under the sink. Say 'done' when finished."
  │                │                │               │               │
  │ "Done"         │                │               │               │
  │───────────────▶│ advanceMission │               │               │
  │                │ (step: valve-closed, result: confirmed)        │
  │                │───────────────▶│               │               │
  │                │                │ checkCompletionGate:          │
  │                │                │   completionSemantics = all-checklist-steps-confirmed
  │                │                │   pendingSteps: [] (all confirmed)
  │                │                │               │               │
  │                │                │ transition(ACTIVE→CLOSED) ok  │
  │                │                │ transact: put Mission(CLOSED) │
  │                │                │           put EVENT(MISSION_CLOSED, transitionReason: checklist-completed)
  │                │                │──────────────────────────────▶│
  │                │                │               │               │
  │◀── voice: "You've told me you've closed the valve. The safety mission is complete."
```

### 18.5 Dinner Conflict Re-planning

```
User          Simulator      MCP Server    BurdenBalancer  DynamoDB
  │                │                │               │               │
  │ "I'm 45 mins   │                │               │               │
  │  late tonight" │                │               │               │
  │───────────────▶│ replanMeal     │               │               │
  │                │ (lateBy:45,    │               │               │
  │                │  memberRole:   │               │               │
  │                │  co-resident)  │               │               │
  │                │───────────────▶│               │               │
  │                │                │ openMission(harmony, dinner-delay)
  │                │                │ [as in 18.2]  │               │
  │                │                │               │               │
  │                │                │ queryBurden(familyId)         │
  │                │                │──────────────────────────────▶│
  │                │                │◀── BurdenLedgerEntries ────────│
  │                │                │               │               │
  │                │                │ computeScores(entries)        │
  │                │                │──────────────▶│               │
  │                │                │◀── [Jordan:3, Sam:1, Emeka:1] │
  │                │                │               │               │
  │                │                │ suggestOwner(candidates)      │
  │                │                │──────────────▶│               │
  │                │                │◀── { memberId: Sam,           │
  │                │                │     excluded: [Jordan],       │
  │                │                │     reason: EXCLUDED_OVER_2X_MEDIAN }
  │                │                │               │               │
  │                │                │ getActiveCovenant(meal)       │
  │                │                │──────────────────────────────▶│
  │                │                │◀── MealCovenantContract ───────│
  │                │                │               │               │
  │                │                │ mealPeaceEngine.propose(ctx)  │
  │                │                │ [pasta: good alignment, sat-risk: low]
  │                │                │ [stir-fry: tight alignment, sat-risk: medium]
  │                │                │               │               │
  │◀── voice: "Given you're late and Jordan has handled the last few dinners, I'd suggest Sam takes the lead tonight. Pasta takes 20 minutes — that lines up well with your arrival. Want me to set that as the plan?"
  │    data: { mealPaths: [...], suggestedOwner: Sam, burdenReduction: { taskType: 'dinner-planning', relievedRole: 'primary' } }
  │                │                │               │               │
  │ "Yes"          │                │               │               │
  │───────────────▶│ recordMealDecision             │               │
  │                │ (meal: pasta,  │               │               │
  │                │  owner: Sam)   │               │               │
  │                │───────────────▶│               │               │
  │                │                │ transact: put Mission(CLOSED) │
  │                │                │           put EVENT(MEAL_DECISION_RECORDED, decisionOwner: Sam)
  │                │                │           increment burden: Sam, dinner-planning
  │                │                │──────────────────────────────▶│
  │                │                │               │               │
  │◀── voice: "Done. I've set pasta as the plan for tonight, with Sam leading."
```

### 18.6 Replay Alternate Household Rule

```
User          Simulator      MCP Server    ReplayEngine    DynamoDB
  │                │                │               │               │
  │ "What if we    │                │               │               │
  │  needed 2      │                │               │               │
  │  missed doses  │                │               │               │
  │  before        │                │               │               │
  │  notifying?"   │                │               │               │
  │───────────────▶│ replayCounterfactual           │               │
  │                │ (sourceMissionId,              │               │
  │                │  overrideType: threshold,      │               │
  │                │  override: { threshold: 2 })   │               │
  │                │───────────────▶│               │               │
  │                │                │ getEvents(sourceMissionId)    │
  │                │                │──────────────────────────────▶│
  │                │                │◀── MissionEvent[4] ────────────│
  │                │                │               │               │
  │                │                │ getActiveCovenant(medication) │
  │                │                │──────────────────────────────▶│
  │                │                │◀── CovenantContract v1 ────────│
  │                │                │               │               │
  │                │                │ applyOverride: rules[0].escalationRule.threshold = 2
  │                │                │               │               │
  │                │                │ replay(events, hypotheticalCovenant)
  │                │                │──────────────▶│               │
  │                │                │               │ re-evaluate each event
  │                │                │               │ event[2]: missedDoseCount=1, threshold=2
  │                │                │               │ original: ESCALATE
  │                │                │               │ hypo: CONTINUE
  │                │                │               │ → DivergencePoint at index 2
  │                │                │◀── ReplayResult               │
  │                │                │               │               │
  │                │                │ put ReplayArtifact            │
  │                │                │──────────────────────────────▶│
  │                │                │               │               │
  │◀── voice: "If your covenant had required two missed doses, the family would not have been notified last night. The path diverged at the escalation check."
  │    data: { replayResult, _ui: { cardType: 'replay-diff' } }
```

### 18.7 Model Outage Graceful Fallback

```
User          Simulator      MCP Server    BedrockGateway  DynamoDB
  │                │                │               │               │
  │ "I'm late for  │                │               │               │
  │  dinner"       │                │               │               │
  │───────────────▶│ replanMeal     │               │               │
  │                │───────────────▶│               │               │
  │                │                │ [all engine logic completes normally]
  │                │                │               │               │
  │                │                │ generateVoice(ctx)            │
  │                │                │──────────────▶│               │
  │                │                │               │ BedrockClient.send()
  │                │                │               │ → ServiceUnavailableException
  │                │                │               │               │
  │                │                │               │ log BEDROCK_FAILED event
  │                │                │               │──────────────▶│
  │                │                │               │               │
  │                │                │◀── null (fallback signal) ─────│
  │                │                │               │               │
  │                │                │ VOICE_TEMPLATES['meal-proposed'](ctx)
  │                │                │ → "Based on what's available, pasta
  │                │                │    takes about 20 minutes. Want me
  │                │                │    to go with that?"
  │                │                │               │               │
  │◀── voice: "Based on what's available, pasta takes about 20 minutes. Want me to go with that?"
  │    data: { mealPaths: [...], _bedrockFallback: true }
  │                │                │               │               │
  │ [data field is fully populated; only voice is template-generated]
```

---

### 19. Open-Source Companion Package Boundaries

### 19.1 Package: `household-covenant-schema`

Repository: separate public GitHub repo, created during hackathon window.
License: MIT. Runtime dependency: `zod` only.

```
src/
  schemas/
    covenant.ts       ← CovenantDraftSchema, CovenantContractSchema
    mission.ts        ← MissionSchema, MissionEventSchema
    event.ts          ← EvidenceRecordSchema, EscalationDecisionSchema
    replay.ts         ← ReplayScenarioSchema, ReplayResultSchema
  validators/
    validateCovenantContract.ts
    validateMissionSequence.ts
    detectStaleVersion.ts
    verifyReplayConsistency.ts
  index.ts
```

### 19.2 Validator contracts

```typescript
// validateCovenantContract.ts
export function validateCovenantContract(
  covenant: unknown,
): { valid: true; contract: CovenantContract } | { valid: false; errors: string[] } {
  const result = CovenantContractSchema.safeParse(covenant);
  if (!result.success) {
    return { valid: false, errors: result.error.issues.map(i => i.message) };
  }
  const errors: string[] = [];
  // Escalation steps must be 1-based and contiguous
  result.data.escalationPath.forEach((step, i) => {
    if (step.stepIndex !== i + 1) errors.push(`ESCALATION_STEP_GAP at index ${i}`);
  });
  if (errors.length > 0) return { valid: false, errors };
  return { valid: true, contract: result.data };
}

// validateMissionSequence.ts
const LEGAL: Record<MissionState, MissionState[]> = {
  OPEN: ['TRIAGING', 'CLOSED'], TRIAGING: ['ACTIVE', 'CLOSED'],
  ACTIVE: ['ESCALATED', 'CLOSED'], ESCALATED: ['CLOSED'], CLOSED: [],
};
export function validateMissionSequence(
  events: MissionEvent[],
): { valid: true } | { valid: false; illegalTransition: string; atIndex: number } {
  let current: MissionState = 'OPEN';
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (!e.payload?.state) continue;
    const next = e.payload.state as MissionState;
    if (!LEGAL[current].includes(next)) {
      return { valid: false, illegalTransition: `${current}→${next}`, atIndex: i };
    }
    current = next;
  }
  return { valid: true };
}

// detectStaleVersion.ts
export function detectStaleVersion(
  covenantVersion: number,
  latestVersion: number,
): boolean {
  return covenantVersion < latestVersion;
}

// verifyReplayConsistency.ts
export function verifyReplayConsistency(
  artifact: ReplayArtifact,
): { consistent: true } | { consistent: false; reason: string } {
  const n = artifact.replayedEvents.length;
  for (const dp of artifact.divergencePoints) {
    if (dp.index < 0 || dp.index >= n)
      return { consistent: false, reason: `DivergencePoint index ${dp.index} out of bounds (${n} events)` };
  }
  const sorted = [...artifact.divergencePoints].sort((a, b) => a.index - b.index);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].index <= sorted[i - 1].index)
      return { consistent: false, reason: `Non-ascending divergencePoint indices at positions ${i - 1} and ${i}` };
  }
  return { consistent: true };
}
```

### 19.3 Dependency link

`@kithweal/shared-contracts/package.json`:
```json
{
  "dependencies": {
    "household-covenant-schema": "^0.1.0"
  }
}
```

`@kithweal/shared-contracts/src/index.ts`:
```typescript
export * from 'household-covenant-schema';
// Additional KithWealAI-specific schemas that depend on the OSS base schemas
export * from './schemas/mcp-response';
export * from './schemas/burden';
export * from './schemas/mealContext';
```

---

### 20. Submission-Readiness Checklist

### Infrastructure
- [ ] `cdk deploy --all` completes with zero errors
- [ ] Lambda Function URL is reachable: `curl -X POST {url}/mcp -d '{"method":"tools/list"}' -H 'Content-Type: application/json'` returns tool list
- [ ] All 5 entity types in `kithweal` DynamoDB table exist (verify in console)
- [ ] `KITHWEAL_DEMO_MODE=true` is set on the Lambda environment
- [ ] DynamoDB billing mode is on-demand (not provisioned)

### Seed data
- [ ] Seed script runs without errors against deployed table
- [ ] `getCovenant` tool returns active plumbing, medication, and meal covenants for the Okafor family
- [ ] Burden records show Adaeze at score 3, Kofi at 0, Emeka at 1
- [ ] No Cardiozol check-in exists for today's evening window

### Scenario A — Kitchen Sink Leak
- [ ] `openMission` returns TRIAGING state
- [ ] `advanceMission` (valve-check) returns ACTIVE state
- [ ] `advanceMission` (valve-closed) returns CLOSED state
- [ ] `getAuditLog` returns 3 events: MISSION_OPENED, STATE_ADVANCED×2, MISSION_CLOSED
- [ ] Voice output plays in Chrome and does not say "the leak is fixed"

### Scenario B — Medication
- [ ] `checkIn` returns `checkedIn: false`
- [ ] `remindMedication` returns REMINDER_SENT event
- [ ] `escalateCare` returns FAMILY_NOTIFIED event with `notifiedRole: 'family-contact'`
- [ ] Voice output plays and uses no diminishing language
- [ ] Care events do not appear in `queryBurden` results

### Scenario C — Dinner
- [ ] `replanMeal` returns Kofi as `suggestedOwner`
- [ ] Pasta is the top-ranked meal path
- [ ] `recordMealDecision` increments Kofi's burden score
- [ ] Voice output distinguishes stated fact (lateBy) from recommendation

### Counterfactual Replay
- [ ] `replayCounterfactual` with `threshold: 2` returns a divergence at the escalation event
- [ ] Voice summary uses retrospective framing ("would not have been notified")
- [ ] `ReplayArtifact` written to DynamoDB with correct `divergencePoints`

### Simulator UI
- [ ] Disclaimer banner visible, non-dismissible
- [ ] Voice input works in Chrome (microphone permission granted)
- [ ] Voice output plays at 0.95× rate
- [ ] "Simulated" badge appears on notification elements
- [ ] Compact card visible by default; expanded view shows audit timeline
- [ ] Replay page renders side-by-side diff with divergence highlighted
- [ ] No MCP tool names, JSON keys, or internal field names visible in UI

### OSS Companion Package
- [ ] `household-covenant-schema` GitHub repo is public
- [ ] Repo creation date is within hackathon window
- [ ] `npm test` passes in companion repo
- [ ] Main repo `package.json` declares `household-covenant-schema` as a dependency
- [ ] Companion repo README references KithWealAI

### Submission requirements
- [ ] Main GitHub repo is public
- [ ] README includes: product description, architecture diagram, live simulator URL, live MCP server URL, `household-covenant-schema` link, track declarations, disclaimer
- [ ] `docs/feedback/kiro-feedback.md` written (genuine, includes friction points)
- [ ] `docs/feedback/bedrock-feedback.md` written (genuine, includes friction points)
- [ ] `docs/feedback/alexa-mcp-feedback.md` written (genuine, includes friction points)
- [ ] Demo video: 5–8 minutes, shows DynamoDB console, shows Lambda URL in network panel, ends with replay
- [ ] Submission form completed before October 23, 2026 at 12:00 PM PDT
