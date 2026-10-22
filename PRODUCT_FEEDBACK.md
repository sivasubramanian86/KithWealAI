# Product Feedback

Feedback below reflects repository implementation and local development experience. **It is not based on AWS service onboarding sessions or successful live cloud calls.** No production account, Alexa certification, or live integration is claimed. “Build with it again” means for this prototype unless stated otherwise.

## Cloud, protocol, and persistence

### AWS SDK for JavaScript v3

- **What was used and for what:** Bedrock Runtime client and DynamoDB low-level plus Document Client packages in the MCP service and persistence adapters.
- **What worked well:** One AWS credential-provider chain and typed command APIs cover model invocation, conditional reads, and transactional writes.
- **What needs work:** Live permission, retry, throttling, regional availability, and resource behavior remain unverified. Add a disposable AWS integration-test environment and operational metrics before production use.
- **Onboarding experience:** Code uses standard SDK configuration and named environment settings; actual account onboarding was not performed.
- **Would we build with it again?** Yes, for AWS-hosted deployment, after a live integration test and least-privilege policy review.

### Amazon Bedrock Converse API

- **What was used and for what:** `ConverseCommand` in the covenant proposal adapter asks an enabled model for structured covenant fields. The result is parsed, then deterministic code validates it.
- **What worked well:** A single conversational request shape is simple to isolate behind a proposal-provider interface; model output is not treated as authoritative.
- **What needs work:** The adapter currently expects JSON text and parses it locally. Model-specific structured-output guarantees, refusal behavior, latency, cost, and prompt-injection tests need live evaluation.
- **Onboarding experience:** The code needs `BEDROCK_MODEL_ID`, Region, credentials, and model access. No model was invoked for this submission evidence.
- **Would we build with it again?** Yes, as a proposal source with deterministic validation and explicit fallback handling.

### Amazon DynamoDB APIs

- **What was used and for what:** Document Client `Get`, `Query`, `Put`, and `TransactWrite` operations store covenant drafts/contracts and mission state/events. Conditional writes enforce idempotency and version checks.
- **What worked well:** Transactions express the mission-plus-event atomic update in one request; conditional expressions support optimistic concurrency.
- **What needs work:** Table, indexes, TTL behavior, IAM, capacity, backup/restore, and concurrent-client behavior need environment-level validation. Table provisioning is not included.
- **Onboarding experience:** Setup is manual; the required key/index design is documented in README and the deployment runbook.
- **Would we build with it again?** Yes for the demonstrated access patterns, after adding infrastructure-as-code and migration ownership.

### Model Context Protocol TypeScript server SDK

- **What was used and for what:** Registers seven tools with input/output schemas and annotations and exposes their handlers through the Streamable HTTP-compatible MCP route.
- **What worked well:** Tool contracts and structured responses support both concise voice output and richer UI-compatible data.
- **What needs work:** Local simulator client and transport tests cover initialization, tool listing, and calls; add CI browser execution and test external client session lifecycle before production.
- **Onboarding experience:** Installed as a package; local setup is documented. No consumer Alexa+ endpoint onboarding has been completed.
- **Would we build with it again?** Yes for MCP protocol work, while keeping transport integration tests in scope.

### Hono and `@hono/node-server`

- **What was used and for what:** Hono routes `/mcp`, `/healthz`, and `/readyz`; the Node adapter listens on `PORT`.
- **What worked well:** Small routing layer makes health and MCP routes easy to locate and deploy behind an HTTP service.
- **What needs work:** `/readyz` is currently static and does not verify AWS dependencies. Add readiness policy, graceful shutdown, structured logs, and request limits before production.
- **Onboarding experience:** Minimal package-level setup; no separate Hono onboarding was needed.
- **Would we build with it again?** Yes for a small Node HTTP boundary.

### Zod 4

- **What was used and for what:** Shared runtime schemas validate domain records, MCP inputs/outputs, normalized proposals, mission events, and meal context.
- **What worked well:** Runtime validation and inferred TypeScript types live together and provide explicit parse errors at boundaries.
- **What needs work:** Add protocol-client checks for schema translation edge cases and tighten a few broad metadata records where a stable shape is known.
- **Onboarding experience:** Familiar schema-first API; schemas are grouped in `shared-contracts` and tool contracts.
- **Would we build with it again?** Yes; it fits the trust-boundary validation needs.

## Simulator and browser API

### React and React DOM

- **What was used and for what:** The independent simulator renders household scenes and uses a browser MCP client to initialize, list tools, and call fixture-backed local tools over Streamable HTTP.
- **What worked well:** Small stateful interactions (scenario selection, transcript, drawer, replay, outage toggle) fit a single focused view.
- **What needs work:** Typed conversation text is not interpreted into tool fields; fixture mode uses in-memory data and does not exercise AWS. The burden indicator and parts of attribution remain illustrative.
- **Onboarding experience:** Standard workspace dependency install; no separate React setup.
- **Would we build with it again?** Yes for a rapid, clearly labeled local demo surface.

### Web Speech API

- **What was used and for what:** Browser `SpeechRecognition`/`webkitSpeechRecognition` is an optional input path for the simulator; typed input remains available.
- **What worked well:** Progressive enhancement lets supported browsers demonstrate voice-first interaction without blocking other browsers.
- **What needs work:** Browser support, microphone permission, language behavior, and speech accuracy vary. No real-browser microphone test was completed.
- **Onboarding experience:** No package setup; the capability is feature-detected. Browser permission is only requested after a user presses the voice control.
- **Would we build with it again?** Yes as an optional demo convenience, not as a dependable cross-browser production voice stack.

### Fetch API

- **What was used and for what:** Browser `fetch` sends MCP JSON-RPC requests to `/mcp` and reads JSON or server-sent-event responses.
- **What worked well:** Native browser transport avoids another client dependency for the small simulator flow.
- **What needs work:** Add timeout behavior and verify an actual hosted reverse proxy before remote deployment.
- **Onboarding experience:** Built into browsers; no package installation required.
- **Would we build with it again?** Yes for this same-origin local MCP client.

### Vite

- **What was used and for what:** Development server and production build for the React simulator.
- **What worked well:** Fast local build and simple independent frontend hosting output.
- **What needs work:** The local sandbox denied binding/access to a browser socket during visual review; a normal development host or hosted preview is needed for UX verification.
- **Onboarding experience:** `npm run dev:simulator` and `npm run build` are available; no custom Vite plugin configuration is required for the demo.
- **Would we build with it again?** Yes for a small static simulator.

## Language, tests, and developer tools

### TypeScript

- **What was used and for what:** Strict typing across contracts, policies, server handlers, persistence, replay, and UI.
- **What worked well:** Shared types catch package integration issues at build time and keep tool shapes discoverable.
- **What needs work:** Add typed MCP-client and deployment-level checks; TypeScript cannot prove the external AWS resources match the expected indexes.
- **Onboarding experience:** Root `tsconfig.json`; `npm run typecheck` runs the check.
- **Would we build with it again?** Yes.

### `@vitejs/plugin-react`

- **What was used and for what:** Vite React plugin enables JSX transform and React development support for the simulator.
- **What worked well:** Fits the existing Vite setup without a separate build pipeline.
- **What needs work:** Browser E2E remains a separate environment-dependent check.
- **Onboarding experience:** Installed with the root workspace and enabled in `vite.config.ts`.
- **Would we build with it again?** Yes for this React/Vite app.

### concurrently

- **What was used and for what:** Starts the fixture MCP server and simulator together through the root `npm run dev` command.
- **What worked well:** One command brings up both local processes for the demo.
- **What needs work:** The browser E2E runner manages both processes separately; verify process cleanup on all supported hosts.
- **Onboarding experience:** Included in root dev dependencies and called by the root script.
- **Would we build with it again?** Yes for a small local development workflow.

### Vitest

- **What was used and for what:** Unit and contract tests for compiler validation, mission transitions, meal ranking, and MCP tool fixtures.
- **What worked well:** Fast tests run inside the workspace and can test deterministic domain behavior without cloud services.
- **What needs work:** Default worker/temp behavior hit a Windows sandbox restriction; a single-thread pool and workspace-local temporary directory were a successful workaround. Add an optional cloud integration suite separately.
- **Onboarding experience:** `npm test`; constrained Windows example is in README.
- **Would we build with it again?** Yes for unit and contract coverage.

### ESLint

- **What was used and for what:** Static linting for workspace TypeScript/React code.
- **What worked well:** One root command checks all packages and reported no issues in the final verification.
- **What needs work:** Keep rules aligned with accessibility and React practices as UI grows.
- **Onboarding experience:** `npm run lint`; root config is shared.
- **Would we build with it again?** Yes.

### Prettier

- **What was used and for what:** Formatting source, CSS, JSON, and repository Markdown.
- **What worked well:** Predictable formatting through a single command.
- **What needs work:** Markdown formatting is currently included in the formatter glob; verify that future docs retain intended tables and wrapping.
- **Onboarding experience:** `npm run format` and `npm run format:check`.
- **Would we build with it again?** Yes.

### esbuild

- **What was used and for what:** Bundles the MCP server for Node 20 while leaving AWS and MCP runtime packages external.
- **What worked well:** Small, quick server bundle and workspace build command.
- **What needs work:** Verify the deployment artifact with a clean production install and configured environment; this build is not a deployment proof.
- **Onboarding experience:** Invoked through the MCP package `build` script.
- **Would we build with it again?** Yes for this small service.

### tsx

- **What was used and for what:** Runs the MCP TypeScript entrypoint in watch mode for local development.
- **What worked well:** No separate compile step during local iteration.
- **What needs work:** Production should use the bundled build and managed process, not a watch process.
- **Onboarding experience:** Included in the MCP workspace development script.
- **Would we build with it again?** Yes for development only.

### npm workspaces

- **What was used and for what:** Installs and scripts the TypeScript packages from one root workspace.
- **What worked well:** Shared contracts and package-local scripts work without a monorepo framework.
- **What needs work:** Published companion-package boundaries and versioning need deliberate separation; current internal packages are private workspace packages.
- **Onboarding experience:** One `npm install` from repository root.
- **Would we build with it again?** Yes for a hackathon-sized monorepo.

### Node.js and npm

- **What was used and for what:** Node 20+ runtime and package scripts for server, build, checks, and development.
- **What worked well:** Standard local toolchain and existing AWS SDK support.
- **What needs work:** Pin and verify the deployment runtime version; local environment constraints differed from a normal host.
- **Onboarding experience:** README specifies Node `>=20.19.0` and npm.
- **Would we build with it again?** Yes.

### Playwright for Python

- **What was used and for what:** A browser-level test starts the local fixture MCP server and simulator, then drives typed request, evidence drawer, leak triage, explicit medication confirmation, meal paths, replay, and outage switch through the browser MCP client.
- **What worked well:** Browser assertions exercise the demo flow through the same accessible labels a user encounters.
- **What needs work:** Chromium was unavailable and local HTTP sockets were denied here, so E2E could not be executed in this sandbox. GitHub Actions now installs Chromium and runs this flow; its first hosted run is pending repository publication.
- **Onboarding experience:** `pip install -r packages/simulator-ui/e2e/requirements.txt`, `python -m playwright install chromium`, then `npm run test:e2e`.
- **Would we build with it again?** Yes for browser acceptance, after running it in a standard browser-enabled environment.

### Kiro spec workflow

- **What was used and for what:** Repository `.kiro/steering`, `.kiro/specs`, and hooks keep product constraints, requirements, task acceptance, and safety checks visible during development.
- **What worked well:** Specs make consent, deterministic policy, simulator independence, and evidence requirements explicit.
- **What needs work:** Some earlier task acceptance text describes work not present (for example, live simulator-to-persistence E2E); keep completion status synchronized with code and do not treat a spec as runtime proof.
- **Onboarding experience:** Review the steering and engine spec files before editing; Kiro is not needed to run the code.
- **Would we build with it again?** Yes for product/acceptance constraints; verify each hook and acceptance claim against runnable evidence.
