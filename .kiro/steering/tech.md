# KithWealAI — Technical Steering

## Stack Overview

TypeScript-first, AWS-native, voice-first.

| Layer | Technology |
|---|---|
| MCP Server | TypeScript, Node.js, AWS Lambda Function URL |
| Simulator UI | TypeScript, Vite, React |
| Database | AWS DynamoDB (covenants, missions, audit log, replay artifacts) |
| AI / NLU | AWS Bedrock (controlled interpretation and summarization only) |
| Schema validation | Zod (shared contracts between server and UI) |
| Unit tests | Vitest |
| E2E tests | Playwright |
| IaC | AWS CDK (TypeScript) or SAM — decide before first deploy |
| OSS companion | Standalone npm package, separate repo |

---

## MCP Server Specification

### Transport
- Use **Streamable HTTP** (MCP spec version 2025-11-25 or later)
- Do NOT use the deprecated standalone HTTP+SSE transport
- Endpoint: AWS Lambda Function URL (public, no auth for hackathon demo; add API key header if time permits)

### Tool Design Principles
- Every tool response must contain both a `voice` field (1–2 sentence natural speech) and a `data` field (structured JSON)
- The `voice` field is what Alexa+ reads aloud
- The `data` field is what the simulator UI renders visually
- Tool names must be verb-noun pairs: `openMission`, `recordCovenantBreach`, `escalateCare`, `replayCounterfactual`
- Every tool must declare its MCP `annotations` block with `readOnlyHint`, `destructiveHint`, `idempotentHint`

### Core MCP Tool Categories
1. **Covenant tools** — create, read, version, validate covenants
2. **Mission tools** — open, advance, escalate, close missions
3. **Care tools** — check-in, remind, escalate elder care workflows
4. **Meal Peace tools** — propose plan, re-plan, record decision
5. **Burden tools** — query burden scores, suggest reassignment
6. **Replay tools** — record event, replay against hypothetical covenant

### Bedrock Usage Rules
- Bedrock may be called for: intent clarification, natural language summarization, generating voice-friendly text
- Bedrock may NOT: authorize mission state transitions, make escalation decisions, create or modify covenants
- All policy decisions must go through the deterministic covenant engine first
- Log every Bedrock call with its input, model ID, and output in the audit table

---

## DynamoDB Table Design

### Tables

#### `kithweal_covenants`
- PK: `familyId` (String)
- SK: `covenantId#version` (String)
- Attributes: `type`, `rules`, `activatedBy`, `createdAt`, `status`

#### `kithweal_missions`
- PK: `familyId`
- SK: `missionId`
- Attributes: `missionClass` (safety/care/harmony), `state`, `covenantId`, `openedAt`, `closedAt`, `auditLog` (list of events)

#### `kithweal_events`
- PK: `missionId`
- SK: `eventId` (timestamp + random suffix)
- Attributes: `eventType`, `actor`, `payload`, `timestamp`, `factType` (stated/observed/inferred)

#### `kithweal_burden`
- PK: `familyId`
- SK: `memberId#windowStart`
- Attributes: `assignedCount`, `taskTypes`, `lastAssignedAt`

#### `kithweal_replay_artifacts`
- PK: `familyId`
- SK: `replayId`
- Attributes: `originalCovenantId`, `hypotheticalRules`, `replayedEvents`, `divergencePoints`, `createdAt`

### DynamoDB Access Patterns
- All writes go through a thin repository layer — no raw DynamoDB calls in tool handlers
- All writes include an idempotency key derived from the tool call's `_meta.requestId`
- Conditional writes used for mission state transitions to prevent race conditions

---

## Lambda Deployment

- Single Lambda function per service boundary (MCP server, simulator backend if needed)
- Function URL for public Alexa+ access — no API Gateway needed for MVP
- Memory: 512 MB, timeout: 30s (Streamable HTTP requires fast response)
- Environment variables for: DynamoDB table names, Bedrock model ID, family seed data flag

---

## Shared Contracts (Zod)

All tool input/output schemas live in `packages/shared-contracts/src/`. Both the MCP server and the simulator UI import from this package. This prevents schema drift between layers.

Key schemas:
- `CovenantSchema`
- `MissionSchema`
- `MissionEventSchema`
- `BurdenRecordSchema`
- `ReplayArtifactSchema`
- `McpToolResponseSchema` (with `voice` and `data` fields)

---

## Bedrock Configuration

- Model: `amazon.nova-lite-v1:0` or `anthropic.claude-3-haiku-20240307-v1:0` (prefer Nova Lite for speed/cost)
- All Bedrock calls wrapped in a `BedrockGateway` class that enforces:
  - Max output tokens cap (300 tokens for voice responses)
  - System prompt injection that prevents Bedrock from making policy decisions
  - Audit logging to DynamoDB

---

## Simulator UI

- Vite + React + TypeScript
- No backend of its own — calls the MCP server directly via HTTP
- Voice input: Web Speech API (browser built-in, no external service)
- Voice output: Web Speech Synthesis API
- Visual rendering: Shows tool `data` responses as structured cards
- Clearly labeled: "KithWealAI Household Simulator — Not an official Amazon product"
- Hosted on: GitHub Pages or Amplify Hosting (static export)

---

## OSS Companion Package

- Package name: `household-covenant-schema`
- Separate public GitHub repo
- MIT licensed
- Pure TypeScript, zero AWS dependencies
- Exports: Zod schemas + validators for covenant contracts, mission event sequences, stale-version detection, counterfactual replay consistency checks
- The main KithWealAI repo depends on this package (links the two projects for judging)

---

## Testing Strategy

### Unit Tests (Vitest)
- Covenant validation engine
- Mission state machine transitions
- Burden balancing algorithm
- Replay divergence detection
- Zod schema validation for all contracts

### E2E Tests (Playwright)
- Scenario A: Kitchen sink leak mission (voice input → mission opened → state advances → audit log written)
- Scenario B: Elder care escalation (check-in → missed dose detected → escalation chain triggered)
- Scenario C: Dinner delay re-plan (late report → burden check → meal plan proposed)

### What is NOT tested for MVP
- Real Alexa+ certification tests (simulator not available)
- Load/stress testing
- Multi-region failover

---

## Security Notes (Demo-Grade)
- No real PII in demo seed data; use fictional family names
- DynamoDB tables not publicly readable
- Lambda Function URL: no auth for demo ease, but document that prod would add SigV4 or API key
- Bedrock: no user-provided content passed raw to model without sanitization wrapper
- No hardcoded AWS credentials — use IAM role on Lambda
