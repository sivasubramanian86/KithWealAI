# KithWealAI — Hackathon Rules and Constraints Steering

## Submission Deadline

**October 23, 2026 at 12:00 PM PDT**

This is hard. Everything must be submitted and functional before this moment.

Target internal completion of all code and deployment by **October 22, 2026 at 6:00 PM PDT** to allow a full evening for demo recording, README finalization, and submission form completion.

---

## Track Declarations

| Track | Status |
|---|---|
| Primary: Alexa+ | Entered |
| Mini-Challenge: AWS Builder | Entered |
| Mini-Challenge: Open Source | Entered |

**Prize constraint:** A single submission can win at most one primary track prize and one mini-challenge prize. Both mini-challenges (AWS Builder and Open Source) are being targeted, but only one can be won. Design the project to be fully eligible for both, but do not assume both can be awarded simultaneously.

---

## Alexa+ Track Requirements

### What is required
- A valid working MCP server implementing **MCP spec version 2025-11-25 or later**
- Transport: **Streamable HTTP** (not the deprecated standalone HTTP+SSE transport)
- The MCP server must be reachable via a remote public URL
- The demo must clearly show the project functioning end-to-end

### What is allowed
- A simulated Alexa+ experience in a web app is explicitly allowed
- The source code for the simulator must be included in the submission
- The demo must clearly show it working

### What is NOT allowed
- Claiming the simulator is an official Amazon tool or official Alexa interface
- Using standalone HTTP+SSE transport
- Submitting a local-only server (must be remotely reachable)

### Official simulator availability
The official Alexa+ preview tools and simulator are NOT available to hackathon participants. We are building our own simulator frontend. Label it clearly as a hackathon demo tool.

### Voice design requirements
- Voice responses must be natural, concise, and appropriate for spoken interaction
- Each MCP tool response must include a `voice` field (1–2 sentences) and a `data` field (structured JSON)
- If visuals are used, support MCP Apps-style interactive card rendering

---

## AWS Builder Mini-Challenge Requirements

### What is required
- Documented AWS integrations
- Kiro IDE usage counts as a qualifying AWS integration — document it in `docs/feedback/kiro-feedback.md`
- Bedrock, Lambda, and DynamoDB integrations are explicitly valid

### Our qualifying integrations
1. **AWS Lambda Function URL** — MCP server public entry point
2. **AWS DynamoDB** — covenant definitions, missions, audit events, burden records, replay artifacts
3. **AWS Bedrock** — language understanding and summarization
4. **AWS CDK or SAM** — infrastructure as code
5. **Kiro IDE** — primary development environment (must be documented)

### Documentation requirement
Each AWS service used must have a brief write-up in `docs/architecture.md` explaining:
- Why this service was chosen
- What it does in the product
- Any notable configuration or constraints

---

## Open Source Mini-Challenge Requirements

### What is required
Making the main repo public is NOT sufficient. The Open Source challenge requires either:
- A new additional open-source project created during the hackathon window, OR
- A meaningful public contribution to an existing open-source project during the hackathon window

### Our approach
We are creating a **companion open-source package**: `household-covenant-schema`

- Separate public GitHub repository
- Created during the hackathon window (this is trackable via GitHub commit timestamps)
- MIT licensed
- Standalone TypeScript library — no AWS dependencies
- Provides: Zod schemas and validators for household covenant contracts, mission event sequences, stale-version detection, and counterfactual replay consistency verification
- The main KithWealAI repo depends on this package (establishes the link for judging)
- Published to npm or GitHub Packages

### Evidence for judging
- GitHub repository creation date must fall within the hackathon window
- Initial commits must be within the hackathon window
- The README of the main repo must link to the companion package repo
- The companion package README must reference KithWealAI as the originating project

---

## Product Feedback — Mandatory for All Tracks

The rules require product feedback for every tool, SDK, or API used. This is not optional.

Required feedback documents:

| File | Covers |
|---|---|
| `docs/feedback/kiro-feedback.md` | Kiro IDE development experience |
| `docs/feedback/bedrock-feedback.md` | Bedrock model behavior, prompting, latency |
| `docs/feedback/alexa-mcp-feedback.md` | Alexa+ MCP platform, transport, tool design |

Each document must be genuine and substantive. These are read by the product teams. Positive-only feedback is not credible — include honest observations about gaps and friction points.

---

## GitHub Repository Requirements

- The project must be hosted on GitHub
- The repository must be public at time of submission
- Include a clear README with live demo URLs
- The repository must contain all source code including the simulator UI
- Do not submit with a private repository

---

## Judging Window Considerations

Judging occurs after the submission deadline. The demo must remain functional through judging:

- Lambda Function URL: no cost when idle, stays reachable
- GitHub Pages / Amplify: static hosting stays live
- DynamoDB: set provisioned capacity to minimum to avoid costs, do not enable auto-delete

Add a `DEMO_MODE=true` flag to the Lambda to prevent any seed data resets during the judging window.

---

## What Disqualifies the Submission

Avoid any of the following:
- Missing the Oct 23 12:00 PM PDT deadline
- Private GitHub repository at time of submission
- Demo endpoint unreachable during judging
- Using deprecated MCP transport (standalone HTTP+SSE)
- Claiming official Alexa certification or official Amazon UI
- Missing product feedback documentation
- Open Source mini-challenge with only the main repo made public (not a separate OSS project)
- Business logic that relies on hardcoded mock arrays in production tool handlers
- Fake integrations presented as live without clear "Simulated" labeling

---

## Risk Register

| Risk | Likelihood | Mitigation |
|---|---|---|
| Lambda cold start exceeds 30s timeout | Low | Keep function warm with scheduled ping; use Node.js (fast cold start) |
| DynamoDB provisioning causes throttling | Low | Use on-demand billing for hackathon |
| Bedrock quota limit hit during demo | Medium | Cache Bedrock responses for demo seed scenarios; have template fallback |
| Web Speech API not supported in demo browser | Low | Test in Chrome; Safari and Firefox may have partial support |
| companion OSS package not created in time | Medium | Create bare-bones repo on Day 1 of implementation; flesh out later |
| Submission form not completed in time | Low | Complete form 24 hours before deadline with placeholder video; update before cutoff |
