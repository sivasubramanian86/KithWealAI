# Judging Checklist

**Rubric note:** The project-specific categories below map the product to the Alexa+, AWS Builder, and Open Source expectations named for this submission. They are an internal evidence checklist, not quoted or verified official contest rules. Check the current event rubric before final submission. No Alexa certification is claimed.

## Alexa+ rules and experience expectations

| Check                                 | Evidence/status                                                                                                                                                                                        | Demo action                                                                         |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| Natural voice-first household request | Simulator uses optional browser speech or text, then selected scenarios call a typed MCP tool over Streamable HTTP. Sentence-to-fields interpretation is not implemented. Speech is browser-dependent. | Say a fictional request where supported; show MCP fixture mode and typed tool call. |
| Concise, consumer-safe response       | Tool responses include a concise `voice` summary plus structured payload.                                                                                                                              | Show a safe tool response and read its voice field.                                 |
| Context and household agreement       | Covenant compilation and policy use typed household rules; successful compilation is a draft only.                                                                                                     | Explain proposer versus deterministic validator and show reasons.                   |
| Consent and control                   | Medication completion requires explicit confirmation input; UI says suggestions can be paused/changed. No household activation UX yet.                                                                 | Show pause/decline affordance and disclose missing activation flow.                 |
| Evidence and explainability           | Tool responses include evidence, explanation, epistemic summary, and UI payload. Simulator calls fixture mode over MCP; some attribution details remain illustrative.                                  | Show returned action and identify illustrative drawer details.                      |
| Fairness and burden                   | Deterministic burden balancing and meal decision owner selection exist; meal paths come from fixture MCP calls. Simulator burden bar and some names remain illustrative.                               | Show returned meal paths and identify sample burden-bar content as simulated.       |
| Graceful model outage                 | Simulator toggle is local-only; deterministic fixture handlers remain available. It does not interrupt a Bedrock request or simulate a failed AWS model call.                                          | Toggle outage and disclose it is a presentation-only simulation.                    |
| MCP protocol                          | Browser client performs `initialize`, `notifications/initialized`, `tools/list`, and `tools/call` using protocol `2025-11-25`; transport tests cover seven tools.                                      | Show MCP fixture badge; tests are evidence, not hosted endpoint proof.              |
| Alexa+ integration/certification      | Not implemented or certified. MCP compatibility alone is not Alexa integration.                                                                                                                        | Do not imply device availability, certification, or official Amazon affiliation.    |

## AWS Builder expectations

| Check                         | Evidence/status                                                                                                        | Proof needed before claiming complete                                                          |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Meaningful AWS use            | Bedrock Converse proposal adapter and DynamoDB persistence adapter exist in code.                                      | Successful live request and persisted readback in a controlled account.                        |
| AWS architecture              | One configurable DynamoDB table with documented keys and two GSIs; Bedrock and persistence are optional at startup.    | Provisioned resource diagram/config and deployed environment.                                  |
| Deterministic safety boundary | Bedrock proposes; Zod and deterministic normalization/policy validate.                                                 | Live adversarial/ambiguous cases with logged, redacted outcomes.                               |
| Reliability and operations    | `/healthz`, static `/readyz`, and build/run scripts exist.                                                             | Dependency readiness, process restart, telemetry, load and failure tests.                      |
| Security and privacy          | No secrets committed by design; README requires credential provider and warns against exposing unauthenticated server. | Authenticated gateway, least-privilege IAM, TLS, secret scanning, retention and backup review. |
| Live service availability     | No deployment is included or claimed.                                                                                  | Public or judge-accessible endpoint with stable URL and monitored runtime.                     |
| Cost and resource cleanup     | No deployed AWS resources in repository.                                                                               | Cost estimate, budget alarm, data retention, teardown/owner record.                            |

## Open Source mini-challenge expectations

| Check                       | Evidence/status                                                                                     | Action                                                            |
| --------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Separate reusable artifact  | `packages/household-covenant-schema` exists as workspace package; no public repository/release yet. | Publish if mini-challenge requires; verify external access.       |
| Reusable without hosted app | MIT package has Zod schemas and deterministic replay verification; only Zod at runtime.             | Verify clean consumer install and offline example.                |
| License and rights          | MIT file and metadata exist; contributor ownership needs review before external publication.        | Confirm rights and include notices in split repository.           |
| Documentation and examples  | Companion README and typed usage example exist.                                                     | Validate in clean consumer project.                               |
| Tests and maintenance       | Companion contract/replay tests exist here; separate CI and maintenance policy do not.              | Add independent CI, contribution, and security-reporting process. |
| Honest integration claims   | README distinguishes implemented adapters, sample simulator, and planned capabilities.              | Keep the same distinctions in video, slides, and submission form. |

## Final submission gate

- [ ] Run `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, and `npm run build` from a clean install.
- [ ] Run Playwright simulator E2E with Chromium; this sandbox could not access a local browser server.
- [ ] Verify live AWS calls and MCP client transport if mentioning those as demonstrated.
- [ ] Confirm judge endpoint health and access controls from the judge network.
- [ ] Record simulator evidence and label local sample interactions as simulated.
- [ ] Verify demo runtime stays under three minutes.
- [ ] Replace this internal map with direct checks against official current challenge rules.
- [ ] Remove sample secrets and household-like real data; confirm licensing for any external asset.
- [ ] State explicitly: not official Alexa-certified and simulator is independent.

## Repository access gate

- [x] Publish the repository on GitHub and add its URL to submission. Active at `https://github.com/sivasubramanian86/KithWealAI`.
- [x] If repository remains private, invite `knmeiss`, `giolaq`, `anishamalde`, `mosesroth`, `emersonsklar`, and Devpost reviewers at `[email protected]`; confirm each invitation is accepted and remains valid through review. (Invitations sent on 2026-10-22).
- [ ] Add a public English YouTube or Vimeo demo under three minutes and paste its URL in Devpost.
- [ ] If entering Open Source mini-challenge, add a URL to a separate public repo or qualifying contribution made during the event; the in-workspace companion package alone is insufficient.
- [ ] Do not enter AWS Builder as verified unless Bedrock and DynamoDB calls succeed in an owned account and evidence is captured.
