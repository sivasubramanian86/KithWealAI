# Friction Log

Only observed engineering friction is recorded here. No user research, AWS integration failure, or judge feedback is fabricated. Update status when a workaround is verified in a normal development/deployment environment.

## FR-001 — Vitest worker/temp restrictions in Windows sandbox

- **Area:** Local test execution.
- **Severity:** Medium; standard test command was unreliable only in the restricted sandbox.
- **Steps:** Run the root Vitest script in the Windows sandbox with default worker/temp settings.
- **Expected:** Test workers start and suite completes.
- **Actual:** Worker/temp permission errors interrupted default execution.
- **Observed:** Default Vitest worker startup/temp behavior hit sandbox process/temp-directory permission errors during development.
- **Impact:** Standard `npm test` did not complete reliably in that restricted environment.
- **Workaround used:** Set `TEMP`/`TMP` to repository-local `.tmp`, run Vitest with `--pool=threads --maxWorkers=1`.
- **Verification:** `npm test -- --pool=threads --maxWorkers=1` completed 45 tests on 2026-10-22.
- **Status:** Workaround verified; normal Windows host behavior not compared.
- **Follow-up:** Confirm CI behavior on GitHub after publishing the repository.

## FR-002 — Browser could not reach local Vite server from review environment

- **Area:** Simulator browser and visual review.
- **Severity:** High for visual/demo verification; no product runtime issue established.
- **Steps:** Start the local Vite server and open its localhost URL from the review browser; launch Playwright Chromium.
- **Expected:** Browser reaches simulator and E2E can inspect the experience.
- **Actual:** Local socket access was denied and Chromium was unavailable.
- **Observed:** Browser navigation to the local Vite port returned connection refused; direct local HTTP probe was denied by socket permissions. No Playwright Chromium browser was installed in this environment.
- **Impact:** Typecheck and production build passed, but visual and interactive browser inspection could not be completed in this environment.
- **Workaround used:** None. Did not claim a visual QA pass.
- **Status:** Unresolved environmental limitation.
- **Follow-up:** Run the now MCP-backed `npm run test:e2e` on a normal developer machine with Chromium; verify desktop, mobile, keyboard, and screen-reader behavior.

## FR-003 — Cloud integrations have no repository-provisioned test environment

- **Area:** AWS-backed tool verification.
- **Severity:** High if submission claims live AWS integration; otherwise limitation is documented.
- **Steps:** Attempt Bedrock and DynamoDB verification using repository setup.
- **Expected:** A provisioned test environment, account permissions, resources, and seeded data support a live smoke test.
- **Actual:** Repository supplies no AWS environment or infrastructure template; no live call was verified.
- **Observed:** The repository contains runtime adapters and required table/model settings but no infrastructure template, seeded AWS environment, or cloud integration-test harness.
- **Impact:** Local contract fixtures cannot prove Bedrock model access, DynamoDB index definitions, IAM permissions, transactional behavior, or deployment readiness.
- **Workaround used:** Unit and contract tests use deterministic fixtures; docs explicitly mark cloud capabilities as configuration-dependent and unverified here.
- **Status:** Open before any live judging demo that depends on AWS.
- **Follow-up:** Provision a disposable least-privilege environment, add seeded integration tests, then tear it down or document ownership and cost.

## FR-004 — Simulator fixture mode is not cloud mode

- **Area:** Demo coherence.
- **Severity:** Medium; misrepresenting fixture behavior would be a submission truthfulness issue.
- **Steps:** Run `npm run dev`, select a scenario, and follow its simulator interaction.
- **Expected:** UI clearly identifies whether requests use fixtures or configured live services.
- **Actual:** Simulator shows fixture mode and calls local MCP, but text is not parsed and AWS is not used.
- **Observed:** Simulator now calls MCP over Streamable HTTP, but development mode injects in-memory fixtures and typed transcript text is not parsed into tool inputs.
- **Impact:** UI flow proves local protocol/tool execution, not live model interpretation, AWS integration, or persisted mission state.
- **Workaround used:** Fixture mode is visible in the UI and documented; AWS-backed runtime is kept as a separate, unverified configuration path.
- **Status:** Fixture MCP flow implemented; cloud verification remains open.
- **Follow-up:** Capture a live AWS smoke test only if the owner provisions a secured test environment.
