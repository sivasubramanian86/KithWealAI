# Submission Readiness

Status as of 2026-10-22. “Verified locally” means source/tests in this workspace, not a hosted or external integration. Official requirements should be rechecked before submission: [challenge rules](https://amazonappdev2026.devpost.com/rules) and [challenge FAQ](https://amazonappdev2026.devpost.com/details/faqs).

## Submission readiness matrix

| Requirement                                    | Status                                                               | Evidence / remaining action                                                                                                                                                                       |
| ---------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Working MCP server                             | Implemented; protocol tests pass                                     | `packages/mcp-server/src/app.ts`, `streamable-http.test.ts`; 7 tools. No public endpoint.                                                                                                         |
| Streamable HTTP                                | Implemented and locally contract-tested                              | Browser and server use `/mcp`, protocol `2025-11-25`; actual browser E2E not run in this environment.                                                                                             |
| Remote deployment path                         | Not implemented; optional for local simulated MCP experience per FAQ | No infrastructure-as-code, auth gateway, hosted endpoint, or secure remote deployment. Do not publish this unauthenticated service.                                                               |
| Simulator source included                      | Yes                                                                  | `packages/simulator-ui`; fixture mode is visible and simulator calls local MCP tools.                                                                                                             |
| GitHub reproducibility                         | Verified and active                                                  | Repository published at `https://github.com/sivasubramanian86/KithWealAI`. Clean lockfile and `.github/workflows/ci.yml` run automated tests, typecheck, lint, formatting, and builds on push. |
| Demo under 3 minutes                           | Script ready; video missing / submission blocker                     | `DEMO_SCRIPT.md` targets 2:48. Owner must record and publish English video on an accepted public platform and add URL.                                                                            |
| Product feedback completeness                  | Nearly complete                                                      | `PRODUCT_FEEDBACK.md` covers runtime, SDK, API, and build tools with requested feedback headings; feedback is code/local-experience only, not live cloud onboarding.                              |
| Friction log completeness                      | Structured, local observations only                                  | `FRICTION_LOG.md` records worker restrictions, unavailable browser verification, no AWS test environment, and fixture-vs-cloud limit. No user/judge friction is claimed.                          |
| OSS companion package / contribution readiness | Standalone public repository published                               | `https://github.com/sivasubramanian86/household-covenant-schema` published with MIT license, standalone CI, and zero AWS/cloud runtime dependencies. Ready for Devpost Open Source Mini-Challenge. |
| Judging-period accessibility plan              | Local path documented; external access incomplete                    | Run `npm ci && npm run dev`; share GitHub URL and public video. No deployed URL required by the local simulated-experience route described in FAQ.                                                |
| Private repo reviewer access checklist         | Completed                                                            | Official Amazon judge invitations sent and tracked via GitHub API: `chris-trag`, `knmeiss`, `giolaq`, `anishamalde`, `mosesroth`, `emersonsklar`.                                                 |
| Add-on packaging readiness if attempted        | Not attempted                                                        | `addon-package/` is planning metadata only. No validated package, submission, or live add-on claim. Cut from entry unless already independently completed.                                        |

## Runtime proof matrix — Alexa+ MCP behavior

| Behavior                     | Code proof                                                                                                                                           | Test proof / boundary                                                                                                          |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Streamable HTTP MCP endpoint | `packages/mcp-server/src/app.ts` mounts SDK handler at `/mcp`.                                                                                       | `packages/mcp-server/src/streamable-http.test.ts` exercises initialization, tool list, and calls in-process.                   |
| Protocol initialization      | `packages/simulator-ui/src/mcp-client.ts` sends `initialize` with `2025-11-25`, then `notifications/initialized`.                                    | `packages/simulator-ui/src/mcp-client.test.ts` checks ordering and version.                                                    |
| Tool discovery and execution | `packages/simulator-ui/src/mcp-client.ts` sends `tools/list` and `tools/call`; `app.ts` registers seven tools.                                       | Server tests call every tool contract; browser E2E source drives real local MCP flow but was not executed here.                |
| Consumer-safe tool output    | `packages/mcp-server/src/tool-contracts.ts`, `tool-handlers.ts`; each response includes voice, structured data, explanation/evidence and UI payload. | Fixture contract tests validate output schemas and each tool response.                                                         |
| Voice-first affordance       | `packages/simulator-ui/src/main.tsx` has text input and optional browser speech input.                                                               | Speech depends on browser support; sentence parsing into tool fields is not implemented. Scenario buttons send typed fixtures. |
| Consent / safety boundary    | Covenant compiler and mission transition policy in `packages/policy-engine/src/`; medication requires explicit confirmation.                         | Deterministic unit tests; not clinical advice or real medication tracking.                                                     |
| Replay                       | `packages/replay/src/index.ts` evaluates alternate path without writing live store.                                                                  | Mission/replay tests compare state and verify no live mutation.                                                                |
| Alexa+ product integration   | No Alexa skill, device integration, certification, or official Alexa+ runtime.                                                                       | MCP compatibility is the only protocol evidence; do not claim Alexa certification or availability.                             |

## AWS Builder proof matrix

| AWS area                | Repository evidence                                                                                                                              | Submission proof status                                                                                        |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Bedrock                 | `packages/mcp-server/src/bedrock-covenant-proposer.ts` calls Bedrock Converse as proposal source; deterministic compiler validates final fields. | Adapter present; no live credentials/model call verified. Do not claim live Bedrock use in demo.               |
| DynamoDB                | `packages/persistence/src/dynamo-*` stores drafts/contracts and missions/events, including conditional/transactional mission operations.         | Adapter and key/index docs present; no table provisioned/readback verified.                                    |
| AWS architecture        | README and runbook document one table and two GSIs.                                                                                              | No infrastructure-as-code, deployed topology, IAM verification, cost evidence, monitoring, or teardown record. |
| Safety/reliability      | Deterministic validation, version checks, idempotency, local health routes.                                                                      | Local tests only; no AWS failure, latency, load, or security test.                                             |
| AWS Builder entry claim | Meaningful AWS adapter code exists.                                                                                                              | Conditional only. Enter as verified AWS implementation only after successful live calls and captured evidence. |

## Open Source mini-challenge proof matrix

| Requirement                             | Evidence                                                                                                                                           | Gap                                                                                         |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Additional public artifact/contribution | `household-covenant-schema` published as a public MIT standalone repository: `https://github.com/sivasubramanian86/household-covenant-schema`.      | Published and accessible; link is ready for Devpost Open Source Mini-Challenge submission. |
| Public URL and account attribution      | Public URL: `https://github.com/sivasubramanian86/household-covenant-schema`; GitHub username: `sivasubramanian86`.                                | Complete and verified.                                                                      |
| Reuse without hosted service            | Package core has zero cloud/AWS runtime dependencies (Zod only); offline tests verify replay consistency and schemas.                              | Clean standalone install verified.                                                          |
| Contribution readiness                  | Documented in `OPEN_SOURCE_COMPANION_PLAN.md` with explicit non-cloud usage examples, schemas, and tests.                                          | Complete. Optional PR to `AmazonAppDev/devices-agent-skills` can be submitted.              |

## Demo proof matrix

| Video scene                    | Working repository feature                                                                       | Truth boundary                                                                  |
| ------------------------------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| Opening / independent label    | Simulator displays independent status and MCP mode; `GET /healthz` returns mode.                 | It is a local simulator, not an Alexa surface.                                  |
| Kitchen leak                   | `triage_kitchen_leak` MCP tool validates fixture input and returns a mission.                    | Fictional fixture data; typed sentence is not interpreted.                      |
| Covenant card / mission detail | Simulator renders agreement and mission scene.                                                   | Some card/timeline details are illustrative, not all sourced from tool payload. |
| Attribution drawer             | Tool response includes explanation/evidence; drawer presents decision context.                   | Some displayed evidence is illustrative.                                        |
| Burden indicator               | Deterministic burden-balancing selection in policy engine; meal ranking considers recent burden. | Dashboard bar/names are not live family history.                                |
| Meal Peace Mode                | `replan_family_meal` ranks supplied realistic options against context and friction.              | Caller supplies fixture context/options; no pantry or recipe integration.       |
| Counterfactual replay          | Replay tool evaluates alternate path read-only.                                                  | Uses fixture store in demo; no real mission persistence.                        |
| Outage toggle                  | Simulator shows fallback when interpretation is marked unavailable.                              | Presentation simulation only; does not interrupt Bedrock.                       |
| Video delivery                 | `DEMO_SCRIPT.md` is timed to 2:48.                                                               | Recording, public URL, and final measured runtime are still missing.            |

## Documentation truth review

- README now distinguishes local MCP fixture calls from AWS-backed configuration and says transcript text is not parsed into tool fields.
- Architecture and deployment docs distinguish local Streamable HTTP proof from unverified AWS behavior; remote hosting is optional for local demo, but public exposure is unsafe without auth/tenant authorization.
- Demo script describes tool calls and simulated behavior and avoids certification claims; no actual recording is present.
- Product feedback reports implementation/onboarding experience from repository work only, not successful live cloud calls.
- Friction log records observed environment and engineering limits, not invented user or judge feedback.
- OSS plan is explicit that the local companion is not external mini-challenge proof.
- Add-on directory is a draft only; do not mark packaging attempted or complete.

## Cut recommendation

Submit the local MCP + independent simulator story as the core. Prioritize publishing the repository, running clean-checkout checks and browser E2E on an ordinary machine, recording the 2:48 video, and filling private reviewer access if applicable. Cut AWS Builder claims unless live Bedrock/DynamoDB evidence exists; cut Open Source mini-challenge unless the separate public artifact/contribution URL is ready; cut add-on packaging. Avoid remote deployment work unless owner has time to secure and verify it.
