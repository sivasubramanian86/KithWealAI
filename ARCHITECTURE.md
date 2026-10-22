# Architecture

## System boundary

The repository has two runnable applications:

1. An MCP service (`packages/mcp-server`) exposing a Streamable HTTP-compatible endpoint at `/mcp` plus `/healthz` and `/readyz`.
2. An independent React/Vite simulator (`packages/simulator-ui`) that acts as an MCP client to the local endpoint in fixture development mode.

Shared libraries hold schemas, deterministic policies, persistence adapters, and replay. AWS is optional at process startup but required for AWS-backed calls.

## Components

`packages/household-covenant-schema` is the MIT-licensed workspace companion for canonical covenant/mission schemas, legal transitions, and replay consistency. Shared contracts and policy/replay code consume it; public repository/release is still pending.

| Package            | Responsibility                                                                                                             | Runtime dependency                     |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `shared-contracts` | Zod schemas and persistence interfaces for covenants, missions, and meals.                                                 | None beyond Zod.                       |
| `policy-engine`    | Normalize and validate proposals; perform mission transitions, burden selection, escalation checks, and meal-path ranking. | Shared contracts.                      |
| `persistence`      | Read/write drafts and contracts; transact mission state and event writes; query family missions.                           | DynamoDB Document Client.              |
| `replay`           | Evaluate saved events and optional alternate states in memory.                                                             | Shared contracts and transition graph. |
| `mcp-server`       | Hono HTTP server, MCP tool registration and contracts, handler orchestration, Bedrock proposer, DynamoDB wiring.           | MCP server SDK, Hono, AWS SDK.         |
| `simulator-ui`     | Independent responsive demo scenes; browser client initializes, lists tools, and calls `/mcp` over Streamable HTTP.        | React and Vite.                        |

## Main flows

### Covenant draft

```mermaid
sequenceDiagram
  participant C as MCP client
  participant M as MCP server
  participant B as Bedrock Converse
  participant P as Deterministic validator
  participant D as DynamoDB
  C->>M: create_covenant(utterance, family, request ID)
  M->>B: propose structured fields (when configured)
  B-->>M: proposed fields
  M->>P: normalize, validate, compare active covenant
  P-->>M: validated draft or explicit rejection reasons
  M->>D: persist source draft and compiled draft result
  M-->>C: voice summary + structured evidence/explanation/UI payload
```

Bedrock proposes; deterministic code validates. A successful compilation remains a draft and is not activated by a household approval flow in this MVP. If no Bedrock model is configured, covenant creation cannot produce a structured proposal.

### Mission transition

The handler loads current mission/version and prior request event, validates explicit transition and completion/escalation gates, computes burden selection where requested, then asks DynamoDB to transactionally write the version-conditional mission and request event. A duplicate request returns the original event. A stale expected version returns a conflict. Each committed transition includes machine-readable explanation metadata.

### Meal plan

The caller supplies typed household context and a bounded list of meal options. Deterministic ranking removes dietary conflicts, scores quick-relief and eat-together paths against effort, timing, recent burden, repeated meals, and friction, then returns at most three choices with trade-offs. There is no recipe-generation model, pantry connector, or external food service.

### Replay

The service reads current mission and saved events, reconstructs an initial state, and calls the pure replay evaluator with the alternate path. Replay returns the comparison without writing mission state or events.

## Persistence layout

One DynamoDB table uses `pk`/`sk`:

- Covenant draft: `pk=FAMILY#<familyId>`, `sk=DRAFT#<draftId>` (one-day TTL).
- Compiled draft result: same partition, `sk=COMPILED#<draftId>`.
- Mission state: `pk=MISSION#<missionId>`, `sk=STATE`.
- Mission request event: same partition, `sk=REQUEST#<requestId>`.

GSIs:

- `ActiveCovenantByType`: `gsiType` partition, `gsiStatus` sort; active-covenant lookup filters family/type.
- `MissionsByFamily`: `gsiFamily` partition; active-mission query filters mission type and state.

No table creation or migration is included. Create the table and indexes outside the app. Apply access controls, backups, encryption, retention, and monitoring in the AWS environment.

## Contracts and response shape

Each tool has a Zod input schema, output schema, consumer-facing description, and MCP annotations. Responses contain:

- `voice`: short spoken-language summary.
- `data.result`: tool-specific result or safe failure reason.
- `data.explanation`: stable reason code plus structured metadata.
- `data.evidence`: stated, observed, inferred, covenant, or history references.
- `data.epistemicSummary`: facts by source and open questions.
- `data._ui`: compact and fullscreen view payloads.

The simulator renders tool responses for scenario actions; some evidence and burden display details remain illustrative.

The simulator E2E starts fixture mode and checks scenario actions through the browser MCP client over Streamable HTTP. It is not an AWS persistence test.

## Trust, safety, and privacy boundaries

- Natural-language input is treated as data for extraction; the proposer prompt forbids inventing facts and certain unsafe actions.
- Final covenant fields are parsed and validated deterministically. Invalid, conflicting, or ambiguous submissions are persisted as rejected drafts where persistence is available.
- Medication completion requires an explicit `confirmed: true` tool input and expected mission version. The UI demo is illustrative only.
- Replay reads event history and does not mutate live mission state.
- Tool response voice copy avoids developer jargon. Structured result fields remain protocol data, not conversational claims.
- No authentication or tenant authorization layer is implemented in this repository. Do not expose the server publicly without placing it behind an authenticated, authorized gateway and restricting AWS permissions.

## Operational endpoints and configuration

- `GET /healthz`: process liveness and mode (`fixture` or `configured`).
- `GET /readyz`: currently a static readiness response; it does not probe Bedrock or DynamoDB.
- `POST`/MCP transport requests `/mcp`: MCP handler; protocol methods and transport behavior are provided by the installed MCP SDK.
- `PORT` defaults to `3000`.
- `KITHWEAL_TABLE_NAME`, `BEDROCK_MODEL_ID`, `AWS_REGION`, and credentials configure AWS access. AWS SDK standard credential resolution is used.

## Deliberate MVP limits

- No Alexa skill, Alexa+ deployment, certification, or device surface.
- No AWS Lambda adapter or Function URL configuration; current service entrypoint is Node HTTP and must sit behind an authenticated gateway for remote use.
- Simulator uses fixture-backed local MCP in demo mode; it does not call Bedrock or DynamoDB in that mode.
- No household account, identity, consent, or activation workflow.
- No infrastructure-as-code, schema migration, auth gateway, dashboards, or integration-test environment.
- No live device ingestion, Ring, Fire TV, provider marketplace, multilingual UI, or personalization profiles.
