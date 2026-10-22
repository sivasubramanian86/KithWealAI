# Implementation Plan:Kiro Spec Format

## Overview

Hackathon implementation plan for kithwealai-covenant-engine. P0 tasks are submission-critical; P1 and P2 are optional in that order. Every task maps to requirements and defines dependencies, acceptance, and testing.

## Tasks

## Priority rules

- **P0 — Critical for submission:** finish every P0 task. Submission slice depends on these only.
- **P1 — High-value if time permits:** start after P0 is demoable; cut freely to protect submission.
- **P2 — Nice-to-have only:** no work until P0 is complete and P1 has a clear finish path.

Requirement IDs refer to `requirements.md`; steering references refer to `.kiro/steering/` and shape implementation, not extra scope. Complete tasks in dependency order within each priority. P1/P2 never block P0 submission.

## P0 — Critical for submission

### P0.1 — Scaffold workspace and independent OSS package
**Requirements:** INF-001, INF-002, OSS-001, OSS-002, OSS-003, OSS-004. **Steering:** `structure.md`, `hackathon-rules.md`.
**Dependencies:** None.
**Work:** Create npm workspace with `packages/shared-contracts`, `packages/mcp-server`, `packages/simulator-ui`, `infra`, `docs`; create standalone MIT `household-covenant-schema` companion scaffold with README and package metadata. Keep simulator runnable independently through its own dev/build scripts and configurable MCP URL.
**Acceptance:** Root install/build scripts work; each package has minimal manifest and entrypoint; simulator starts without Lambda/AWS credentials; companion package has separate-repo-ready scaffold, MIT license, KithWealAI origin link, and shared-contracts dependency declaration; no production handler uses mock arrays.
**Testing:** Run clean workspace install and package typecheck/build; run simulator build with MCP URL unset and confirm app still loads in disconnected state.

### P0.2 — Wire Kiro steering and guardrails into workspace
**Requirements:** COV-007, MIS-005, MCP-001, SIM-006, AUD-001, INF-005. **Steering:** all `.kiro/steering/*.md`, `.kiro/hooks/*.json`.
**Dependencies:** P0.1.
**Work:** Make package layout, transport, safety, demo, and testing conventions follow steering; keep hooks present and usable from repo; document the authoritative commands in root README skeleton.
**Acceptance:** Workspace paths match `structure.md`; hook JSON parses and each referenced path/command resolves; package boundaries preserve pure engine / I/O gateway split; no conflict with Streamable HTTP or simulator disclaimer requirements.
**Testing:** Parse all hook JSON and run each available guard once against its intended fixture or command; report unavailable Kiro-only execution as a manual check.

### P0.3 — Define shared contract schemas
**Requirements:** COV-001–010, COV-013–014, MIS-001–009, TRU-001, AUD-001–006, BUR-001, RPL-001, MCP-002–006.
**Dependencies:** P0.1.
**Work:** Add/export schemas for covenant/draft, mission, append-only event, tool response with `voice`, `data.epistemicSummary` and `_ui`, idempotency/version inputs, evidence attribution, burden, and replay records. Reuse them in main app and companion package.
**Acceptance:** Valid and invalid fixtures cover required fields, enums, factType values, locked covenant version, transition reason/policy basis, evidence references, and response envelope; consumers import one shared public entrypoint.
**Testing:** Unit tests validate valid fixtures and reject missing/invalid required values; companion validators pass equivalent contract fixtures.

### P0.4 — Compile and confirm covenant contracts
**Requirements:** COV-001–010, COV-013–014, COV-016, MIS-014, TRU-001.
**Dependencies:** P0.3.
**Work:** Implement compiler pipeline: natural-language input to typed draft, structural validation and deterministic rules, explicit confirmation before persistence, version increment/supersede on update. Keep policy decisions deterministic and independent of Bedrock.
**Acceptance:** Plumbing, medication, and meal drafts contain required machine-readable fields; missing boundary/trigger/completion data becomes an open question; unconfirmed drafts never persist; confirmed versions are immutable and mission-ready.
**Testing:** Unit tests cover each covenant type, missing fields, confirmation gate, and versioning; compiler tests do not require AWS or Bedrock.

### P0.5 — Implement mission lifecycle and deterministic policy engine
**Requirements:** MIS-001–012, COV-008–010, COV-014, CAR-001–008, MEA-001–006, TRU-001–007, AUD-002–006.
**Dependencies:** P0.3, P0.4.
**Work:** Implement legal mission transitions, covenant evaluation, locked-version execution, completion gates, care dignity rules, and append-only audit event construction with factType and policyBasis. Reject illegal transitions before writes or model calls.
**Acceptance:** Only specified transitions succeed; care output obeys dignity constraints; closure requires allowed completion evidence; every transition has machine-readable reason and covenant basis; claims never exceed audit evidence.
**Testing:** Unit tests cover legal/illegal transitions, policy allow/deny, closure gating, care language filtering, fact attribution, and no-write behavior for rejected transitions.

### P0.6 — Add idempotency and optimistic version checks
**Requirements:** MIS-006, COV-003, COV-014, AUD-001, AUD-004.
**Dependencies:** P0.3, P0.5.
**Work:** Require requestId on state-changing operations and expected entity/covenant version on writes; make duplicate requests return original result and stale writes fail without duplicate audit events.
**Acceptance:** Same requestId has one effect; stale version receives structured conflict; covenant history remains intact; event records cannot be updated or deleted.
**Testing:** Repository/engine tests replay identical request and stale-version writes, asserting one state change and one event.

### P0.7 — Persist records in DynamoDB
**Requirements:** INF-001–005, COV-003, MIS-004–006, AUD-001–006, BUR-001, RPL-001.
**Dependencies:** P0.3, P0.5, P0.6.
**Work:** Implement DynamoDB repository for covenants, missions, events, idempotency, evidence, and replay artifacts using conditional writes; enforce append-only events and least-privilege IAM.
**Acceptance:** Required entity access patterns use persisted data; mission/covenant updates check versions; events use put-only access; no hardcoded credentials; outage flag is injectable at repository/gateway boundary.
**Testing:** Repository tests against DynamoDB Local or AWS SDK mocks verify conditional conflict, duplicate request, append-only access, and item serialization; synth check verifies IAM excludes event update/delete.

### P0.8 — Serve MCP over Streamable HTTP with six working tools
**Requirements:** MCP-001–006, MCP-008, INF-001, INF-005, TRU-001, AUD-001.
**Dependencies:** P0.3–P0.7.
**Work:** Expose MCP spec 2025-11-25+ through Streamable HTTP and Lambda Function URL. Implement and register at least six end-to-end tools: `compileCovenant`, `confirmCovenant`, `openMission`, `advanceMission`, `checkIn`, `remindMedication`, `replanMeal`, `recordMealDecision`, `getAuditLog` (ship minimum six; listed set supports required scenarios). Every result returns `voice` and structured `data`.
**Acceptance:** Remote-compatible handler answers initialize, tools/list and tools/call on Streamable HTTP; no standalone HTTP+SSE; six or more named tools complete real repository-backed flow; error, Bedrock outage, and dignity-filter failures return deterministic voice fallback; `getAuditLog` is read-only.
**Testing:** Protocol tests exercise initialization and each shipped tool; smoke test uses Streamable HTTP client and asserts response envelope and persisted side effects.

### P0.9 — Render MCP Apps compact card and fullscreen mission view
**Requirements:** MCP-006, SIM-002–006, MIS-004, TRU-001.
**Dependencies:** P0.3, P0.8.
**Work:** Add compact card for current mission/result and fullscreen mission view with state, next permitted action, evidence drawer entry, and audit timeline. Use `_ui` response hints and household wording.
**Acceptance:** Compact card renders core status/actions; fullscreen view renders mission details and timeline; keyboard accessible; no MCP tool names, protocol terms, or raw JSON shown; voice/text response remains available.
**Testing:** Component tests cover both presentation sizes, empty/loading/error states, keyboard interaction, and prohibition on internal labels.

### P0.10 — Build independent simulator shell and outage toggle
**Requirements:** SIM-001–006, MCP-001, MCP-008, INF-001, AUD-007. **Steering:** `demo.md`, `safety.md`.
**Dependencies:** P0.1, P0.8, P0.9.
**Work:** Build hackathon-labeled simulator shell with voice capture and text fallback, configurable server URL, response/mission panel, clearly labeled simulated external actions, and operator toggle that makes Bedrock unavailable for fallback demonstration.
**Acceptance:** Shell runs independently of deployed server; unsupported speech browser gets labeled text mode; outage toggle visibly drives deterministic fallback without corrupting structured data; disclaimer states it is not an official Amazon/Alexa product.
**Testing:** UI tests cover text fallback, disconnected server, outage mode, and disclosure labels; manual browser smoke confirms one spoken or typed request.

### P0.11 — Complete kitchen leak scenario
**Requirements:** MIS-010–012, COV-004, COV-014, AUD-001–006, SIM-001–006, TRU-001, TRU-007.
**Dependencies:** P0.4–P0.10.
**Work:** Seed fictional plumbing covenant/checklist and wire report → `TRIAGING` → checklist confirmation → `ACTIVE`/`CLOSED` through simulator and MCP tools.
**Acceptance:** Demo phrase opens safety `water-leak` mission under locked covenant; checklist guides action; closure only follows confirmation; audit/evidence view shows each transition and policy basis; no claimed dispatch/repair.
**Testing:** Scenario test verifies full state sequence, audit order, policy basis, and confirmation gate.

### P0.12 — Complete medication care scenario
**Requirements:** CAR-001–008, MIS-001–009, COV-004, TRU-001–007, AUD-001–006, SIM-001–006.
**Dependencies:** P0.4–P0.10.
**Work:** Seed fictional medication covenant and wire check-in miss → gentle private reminder → simulated wait/confirmation → configured escalation path, with role-only attribution.
**Acceptance:** First reminder is dignity-safe and does not name missed-dose count; family escalation only follows covenant threshold and records `FAMILY_NOTIFIED`; every proposed/simulated action is labeled honestly; care details stay out of household-wide views.
**Testing:** Scenario test asserts event sequence, role-only notification data, no early escalation, and fallback language safety.

### P0.13 — Complete meal re-planning scenario
**Requirements:** MEA-001–006, BUR-001–006, COV-004, MIS-001–009, TRU-001–007, AUD-001–006, SIM-001–006.
**Dependencies:** P0.4–P0.10.
**Work:** Seed meal covenant and late-arrival inputs; produce up to three feasible paths, classify stated/observed/inferred/recommended facts, and record user-confirmed plan with correct decision-owner burden credit.
**Acceptance:** Late arrival opens harmony mission; response separates statement, inference, recommendation in at most two spoken sentences; plan remains unconfirmed until user accepts; audit records accepted decision and burden attribution.
**Testing:** Scenario test checks options constraints, epistemic tags, no premature closure, and burden credit.

### P0.14 — Add evidence attribution drawer and audit visibility
**Requirements:** TRU-001–007, MIS-004, MIS-007–009, AUD-001–006, SIM-004–006, MCP-006.
**Dependencies:** P0.3, P0.7–P0.9.
**Work:** Show each mission claim/action with its source category (stated, observed, inferred, recommended), supporting event or covenant rule, timestamp, and unresolved questions.
**Acceptance:** Drawer opens from compact/fullscreen mission views; attribution points to stored evidence/audit event; missing evidence is shown as unknown; no unsupported notification or completion claim appears.
**Testing:** UI and contract tests cover each fact type, missing evidence, and event-to-claim linkage.

### P0.15 — Add unit tests for contracts, policy, and mission transitions
**Requirements:** MIS-002–009, COV-001–010, TRU-001–007, AUD-001–006.
**Dependencies:** P0.3–P0.7.
**Work:** Establish focused unit suite for schema validation, covenant policy decisions, and legal/illegal mission transitions.
**Acceptance:** Tests run via one documented root command and cover required/invalid contract fields, policy allow/deny paths, locked versions, idempotency/stale writes, and all legal transition edges.
**Testing:** Run suite in clean workspace; failures are submission blockers. This task supplements, not replaces, task-specific checks above.

### P0.16 — Prove one end-to-end simulator flow
**Requirements:** MIS-001–009, MCP-001–006, SIM-001–006, INF-001–005, TRU-001–007, AUD-001–006.
**Dependencies:** P0.8–P0.10 and at least one complete scenario task (P0.11, P0.12, or P0.13).
**Work:** Automate one browser-to-Streamable-HTTP-to-DynamoDB scenario; use leak path as default. Capture visible mission state and audit result.
**Acceptance:** Clean start reaches deployed/simulator entry, submits trigger, displays voice + card, advances mission, and reads persisted audit log; failure is diagnosable from test output.
**Testing:** Run one end-to-end test against local integration stack or deployed test endpoint; record exact command and result.

### P0.17 — Create submission document skeletons
**Requirements:** INF-002, OSS-001–004, MCP-001, SIM-001–006. **Steering:** `hackathon-rules.md`, `demo.md`.
**Dependencies:** P0.1.
**Work:** Add README skeleton, `docs/feedback/kiro-feedback.md`, `docs/feedback/bedrock-feedback.md`, `docs/feedback/alexa-mcp-feedback.md`, and friction log skeleton (for example `docs/feedback/friction-log.md`). Include section prompts, not invented feedback.
**Acceptance:** README has product summary, architecture, setup, tool list, live endpoint/deployment placeholders, demo instructions, simulator disclosure, and companion OSS link placeholder; each feedback/friction file prompts for concrete experience, observed friction, impact, and example.
**Testing:** Link/path check confirms every referenced artifact exists; markdown lint/build check if configured.

## P1 — High-value if time permits

### P1.1 — Add burden balancing dashboard element
**Requirements:** BUR-001–008, SIM-007.
**Dependencies:** P0.7, P0.9, P0.13.
**Work:** Show rolling burden trends and a privacy-safe reassignment suggestion; never expose care mission data or individual burden scores to household.
**Acceptance:** Dashboard identifies repeated dinner decision load and shows redistributed burden category/relieved role only.
**Testing:** Unit test rolling-window/selection rules; UI test privacy and empty state.

### P1.2 — Add counterfactual replay UI
**Requirements:** RPL-001–007, SIM-008, AUD-001–006.
**Dependencies:** P0.7, P0.9, P0.14.
**Work:** Replay a stored mission event log against an alternate covenant and show divergence points as hypothetical.
**Acceptance:** Replay is read-only/deterministic, uses recorded inputs, labels hypothetical outcomes, and preserves original history.
**Testing:** Replay consistency unit test plus UI test for divergence and empty state.

### P1.3 — Add peace-first meal mode
**Requirements:** MEA-007–010, BUR-001–006.
**Dependencies:** P0.13.
**Work:** Rank meal paths by conflict avoidance when `peacePriority` is enabled, respecting constraints and recent accepted meals.
**Acceptance:** Peace priority changes ordering only; constraints remain hard filters; repeated meal is avoided unless no valid alternative.
**Testing:** Unit tests compare enabled/disabled ordering and exclusion rules.

### P1.4 — Add richer mission timeline
**Requirements:** MIS-004, AUD-001–007, SIM-007.
**Dependencies:** P0.14.
**Work:** Add timestamps, transition reasons, evidence links, and readable event grouping to fullscreen timeline.
**Acceptance:** Timeline is chronological, sourced from persisted events, and distinguishes confirmed from proposed actions.
**Testing:** Component test covers ordering, missing evidence, and confirmation labels.

### P1.5 — Cache covenant explanations semantically
**Requirements:** COV-001–017, TRU-001–007, INF-003.
**Dependencies:** P0.4, P0.7, P0.8.
**Work:** Cache only explanatory text keyed by normalized covenant/rule inputs and version; never cache policy decisions or mission state.
**Acceptance:** Cache hit preserves current version and evidence attribution; rule/version change invalidates prior explanation; cache outage falls back safely.
**Testing:** Unit test same-input hit and changed-version invalidation.

### P1.6 — Polish simulator demo path
**Requirements:** SIM-001–009, MCP-006–008.
**Dependencies:** P0.10–P0.16.
**Work:** Improve loading/errors, scenario reset controls, responsive layout, and demo pacing without adding new scenario behavior.
**Acceptance:** Three P0 scenarios are discoverable and repeatable; screen remains readable at demo resolution; errors have recovery guidance.
**Testing:** Browser smoke each scenario and verify keyboard/responsive basics.

## P2 — Nice-to-have only

### P2.1 — Add Ring signal ingestion
**Requirements:** MIS-001, TRU-002, INF-003, AUD-002.
**Dependencies:** P0 complete; P1 only if time remains.
**Acceptance:** Ingested signal is source-labeled observed data, deduplicated, and cannot open a high-sensitivity mission without required confirmation.
**Testing:** Adapter tests for valid, duplicate, malformed, and consent-blocked signals.

### P2.2 — Add Fire TV companion surface
**Requirements:** SIM-002–006, MCP-006.
**Dependencies:** P0.9, P0.10.
**Acceptance:** Companion surface displays current mission and safe next action using existing contracts and no additional state authority.
**Testing:** View-model tests use existing response fixtures.

### P2.3 — Add multilingual support
**Requirements:** SIM-001, SIM-003, TRU-001–007, CAR-001–008.
**Dependencies:** P0 complete; P1 polish if feasible.
**Acceptance:** One additional language covers core scenario prompts, dignity-safe responses, and user-facing labels without changing structured policy outputs.
**Testing:** Locale fixture tests verify required strings and fact-type phrasing.

### P2.4 — Add provider marketplace integrations
**Requirements:** MCP-001, MCP-007, INF-001–005.
**Dependencies:** P0 complete; external provider access and credentials available.
**Acceptance:** One provider integration uses documented adapter and explicit simulated/live labeling; core flows remain usable without it.
**Testing:** Contract tests with provider stub; credentials never enter source.

### P2.5 — Add advanced personalization profiles
**Requirements:** COV-005–010, CAR-001–008, BUR-001–006, TRU-001–007.
**Dependencies:** P0 complete; P1 burden work.
**Acceptance:** Optional preferences cannot override covenant boundaries, care dignity, or explicit confirmation gates.
**Testing:** Policy tests verify profile preferences cannot bypass safety rules.

## Cut guidance if time runs short

1. **Cut all P2 first.** Do not start these before P0 completion.
2. **Cut P1 in reverse value order:** simulator polish, semantic cache, richer timeline, peace-first mode, replay UI, then burden dashboard. P1 features do not block submission.
3. **Keep every P0 acceptance check.** If schedule slips, narrow each scenario to one polished path, reduce meal choices to two, and use deterministic template voice with outage toggle; keep real contract/policy/state logic, persistent audit, visible evidence attribution, and working MCP transport.
4. **Smallest viable complete and impressive slice:** one independently runnable simulator connected to a Streamable HTTP MCP endpoint; six real tools (`compileCovenant`, `confirmCovenant`, `openMission`, `advanceMission`, `checkIn`, `getAuditLog`); one persisted, auditable kitchen-leak mission from trigger through user-confirmed closure; compact and fullscreen MCP Apps views with evidence attribution; deterministic fallback demonstrated by outage toggle; contract/policy/transition unit tests plus one browser-to-persistence end-to-end test; README and feedback/friction skeletons; OSS companion scaffold. Medication and meal scenarios remain required P0 submission scope, but if a hard cutoff forces a smaller demo, retain the leak flow as the single end-to-end judging path and mark the other two scenario paths as the first unfinished P0 items.


## Task Dependency Graph

```json
{
  "waves": [
    { "wave": 1, "tasks": ["P0.1"] },
    { "wave": 2, "tasks": ["P0.2", "P0.3", "P0.17"] },
    { "wave": 3, "tasks": ["P0.4"] },
    { "wave": 4, "tasks": ["P0.5"] },
    { "wave": 5, "tasks": ["P0.6"] },
    { "wave": 6, "tasks": ["P0.7"] },
    { "wave": 7, "tasks": ["P0.8"] },
    { "wave": 8, "tasks": ["P0.9"] },
    { "wave": 9, "tasks": ["P0.10"] },
    { "wave": 10, "tasks": ["P0.11", "P0.12", "P0.13"] },
    { "wave": 11, "tasks": ["P0.14", "P0.15"] },
    { "wave": 12, "tasks": ["P0.16"] },
    { "wave": 13, "tasks": ["P1.1", "P1.2", "P1.3", "P1.4", "P1.5", "P1.6"] },
    { "wave": 14, "tasks": ["P2.1", "P2.2", "P2.3", "P2.4", "P2.5"] }
  ]
}
```

- P0.1 → P0.2, P0.3, P0.17
- P0.3 → P0.4 → P0.5 → P0.6 → P0.7 → P0.8
- P0.8 + P0.3 → P0.9 → P0.10
- P0.4–P0.10 → P0.11, P0.12, P0.13 (scenario work can proceed in parallel after prerequisites)
- P0.3 + P0.7–P0.9 → P0.14
- P0.3–P0.7 → P0.15
- P0.8–P0.10 + one scenario (P0.11/P0.12/P0.13) → P0.16
- P0 complete → P1; P1 complete → P2

## Notes

- If dependencies conflict with a task’s local dependency line, local dependency line is authoritative.
- Cut P2 first, then P1 in reverse order of value. Keep all P0 acceptance checks; see cut guidance above for the emergency demo slice.



