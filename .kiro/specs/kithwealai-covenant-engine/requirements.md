# Requirements Document

## Introduction

KithWealAI is an Alexa+ household covenant engine. It converts spoken household needs into
explicit policy contracts (covenants), structured missions with auditable state machines,
burden-balanced coordination, and counterfactual what-if replay. The experience is delivered
through a voice-first interface backed by a self-hosted MCP server over Streamable HTTP,
deployed on AWS Lambda.

A covenant is not a reminder or a schedule item. It is a household operating agreement that
encodes role, trigger, boundary, sensitivity, quiet hours, escalation path, completion semantics,
and exception handling. Missions are time-bounded action sequences that execute under a locked
covenant version and produce a permanent, append-only audit record.

This document uses EARS (Easy Approach to Requirements Syntax) notation. Every requirement
is uniquely numbered and tagged with its feature area and priority.

---

## Glossary

| Term | Definition |
|------|------------|
| **Covenant** | A structured household operating agreement encoding roles, triggers, boundaries, escalation paths, and completion semantics. Not a reminder or schedule item. |
| **Mission** | A time-bounded, audited action sequence opened under a locked covenant version. Has a defined state machine. |
| **MissionClass** | Top-level category of a mission: `safety`, `care`, or `harmony`. |
| **Covenant Engine** | The deterministic policy evaluator that reads covenant rules and produces `PolicyDecision` outputs. Never calls Bedrock. |
| **factType** | A tag on every factual claim: `stated` (user said it), `observed` (structured input), `inferred` (system derived it), `recommended` (system is proposing it). |
| **epistemicSummary** | A structured field in every tool response `data` object listing stated facts, observed facts, inferred facts, and open questions. |
| **Care Dignity Mode** | A mode applied to all care-class missions enforcing respectful, non-infantilizing language and controlled escalation. |
| **Burden Balancing** | The system's invisible tracking of which household members have carried planning and decision load, used to redistribute fairly. |
| **Meal Peace Mode** | A coordination mode that treats dinner planning as a household fairness problem, not a recipe lookup. |
| **Counterfactual Replay** | Re-executing a mission's historical event log against a hypothetical covenant to show where outcomes would have diverged. |
| **completionSemantics** | A covenant field defining what constitutes a legitimately closed mission: explicit confirmation, timeout, or all checklist steps confirmed. |
| **quietHours** | A covenant field defining a daily window during which household notification escalations are deferred. |
| **dignityConstraints** | A covenant field listing prohibited language patterns and escalation targets, enforced as a hard filter on Bedrock output. |
| **policyBasis** | An audit event field naming the covenant rule ID, version, and input values that authorized a state transition. |
| **transitionReason** | A machine-readable reason code stored on every mission state transition audit event. |
| **Streamable HTTP** | The MCP transport protocol required by spec version 2025-11-25 or later. The deprecated standalone HTTP+SSE transport is not used. |
| **P0** | Priority: MVP blocker — must ship for hackathon submission. |
| **P1** | Priority: Demo required — must ship for the full demo video. |
| **P2** | Priority: Stretch — ship if time permits after P0/P1 complete. |

---

## Requirement Categories

| Tag | Feature Area |
|-----|-------------|
| COV | Covenant Engine |
| MIS | Mission State Machine |
| CAR | Care Dignity Mode |
| MEA | Meal Peace Mode |
| BUR | Burden Balancing |
| RPL | Counterfactual Replay |
| MCP | MCP Server and Transport |
| SIM | Simulator UI |
| INF | Infrastructure and AWS |
| OSS | OSS Companion Package |
| AUD | Audit and Safety |
| TRU | Human Trust and Epistemic Honesty |

---

## Requirements

| Tag | Feature Area |
|-----|-------------|
| COV | Covenant Engine |
| MIS | Mission State Machine |
| CAR | Care Dignity Mode |
| MEA | Meal Peace Mode |
| BUR | Burden Balancing |
| RPL | Counterfactual Replay |
| MCP | MCP Server and Transport |
| SIM | Simulator UI |
| INF | Infrastructure and AWS |
| OSS | OSS Companion Package |
| AUD | Audit and Safety |
| TRU | Human Trust and Epistemic Honesty |

### 1. Covenant Engine (COV)

**COV-001** [P0]
When a household member states a household rule or expectation in natural language, the system shall compile it into a structured covenant record containing: `familyId`, `covenantId`, `version`, `type`, `boundRoles[]`, `trigger`, `boundary`, `sensitivity`, `quietHours`, `escalationPath`, `completionSemantics`, `exceptions[]`, `dignityConstraints`, `rules[]`, `activatedBy`, `createdAt`, and `status`.

**COV-002** [P0]
When a covenant is created, the system shall assign it `status: 'active'` and `version: 1`.

**COV-003** [P0]
When an existing covenant is updated, the system shall mark the previous version `status: 'superseded'` and create a new record with `version` incremented by one. The previous version shall never be deleted.

**COV-004** [P0]
The system shall support three covenant types for MVP: `plumbing`, `medication`, and `meal`.

**COV-005** [P0]
Each covenant shall encode a `boundRoles[]` array naming which household roles (e.g. `primary-carer`, `co-resident`, `overnight-guest`) are bound by the covenant's obligations. A covenant that omits `boundRoles` shall be treated as binding on all household members.

**COV-006** [P0]
Each covenant shall encode a `trigger` field describing the structured condition that activates the covenant — for example a missed check-in window, a reported water event, or a late-arrival message. The trigger shall be machine-readable, not free text.

**COV-007** [P0]
Each covenant shall encode a `boundary` field defining the outer limit of the system's authority under this covenant. The boundary shall specify what the system may do autonomously and what requires explicit household confirmation before proceeding.

**COV-008** [P0]
Each covenant shall encode a `sensitivity` field with values `low`, `medium`, or `high`. A `high`-sensitivity covenant shall require explicit confirmation before opening a mission. A `medium`-sensitivity covenant shall announce the mission opening and allow cancellation within a grace period. A `low`-sensitivity covenant shall open missions silently.

**COV-009** [P0]
Each covenant shall encode a `quietHours` field defining a daily time window (start and end in HH:MM 24h local time) during which escalation steps involving household notification shall be deferred until the quiet window closes, unless the covenant defines a `quietOverride` condition and that condition is met.

**COV-010** [P0]
Each covenant shall encode a `completionSemantics` field that defines what constitutes a completed mission under this covenant — for example `explicit-confirmation-required`, `timeout-with-no-escalation`, or `all-checklist-steps-confirmed`. A mission shall not be auto-closed unless its completionSemantics explicitly permits it.

**COV-011** [P1]
Each covenant shall support an `exceptions[]` array. Each exception record shall encode: `exceptionId`, `condition`, `overrides` (a partial covenant rule set), and `activatedBy`. When an exception's condition is met, the covenant engine shall apply the override rules for that event only and record `EXCEPTION_APPLIED` in the audit log.

**COV-012** [P1]
Each covenant shall encode a `dignityConstraints` object that specifies prohibited language patterns and prohibited escalation targets for this covenant. The Bedrock gateway shall receive the covenant's dignity constraints as a system prompt injection before generating any voice output for a mission under this covenant.

**COV-013** [P0]
When a covenant rule references an escalation threshold (e.g. "notify family after one missed dose"), the system shall store that threshold as a structured `escalationRule` within the covenant's `rules[]` array, not as free text.

**COV-014** [P0]
When a mission is opened, the system shall resolve and lock the current active covenant version for that mission. Mission execution shall use the locked version for its full lifetime, regardless of later covenant updates.

**COV-015** [P1]
When queried, the system shall be able to return all historical covenant versions for a given `familyId` and `covenantType`, in descending version order.

**COV-016** [P0]
When a covenant is compiled from a natural language statement, the system shall return a `CovenantDraft` object to the user for confirmation before writing it to DynamoDB. A covenant shall not become active without explicit household confirmation of the compiled draft.

**COV-017** [P1]
The system shall detect when a proposed covenant update conflicts with an existing active covenant of the same type and surface the conflict to the user before writing the new version. The conflict description shall name the specific rule fields that disagree.

---

### 2. Mission State Machine (MIS)

**MIS-001** [P0]
When a triggering event occurs (user voice report, check-in miss, or late-arrival notice), the system shall open a mission in state `OPEN` with a unique `missionId`, a `missionClass` of `safety`, `care`, or `harmony`, and a reference to the active covenant version.

**MIS-002** [P0]
The system shall enforce the following and only the following legal state transitions:
- `OPEN` → `TRIAGING`
- `TRIAGING` → `ACTIVE`
- `ACTIVE` → `ESCALATED`
- `ESCALATED` → `CLOSED`
- `OPEN` → `CLOSED` (immediate resolution permitted by covenant completionSemantics)
- `TRIAGING` → `CLOSED` (resolved during triage)
- `ACTIVE` → `CLOSED`

**MIS-003** [P0]
When a tool call attempts an illegal mission state transition, the system shall: return `transitionError: true` in the `data` field, return a voice-appropriate error explanation in the `voice` field, write nothing to DynamoDB, and not invoke Bedrock.

**MIS-004** [P0]
When a mission state transition occurs, the system shall write an append-only audit event to `kithweal_events` with: `missionId`, `eventType`, `actor`, `payload`, `timestamp` (ISO 8601), `factType` for each claim, `covenantVersion`, and `transitionReason` (a machine-readable reason code, not free prose).

**MIS-005** [P0]
The system shall never allow update or delete operations on records in `kithweal_events`.

**MIS-006** [P0]
When the same `requestId` is submitted for a state-changing tool call, the system shall return the result of the first execution without re-executing the logic (idempotency).

**MIS-007** [P0]
Each event payload shall tag every factual claim with one of four `factType` values: `stated` (user said this), `observed` (system received this from structured input), `inferred` (system derived this from context), `recommended` (system is proposing this action).

**MIS-008** [P0]
Every mission state transition that results from a covenant policy evaluation shall include a `policyBasis` field in the audit event payload naming: the covenant rule ID that authorized the transition, the covenant version, and the evaluated input values that satisfied the rule's conditions.

**MIS-009** [P0]
The final transition of a mission to `CLOSED` shall only occur when one of the following is true: (a) the active covenant's `completionSemantics` is `timeout-with-no-escalation` and the timeout has elapsed; (b) the user has explicitly confirmed completion via a tool call; or (c) all checklist steps defined in the covenant are recorded as confirmed. The system shall never infer mission completion from model-generated prose alone.

---

### 3. Safety Mission — Kitchen Sink Leak (MIS + COV)

**MIS-010** [P0]
When a household member reports water near a fixture via voice, the system shall open a `safety` mission of subtype `water-leak` and transition it to `TRIAGING`.

**MIS-011** [P0]
While in `TRIAGING`, the system shall evaluate the active plumbing covenant and present the first triage step defined in the covenant's checklist. If no checklist exists in the covenant, the system shall return an error in `data` and not proceed.

**MIS-012** [P0]
When the user confirms a triage checklist step, the system shall advance the mission only if the covenant engine's evaluation of the current state permits it. The covenant evaluation result shall be stored in the audit event's `policyBasis` field.

**MIS-013** [P1]
When the user confirms that all active checklist steps are complete, the system shall close the mission with state `CLOSED` and write a `MISSION_CLOSED` audit event with `transitionReason: 'checklist-completed'`.

**MIS-014** [P1]
When the severity indicator in the covenant is exceeded during triage, the system shall transition the mission to `ESCALATED`, write `ESCALATION_TRIGGERED` with a machine-readable `escalationReason` code, and invoke the covenant-defined escalation path in order.

**MIS-015** [P1]
When closing a safety mission, the system shall never state that a repair is complete unless the user has explicitly confirmed it. The voice response shall use language such as "you've told me you've closed the valve" rather than "the leak has been fixed."

---

### 4. Epistemic Honesty and Human Trust (TRU)

**TRU-001** [P0]
Every tool response `data` object shall include an `epistemicSummary` field containing: `statedFacts[]` (what the user said), `observedFacts[]` (what structured inputs showed), `inferredFacts[]` (what the system derived), and `openQuestions[]` (what the system does not know and would need to proceed further).

**TRU-002** [P0]
The system shall never describe a plan as a completed action. If the system has proposed a meal plan but the user has not confirmed it, the mission state shall remain open and the `data` response shall set `planConfirmed: false`.

**TRU-003** [P0]
The system shall never imply professional diagnosis, emergency dispatch, contractor arrival, medication administration, or physical repair unless the user has explicitly confirmed each of those events via a tool call. The audit trail shall contain the confirmation event before any such claim appears in a voice response.

**TRU-004** [P0]
When the system's inference confidence is low (e.g. ambiguous check-in, unclear severity report), the voice response shall surface the uncertainty explicitly: "I'm not certain whether…" or "You didn't mention…, so I'm assuming…" The `inferredFacts[]` array shall include a `confidence` field with values `high`, `medium`, or `low` for each inferred fact.

**TRU-005** [P0]
When the system makes a recommendation, the voice response shall distinguish the recommendation from a statement of fact using clear phrasing such as "I'd suggest…", "one option would be…", or "based on your household's rules, you might consider…". The `data.recommendation` object shall include an `explanation` field naming which covenant rule, burden score, or scheduling factor drove the recommendation.

**TRU-006** [P1]
When a tool response contains both inferred facts and a recommendation, the voice response shall state the inferred basis before the recommendation — not after — so the user can interrupt if the inference is wrong.

**TRU-007** [P0]
The system shall never claim to have sent a notification, escalated a situation, or contacted a person unless a corresponding audit event with `eventType: 'NOTIFICATION_SENT'`, `'ESCALATION_TRIGGERED'`, or `'CONTACT_INITIATED'` has been successfully written to `kithweal_events`.

---

### 5. Care Dignity Mode — Elder Medication (CAR)

**CAR-001** [P0]
When a care-class mission is active, the system shall apply Care Dignity Mode to all voice and data responses.

**CAR-002** [P0]
When generating voice output for a care mission, the system shall never use language that implies cognitive decline, incompetence, forgetfulness as a character trait, or diminished autonomy.

**CAR-003** [P0]
When generating voice output for a care mission, the system shall apply the covenant's `dignityConstraints` as a hard filter. If Bedrock generates output that matches a prohibited language pattern from `dignityConstraints`, the gateway shall discard the Bedrock output and substitute a pre-approved dignity-safe template string rather than emit the prohibited language.

**CAR-004** [P0]
When a medication check-in window has passed without confirmation, the system shall first issue a gentle reminder directed at the care recipient before notifying any family member. The reminder shall not name the missed dose count in the first reminder message.

**CAR-005** [P0]
When a family member is to be notified of a care event, the notification shall only occur after: the care recipient has not responded within the covenant-defined window, OR the care recipient has explicitly delegated notification rights in the covenant. The delegation record shall be stored in the covenant and referenced in the audit event.

**CAR-006** [P0]
The system shall execute escalation steps in the order defined in the active care covenant. No step shall be skipped unless the covenant explicitly defines a `fastEscalation` condition and that condition is met, and the condition evaluation result is stored in the audit event's `policyBasis` field.

**CAR-007** [P0]
When a check-in response is ambiguous (neither confirmed nor denied), the system shall ask exactly one clarifying question before recording a missed-dose event. It shall not ask more than one clarifying question per check-in window. If the second response is also ambiguous, the system shall record `factType: 'inferred'` with `confidence: 'low'` and proceed to the next escalation step only if the covenant's `ambiguityPolicy` is `escalate-on-unresolved`.

**CAR-008** [P0]
Care mission events shall never appear in burden balancing dashboards, meal planning responses, or household-wide audit displays. Care event data shall be isolated to care mission audit logs and accessible only by roles defined in the covenant's `boundRoles[]`.

**CAR-009** [P1]
When the medication escalation chain completes step 1 (family notification), the system shall record `FAMILY_NOTIFIED` in the audit log with: the notified member's role (not their name), the step index from the escalation path, and the covenant version that authorized the notification.

**CAR-010** [P1]
The care mission voice response shall not use time-pressuring language such as "immediately", "urgently", or "right away" unless the covenant's `escalationPath` explicitly classifies the current step as `severity: 'urgent'`.

---

### 6. Meal Peace Mode — Dinner Re-planning (MEA)

**MEA-001** [P0]
When a household member reports a late arrival time, the system shall open a `harmony` mission of subtype `dinner-delay` and invoke Meal Peace Mode. Meal Peace Mode shall treat this as a household coordination problem, not a recipe lookup.

**MEA-002** [P0]
When computing a meal re-plan, the system shall evaluate all of the following inputs and tag each with its `factType`: reported arrival time (`stated`), reported delay duration (`stated`), pantry state from the meal covenant (`observed`), dietary constraints and preferences from the meal covenant (`observed`), current household member availability (`observed` or `inferred`), and burden scores for available decision-capable members (`inferred`).

**MEA-003** [P0]
The meal re-plan proposal shall offer a small number of realistic meal paths (no more than three) rather than a long list. Each path shall include: meal name, estimated prep time, alignment with the delayed arrival window, and a `satisfactionRisk` field with values `low`, `medium`, or `high` reflecting the system's inference about whether the option suits current household mood and energy.

**MEA-004** [P0]
Each proposed meal path shall include a brief trade-off explanation accessible in the `data` field: which option minimizes prep effort, which option best aligns with the arrival window, and which option was excluded due to a dietary constraint or recent repetition.

**MEA-005** [P0]
When the burden balancer flags that the same person has handled the last three dinner decisions, the system shall suggest an alternative household member as the decision owner before proposing meal options. The suggestion shall identify which burden was being reduced, not just who was chosen.

**MEA-006** [P0]
The meal re-plan voice response shall distinguish — in natural spoken language — what the late member stated, what the system inferred about timing and hunger, and what the system is recommending, all within two sentences or fewer.

**MEA-007** [P1]
The system shall support a `peacePriority` flag in the meal covenant. When `peacePriority` is `true`, the system shall rank meal paths by conflict-avoidance score first (effort fairness, avoidance of dietary friction, preparation simplicity), not by nutritional variety or culinary complexity.

**MEA-008** [P1]
When the user accepts a meal plan, the system shall call `recordMealDecision` and attribute the burden credit to the member who took the decision role, not the member who triggered the re-plan.

**MEA-009** [P1]
Meal Peace Mode shall not suggest the same meal option that was accepted most recently within the active meal covenant's history window, unless no other options are available. If forced to repeat, the voice response shall acknowledge the repetition: "We had this recently, but given the time and what's available, it's the best fit tonight."

**MEA-010** [P1]
When a delayed arrival makes any currently proposed meal path incompatible with a household member's dietary needs (e.g. an option contains an allergen and the late member is the one who normally accommodates it), the system shall flag the incompatibility in `data.constraints` and exclude that path from the proposal.

---

### 7. Burden Balancing (BUR)

**BUR-001** [P0]
The system shall maintain a burden record per family member with: assignment count, task types handled, and last-assigned timestamp, over a rolling 7-day window.

**BUR-002** [P0]
Before assigning a planning or decision task to a member, the system shall query the burden balancer. If the top candidate's burden score is ≥ 2× the median score of available members, the system shall suggest the next available member instead.

**BUR-003** [P0]
Burden balancing shall operate invisibly — the system shall not narrate burden scores to users unless they explicitly ask.

**BUR-004** [P0]
When a user asks why a particular member was suggested, the system shall produce a voice-appropriate explanation of the burden reasoning — framed as recent task history, not raw numbers — without exposing integer scores.

**BUR-005** [P0]
Care missions shall not contribute to burden scores. The Care Dignity Mode privacy boundary applies.

**BUR-006** [P0]
When the system selects a lower-burden path (e.g. suggesting a different dinner decision owner), the `data` response for that tool call shall include a `burdenReduction` field naming the burden type that was redistributed (e.g. `'dinner-planning'`) and the role that was relieved, without naming the relieved individual's score.

**BUR-007** [P1]
The burden model shall track a bounded recent-history window of no more than 30 days. Records older than the window shall be expired automatically via DynamoDB TTL and shall not influence current burden scores.

**BUR-008** [P1]
When the system must escalate a care or safety situation and multiple household members are valid escalation targets under the covenant, it shall prefer the member with the lower escalation burden (i.e. who has been least recently notified of escalations) rather than always defaulting to the first-listed contact.

---

### 8. Counterfactual Replay (RPL)

**RPL-001** [P0]
The system shall record every mission event to `kithweal_replay_artifacts` in a format that supports deterministic replay. The replay artifact shall capture: the full event sequence, the covenant version active at each step, and the structured policy inputs that drove each decision.

**RPL-002** [P0]
When given a `replayId` and a hypothetical covenant rule override, the system shall replay the stored event sequence against the hypothetical rules using the same covenant engine logic — not model-generated inference — and return all divergence points, not just the first.

**RPL-003** [P0]
Replay shall never mutate live mission state. It executes against a read-only snapshot of the event log. The replay result is stored as a new `ReplayArtifact` with `replayType: 'counterfactual'`.

**RPL-004** [P0]
Each divergence point in the replay result shall include: the event index, the `eventType`, the original policy decision, the hypothetical policy decision, and a `divergenceExplanation` string written in plain language that can be read aloud.

**RPL-005** [P1]
The system shall support three types of hypothetical override for MVP: (a) changing an escalation threshold (e.g. "what if 2 missed doses were required before notification?"), (b) changing the timing window (e.g. "what if quiet hours ended at 8 PM instead of 9 PM?"), and (c) changing the escalation target role (e.g. "what if the second contact was notified first?").

**RPL-006** [P1]
The replay voice response shall be framed as a hypothetical retrospective, not a prediction: "If your covenant had required two missed doses, the family would not have been notified last night." The phrasing shall make clear this is a past-event replay, not a forward forecast.

**RPL-007** [P1]
When the replay result is rendered in the simulator, the system shall display a side-by-side comparison of the original and hypothetical event timelines with divergence points highlighted. Steps that are identical in both timelines shall be visually de-emphasized.

---

### 9. MCP Server and Transport (MCP)

**MCP-001** [P0]
The MCP server shall implement MCP spec version 2025-11-25 or later using Streamable HTTP transport. The deprecated standalone HTTP+SSE transport shall not be used.

**MCP-002** [P0]
The MCP server shall be reachable via a public remote URL (AWS Lambda Function URL).

**MCP-003** [P0]
Every MCP tool response shall include both a `voice` field (1–2 sentences of natural spoken language, suitable for reading aloud without editing) and a `data` field (structured JSON).

**MCP-004** [P0]
Every MCP tool shall declare an `annotations` block specifying `readOnlyHint`, `destructiveHint`, and `idempotentHint`.

**MCP-005** [P0]
When any tool call fails (schema validation, DynamoDB error, Bedrock error), the server shall return HTTP 200 with `{ error: true, reason: string, retryable: boolean }` in the `data` field and a user-safe message in the `voice` field. HTTP 500 shall never be returned to the MCP client.

**MCP-006** [P0]
Bedrock shall only be invoked after the covenant engine has made all policy decisions. Bedrock shall not authorize state transitions, create or modify covenants, trigger escalation, or produce `epistemicSummary` content — those fields are assembled by the tool handler from structured engine outputs.

**MCP-007** [P1]
Each Bedrock invocation shall be logged to DynamoDB with: input prompt hash, model ID, output character count, duration in milliseconds, and whether the output was accepted or fell back to template.

**MCP-008** [P0]
If Bedrock is unavailable or returns an output that fails dignity constraint filtering, the `voice` field shall fall back to a deterministic template string assembled from the tool's structured `data` output. The `data` field shall never be affected by Bedrock availability.

---

### 10. Simulator UI (SIM)

**SIM-001** [P0]
The simulator shall capture voice input using the browser's Web Speech API and submit it as text to the MCP server. If the browser does not support the Web Speech API, the simulator shall display a text input fallback and label it "Text mode — voice not available in this browser."

**SIM-002** [P0]
The simulator shall speak the `voice` field of each tool response using the Web Speech Synthesis API at a natural speaking rate. The speaking rate shall default to 0.95× to improve intelligibility of multi-part sentences.

**SIM-003** [P0]
The simulator shall render the `data` field of each tool response as a structured visual card. The card shall support two display modes: a compact summary view (visible by default) and an expanded mission timeline view (triggered by user interaction).

**SIM-004** [P0]
The simulator shall display the following disclaimer at all times in a visible, non-dismissible banner:
"KithWealAI Household Simulator — Built for the Amazon Developer Hackathon. Not an official Amazon or Alexa product."

**SIM-005** [P0]
The simulator shall visually label any integration that is simulated (not live) with a "Simulated" badge on the relevant UI element.

**SIM-006** [P0]
The simulator shall never expose MCP protocol terminology, tool names, JSON keys, or internal field names in any user-facing text or voice output. All user-facing labels shall use household-natural language (e.g. "Safety Mission opened" not "openMission returned TRIAGING").

**SIM-007** [P1]
The simulator shall display a live mission state timeline in the expanded view, showing all audit events for the current mission with human-readable labels, timestamps, and `factType` indicators as they are recorded.

**SIM-008** [P1]
The simulator shall include a Replay page that accepts a plain-language hypothetical override selection (not raw JSON), constructs the `hypotheticalRules` payload, triggers `replayCounterfactual`, and renders the divergence comparison.

**SIM-009** [P1]
The simulator shall be deployable as a fully static site (no backend) to GitHub Pages or Amplify Hosting, with the MCP server URL configurable via environment variable at build time.

---

### 11. Infrastructure and AWS (INF)

**INF-001** [P0]
The MCP server shall be deployed as an AWS Lambda function with a Function URL as the public entry point.

**INF-002** [P0]
Lambda configuration: memory 512 MB, timeout 30s, runtime Node.js 20.x.

**INF-003** [P0]
All DynamoDB tables shall be created via AWS CDK or SAM. No tables shall be created manually via the AWS console.

**INF-004** [P0]
DynamoDB billing mode shall be on-demand (PAY_PER_REQUEST) to avoid throttling during the demo.

**INF-005** [P0]
The Lambda function shall use an IAM execution role with least-privilege permissions. No AWS credentials shall be hardcoded anywhere in the repository.

**INF-006** [P1]
A `KITHWEAL_DEMO_MODE` environment variable shall, when set to `true`, disable any seed-data reset operations so the demo state persists through the judging window.

**INF-007** [P1]
Infrastructure shall be reproducible from a single `cdk deploy` or `sam deploy` command with no manual console steps required before or after.

---

### 12. OSS Companion Package (OSS)

**OSS-001** [P0]
A standalone TypeScript package named `household-covenant-schema` shall be published in a separate public GitHub repository, created within the hackathon window. The repository creation date shall serve as evidence of OSS eligibility.

**OSS-002** [P0]
The package shall have zero AWS dependencies. It shall be pure TypeScript with Zod as its only runtime dependency.

**OSS-003** [P0]
The package shall export: Zod schemas for `Covenant`, `Mission`, `MissionEvent`, and `ReplayArtifact`; and validator functions for covenant contract validity (including `boundRoles`, `trigger`, `boundary`, `completionSemantics` field consistency), mission event sequence legality, stale-version detection, and replay consistency verification.

**OSS-004** [P0]
The main KithWealAI monorepo `shared-contracts` package shall declare `household-covenant-schema` as a dependency, creating an auditable link between the two repositories.

**OSS-005** [P1]
The package shall be MIT licensed and include a README that references KithWealAI as the originating project and documents each exported validator's expected input and output shape.

---

### 13. Audit and Safety (AUD)

**AUD-001** [P0]
All writes to `kithweal_events` shall be append-only. The application layer shall never issue `UpdateItem` or `DeleteItem` on this table. The IAM execution role shall not grant `dynamodb:UpdateItem` or `dynamodb:DeleteItem` permissions on the `kithweal_events` table.

**AUD-002** [P0]
Multi-table writes (e.g. mission state update + event write) shall use DynamoDB transactions (`TransactWriteItems`) to prevent partial state.

**AUD-003** [P0]
Demo seed data shall use only fictional household members (the Okafor family), fictional medication names, and no real personal identifiers, phone numbers, addresses, or medical conditions.

**AUD-004** [P0]
Seed data shall be loaded by a dedicated seed script or seed Lambda. Tool handler files shall contain no hardcoded data arrays.

**AUD-005** [P0]
Every voice response that references a factual claim shall signal the claim's `factType` through deliberate word choice: "you mentioned…" for `stated`, "based on your covenant…" for `observed`, "it looks like…" or "I'm inferring…" for `inferred`, and "I'd suggest…" or "the next step would be…" for `recommended`.

**AUD-006** [P0]
Every escalation event written to `kithweal_events` shall include a `machineReadableReason` field containing a structured reason code (e.g. `THRESHOLD_EXCEEDED:missedDoseCount:1:threshold:1`) so that the audit log is parseable without natural language interpretation.

**AUD-007** [P1]
The system shall expose a read-only `getAuditLog` tool for the simulator and for E2E tests that returns the full event sequence for a given `missionId`, ordered by timestamp ascending. This tool shall have `readOnlyHint: true` and `destructiveHint: false`.
