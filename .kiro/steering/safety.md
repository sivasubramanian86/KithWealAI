# KithWealAI — Safety and Integrity Steering

## Core Safety Principle

KithWealAI deals with real household safety scenarios: water leaks, medication misses, elder care escalation. Even in a hackathon demo context, the system must demonstrate that it would behave correctly under real-world conditions. Safety properties are not negotiable trade-offs.

---

## Determinism Before AI

**Rule: AI (Bedrock) never authorizes final mission state transitions or policy decisions.**

The covenant engine is a deterministic finite-state policy evaluator. It reads covenant rules from DynamoDB and evaluates them against structured inputs. Only after the covenant engine produces a policy decision may Bedrock be called to:

- Generate a natural language voice response
- Summarize a mission history for the user
- Clarify an ambiguous user utterance

If Bedrock is unavailable, the system must still:
- Execute mission state transitions correctly
- Apply covenant rules correctly
- Return a structured `data` response

The `voice` field may fall back to a template-generated string if Bedrock is unavailable.

---

## Fact Classification

Every event recorded in a mission audit log must carry a `factType` field:

| factType | Meaning |
|---|---|
| `stated` | The user explicitly said this |
| `observed` | The system received this from a structured input |
| `inferred` | The system derived this from context or prior events |
| `recommended` | The system is proposing this action |

Every voice response that references a fact must make the fact type audible or visually labeled. Example:

> "You mentioned the water is near the cabinet — that's what you told me. Based on your household's plumbing covenant, I'd recommend shutting off the valve under the sink. Want me to open a Safety Mission?"

Here "mentioned" signals `stated`, "based on your covenant" signals `observed`, "I'd recommend" signals `recommended`.

---

## Audit Requirements

Every mission state transition must produce an audit event in `kithweal_events` with:
- `missionId`
- `eventType` (e.g. `MISSION_OPENED`, `STATE_ADVANCED`, `ESCALATION_TRIGGERED`, `MISSION_CLOSED`)
- `actor` (which tool or which family member triggered it)
- `payload` (the inputs that caused the transition)
- `timestamp` (ISO 8601)
- `factType` for each claim in the payload
- `covenantVersion` (which version of the covenant was active at the time)

Audit events are append-only. No update or delete operations are allowed on `kithweal_events`.

---

## Care Dignity Rules

These apply whenever `missionClass === 'care'`:

1. **Never use language that implies cognitive decline or incompetence** unless the covenant explicitly specifies a medical care context.
2. **The elder is the first recipient of their own status information.** Notification to family members only occurs if the elder has not responded within the covenant-defined window, or if the elder has explicitly delegated this right.
3. **Escalation is gradual.** The system must proceed through all earlier escalation steps before jumping to a higher-severity step, unless the covenant defines a fast-escalation condition.
4. **Privacy window.** Care events are never surfaced in burden balancing dashboards or meal planning displays. They are isolated in care mission audit logs.
5. **No false alarms.** If the system cannot determine with high confidence that a medication was missed (e.g. the check-in response was ambiguous), it must ask a clarifying question before triggering escalation.

---

## Mission State Machine Safety

Valid mission state transitions only. Any tool call that attempts an illegal transition must:
1. Return an error in the `data` field with `transitionError: true`
2. Return a voice-appropriate explanation in the `voice` field
3. NOT write any state to DynamoDB
4. NOT call Bedrock

Legal transitions (enforced by `missionStateMachine.ts`):

```
OPEN → TRIAGING → ACTIVE → ESCALATED → CLOSED
OPEN → CLOSED (immediate close if covenant deems no action needed)
TRIAGING → CLOSED (resolved during triage)
ACTIVE → CLOSED
ESCALATED → CLOSED
```

No reverse transitions. No skipping states (except direct OPEN → CLOSED).

---

## Idempotency

Every mission state-changing tool call must include a client-provided `requestId`. The DynamoDB write uses a conditional expression: if an event with this `requestId` already exists, return the existing result without re-executing the logic. This prevents duplicate state transitions if the Lambda is retried.

---

## No Fake Integrations

The following must NEVER be presented as live integrations in the demo unless they are actually live:
- SMS or push notifications (simulate with UI indicator)
- Smart home sensors (simulate with voice input)
- Calendar integrations (use simplified static schedule)
- Real pharmacy or medical APIs

Every simulated integration must be clearly labeled in the UI as "Simulated" and documented in `docs/architecture.md`.

---

## Covenant Versioning Safety

When a covenant is updated:
1. The old version is never deleted — it is marked `status: 'superseded'`
2. The new version gets a new `version` number (integer, monotonic)
3. Any mission that was opened under the old covenant version continues to use that version for its duration
4. Counterfactual replay must be able to access any historical covenant version

---

## Demo Data Safety

- Seed data uses fictional family names only (no real people)
- No real phone numbers, emails, or addresses
- No real medical conditions — use fictional medication names (e.g. "Cardiozol 10mg")
- Seed data is loaded via a dedicated seed Lambda or script, never via hardcoded arrays in tool handlers

---

## What Safe Failure Looks Like

If a tool call fails for any reason (DynamoDB timeout, Bedrock error, schema validation failure):

1. Return HTTP 200 with a structured error in the MCP tool result (never HTTP 500 to the MCP client — the MCP spec requires this)
2. The `voice` field must contain a user-appropriate explanation: "I wasn't able to complete that right now. Your household data is safe and unchanged."
3. The `data` field must contain `{ error: true, reason: "...", retryable: true/false }`
4. No partial writes — use DynamoDB transactions for multi-table writes
