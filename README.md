> [!NOTE]
> **OFFICIAL PORTFOLIO SHOWCASE BY SIVASUBRAMANIAN**  
> **Original Author:** [Sivasubramanian](https://github.com/sivasubramanian86) | **Canonical Repo:** [`sivasubramanian86/KithWealAI`](https://github.com/sivasubramanian86/KithWealAI)  
> _Cloning or referencing requires prominent attribution to the original author and repository (see [NOTICE](NOTICE)). Unauthorized re-hosting, attribution stripping, or submission to hackathons/competitions is strictly prohibited under [LICENSE](LICENSE)._

# KithWealAI Covenant Engine

**A voice-first household coordination prototype that turns shared needs into explainable, consent-aware next steps.** It aims to help households keep agreements, coordinate care, and share recurring work without turning family life into a task dashboard.

> **Demo & Deployment status:** This repository contains a TypeScript MCP service, deterministic policy and mission logic, DynamoDB single-table persistence, Bedrock adapters, automated tests, and an independent simulator.
>
> - **Live AWS Endpoint:** Deployed in `us-east-1` at `https://y00kxibwqg.execute-api.us-east-1.amazonaws.com/mcp` (Streamable HTTP protocol `2025-11-25`, DynamoDB table `KithWealHouseholdMissions`, Bedrock enabled).
> - **Local Simulator:** `npm run dev` starts the local simulator and MCP service in fixture mode (`PORT=3000`). No AWS credentials required for offline evaluation.
> - **Disclaimer:** This is an independent hackathon prototype, not an official Alexa product or Alexa-certified integration.

## Product vision

Households express agreements in ordinary language. The system can propose a structured covenant, check it against deterministic safety and completeness rules, and use the accepted rules to guide small household missions. Every suggestion should explain what was said, which agreement applied, what evidence informed the choice, and what remains uncertain. A person can pause, decline, or change course.

![KithWealAI Household User Journey and System Flow](docs/images/kithweal_user_journey.jpg)

The current prototype demonstrates this direction through MCP tools and a separate simulator. A compiled covenant remains a **draft**; this repository does not implement household approval and activation UI.

## What works today

| Capability                      | Status                                                                                                                                                                                                     |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Covenant compilation            | Bedrock may propose fields when configured; TypeScript validation and normalization decide whether a draft is accepted. Draft input and result are persisted when DynamoDB is configured.                  |
| Mission lifecycle               | Deterministic state machine with explicit transitions, version checks, idempotency, event explanations, and DynamoDB transaction persistence.                                                              |
| Escalation and burden balancing | Deterministic policy functions, exposed through an MCP tool.                                                                                                                                               |
| Meal Peace Mode                 | Deterministic ranking of supplied meal options and household context; no recipe generation or pantry integration is required.                                                                              |
| Counterfactual replay           | Deterministic, read-only replay over saved events and alternate state paths.                                                                                                                               |
| MCP service                     | Seven tools on Streamable HTTP at `/mcp`; health routes at `/healthz` and `/readyz`. Live deployed on AWS Lambda + API Gateway in `us-east-1` with DynamoDB single-table persistence.                      |
| Independent simulator           | Calls seven MCP tools over local Streamable HTTP in fixture mode for leak, medication, meal delay, and replay; evidence and some burden details remain illustrative. No real household data is used.       |
| Tests                           | Unit and contract tests cover covenant compilation, mission transitions, meal ranking, and MCP tool fixtures.                                                                                              |
| OSS companion                   | Published as a standalone public MIT library at [household-covenant-schema](https://github.com/sivasubramanian86/household-covenant-schema) with pure Zod contracts and deterministic replay verification. |

## Architecture

![KithWealAI AWS Architecture Overview](docs/images/kithweal_aws_architecture.jpg)

```mermaid
flowchart LR
  Client[MCP client] --> HTTP[Hono Streamable HTTP /mcp]
  HTTP --> Tools[Seven MCP tools and Zod contracts]
  Tools --> Policy[Policy engine]
  Tools --> Replay[Read-only replay]
  Policy --> Bedrock[Bedrock proposal adapter]
  Tools --> Persistence[DynamoDB stores]
  Persistence --> DB[(DynamoDB)]
  Simulator[Independent React simulator MCP client] -->|Streamable HTTP /mcp, fixture mode| HTTP
  Tools --> Person[Demo participant]
```

- `packages/shared-contracts`: Zod schemas and store contracts.
- `packages/household-covenant-schema`: MIT-licensed contract and replay-verifier companion consumed by shared contracts and policy/replay workspaces.
- `packages/policy-engine`: covenant normalization/validation, mission lifecycle and burden balancing, Meal Peace Mode.
- `packages/persistence`: DynamoDB document-client stores and atomic mission transitions.
- `packages/replay`: pure replay evaluator; does not mutate stored missions.
- `packages/mcp-server`: Hono server, Streamable HTTP MCP route, tool schemas and handlers, AWS adapters.
- `packages/simulator-ui`: independent React/Vite MCP client and simulator. In `npm run dev`, it calls local `/mcp` using fixture-backed tools; typed text is not parsed into tool fields.
- `addon-package`: draft metadata and asset checklist; no add-on validation or deployment is claimed.

`.kiro/steering` and `.kiro/specs` define the Kiro-assisted development workflow. They are design-time artifacts, not runtime services or AWS integrations. Kiro is not required to run this repository.

See [ARCHITECTURE.md](ARCHITECTURE.md) for request flows, boundaries, and known gaps.

## Requirements

- Node.js `>=20.19.0` and npm.
- For live covenant compilation and persistence: AWS credentials using the standard AWS SDK provider chain, an AWS Region, a Bedrock model ID with access, and a DynamoDB table with required keys and indexes.
- No AWS account is needed to run the simulator or unit/contract tests.

## Setup

```sh
npm ci
npm run dev
```

`npm run dev` starts the MCP server on port `3000` in fixture mode and the Vite simulator on its printed local URL. The fixture route is enabled only by the MCP development script and uses in-memory sample data. Run only one app with `npm run dev:server` or `npm run dev:simulator`; the simulator needs both apps for scenario actions. Set `PORT` to change the MCP server port.

PowerShell environment setup example:

```powershell
$env:AWS_REGION = "us-east-1"
$env:BEDROCK_MODEL_ID = "your-enabled-model-id"
$env:KITHWEAL_TABLE_NAME = "your-table-name"
npm run dev:server
```

Use an AWS profile, role, or other standard credential provider. Do not put credentials in source control. If the three service settings are absent, the server still starts and health routes remain available; AWS-backed tools return safe unavailable/failure results.

### DynamoDB shape

The configured table uses string partition and sort keys named `pk` and `sk`. Create these GSIs before using the corresponding operations:

- `ActiveCovenantByType`: partition key `gsiType`, sort key `gsiStatus`.
- `MissionsByFamily`: partition key `gsiFamily`.

Both index keys are strings. Apply least-privilege IAM access for the table and indexes, and enable encryption and backups according to the deployment environment. No infrastructure template or AWS resource is provisioned by this repository.

## MCP tools

All tools return concise voice text and structured data with explanation, evidence, epistemic summary, and compact/fullscreen UI-compatible payloads.

| Tool                       | Purpose                                                                                       |
| -------------------------- | --------------------------------------------------------------------------------------------- |
| `create_covenant`          | Propose, validate, and persist an unconfirmed covenant draft.                                 |
| `get_active_missions`      | List active household missions.                                                               |
| `triage_kitchen_leak`      | Create and ready a kitchen-leak mission from supplied report details.                         |
| `confirm_medication_taken` | Record an explicit confirmation and complete the matching medication mission.                 |
| `evaluate_escalation`      | Evaluate a missed-follow-up threshold and select the fairest eligible target.                 |
| `replan_family_meal`       | Rank supplied meal paths against hunger, arrival, diet, effort, burden, and friction context. |
| `replay_covenant_scenario` | Replay saved mission events with an alternate path without mutating live state.               |

## Scenarios

1. **Kitchen leak:** The simulator sends a fixture-backed `triage_kitchen_leak` MCP call over local Streamable HTTP and shows the returned mission. Configured `/mcp` calls can persist when DynamoDB is configured.
2. **Medication check-in:** The simulator fetches fixture mission state; a separate explicit button sends a fixture confirmation. No real medication information is recorded.
3. **Dinner delay:** The simulator sends fixture household context and meal options to `replan_family_meal` and renders returned paths. The policy engine can rank caller-supplied options through MCP.

## Live demo flow

1. Start `npm run dev`, open the simulator URL, and point out the **Independent simulator** label.
2. Try a household need in the conversation input or use browser speech where supported. Show the MCP fixture badge. Text is a transcript; the scenario action issues a typed MCP tool call and does not interpret the sentence into tool fields.
3. Show the compact agreement card, mission timeline, and “Why this path?” attribution drawer.
4. Compare returned dinner paths, then replay a kitchen-leak mission with an alternate cancellation path. State that replay is read-only and changes no live mission.
5. Toggle interpretation unavailable. Show graceful local fallback and explain that this demo toggle does not disable a live Bedrock service.
6. State that fixture mode uses in-memory data and no AWS. Separately configured AWS-backed tools require a table/model/credentials and are not live-tested in this submission.

For a timed narration, see [DEMO_SCRIPT.md](DEMO_SCRIPT.md).

## Developer checks

```sh
npm test
npm run typecheck
npm run lint
npm run format:check
npm run build
```

On constrained Windows sandboxes, Vitest may need a workspace-local temp directory and a single thread:

```powershell
New-Item -ItemType Directory -Force .tmp | Out-Null
$env:TEMP = (Resolve-Path .tmp).Path
$env:TMP = $env:TEMP
npm test -- --pool=threads --maxWorkers=1
```

### Browser demo flow

The Playwright E2E starts the fixture MCP server and simulator, then covers leak triage, explicit medication confirmation, meal paths, replay, and outage presentation through the simulator’s MCP client. It exercises local Streamable HTTP; it does not prove AWS persistence. Install Python and Chromium once, then run:

```sh
python -m pip install -r packages/simulator-ui/e2e/requirements.txt
python -m playwright install chromium
npm run test:e2e
```

The MCP client and server tests exercise `initialize`, `notifications/initialized`, `tools/list`, and `tools/call` at protocol `2025-11-25`. Re-check after changing the SDK version.

## Submission artifacts

- [DEMO_SCRIPT.md](DEMO_SCRIPT.md) — under-three-minute video plan.
- [PRODUCT_FEEDBACK.md](PRODUCT_FEEDBACK.md) — structured engineering feedback on used SDKs, APIs, and tools.
- [FRICTION_LOG.md](FRICTION_LOG.md) — observed engineering friction and workarounds.
- [OPEN_SOURCE_COMPANION_PLAN.md](OPEN_SOURCE_COMPANION_PLAN.md) — workspace OSS companion exists; separate public repository/release remains pending.
- [JUDGING_CHECKLIST.md](JUDGING_CHECKLIST.md) — evidence map to the stated challenge categories, not a claim of official certification.
- [SUBMISSION_READINESS.md](SUBMISSION_READINESS.md) — readiness, runtime, AWS, OSS, demo, and truthfulness matrices with final cut recommendation.
- [DEPLOYMENT_RUNBOOK.md](DEPLOYMENT_RUNBOOK.md) — AWS-backed service and independent simulator hosting notes.

## Repository policies

- [LICENSE](LICENSE) — MIT license for this repository.
- [CONTRIBUTING.md](CONTRIBUTING.md) — local checks and pull request guidance.
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) — community expectations and reporting route.
- [SECURITY.md](SECURITY.md) — supported branch and vulnerability reporting guidance.
- [addon-package/README.md](addon-package/README.md) — unvalidated add-on metadata preparation.

## Safety and limitations

- Model output is a proposal only. Deterministic validation rejects missing, ambiguous, conflicting, or unsafe fields.
- The service does not diagnose, administer medication, dispatch emergency services, unlock doors, or perform physical repairs.
- Tool names and protocol compatibility do not constitute Alexa certification or production Alexa+ availability.
- The simulator is a separate prototype with illustrative data, not an Alexa surface and not a live household control plane.
- No production deployment, AWS resource, live Bedrock request, or integration test is provided as evidence here. Planned work is documented separately.
- The companion package is MIT-licensed in this workspace; confirm project and contributor rights before publishing separately.
