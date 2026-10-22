# KithWealAI — Repository and Project Structure Steering

## Monorepo Layout

```
KithWealAI/                          ← repo root
├── .kiro/
│   ├── steering/                    ← these docs
│   └── hooks/
├── packages/
│   ├── shared-contracts/            ← Zod schemas shared by server + UI
│   │   ├── src/
│   │   │   ├── schemas/
│   │   │   │   ├── covenant.ts
│   │   │   │   ├── mission.ts
│   │   │   │   ├── event.ts
│   │   │   │   ├── burden.ts
│   │   │   │   ├── replay.ts
│   │   │   │   └── mcp-response.ts
│   │   │   └── index.ts
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   ├── mcp-server/                  ← Alexa+ MCP server (Lambda)
│   │   ├── src/
│   │   │   ├── tools/
│   │   │   │   ├── covenant/
│   │   │   │   │   ├── createCovenant.ts
│   │   │   │   │   ├── getCovenant.ts
│   │   │   │   │   └── validateCovenant.ts
│   │   │   │   ├── mission/
│   │   │   │   │   ├── openMission.ts
│   │   │   │   │   ├── advanceMission.ts
│   │   │   │   │   ├── escalateMission.ts
│   │   │   │   │   └── closeMission.ts
│   │   │   │   ├── care/
│   │   │   │   │   ├── checkIn.ts
│   │   │   │   │   ├── remindMedication.ts
│   │   │   │   │   └── escalateCare.ts
│   │   │   │   ├── meal/
│   │   │   │   │   ├── proposeMealPlan.ts
│   │   │   │   │   ├── replanMeal.ts
│   │   │   │   │   └── recordMealDecision.ts
│   │   │   │   ├── burden/
│   │   │   │   │   ├── queryBurden.ts
│   │   │   │   │   └── suggestReassignment.ts
│   │   │   │   └── replay/
│   │   │   │       ├── recordEvent.ts
│   │   │   │       └── replayCounterfactual.ts
│   │   │   ├── engine/
│   │   │   │   ├── covenantEngine.ts    ← deterministic policy evaluator
│   │   │   │   ├── missionStateMachine.ts
│   │   │   │   ├── burdenBalancer.ts
│   │   │   │   └── replayEngine.ts
│   │   │   ├── gateway/
│   │   │   │   ├── bedrockGateway.ts   ← all Bedrock calls go here
│   │   │   │   └── dynamoRepository.ts ← all DynamoDB access goes here
│   │   │   ├── server.ts               ← MCP server bootstrap (Streamable HTTP)
│   │   │   └── lambda.ts               ← Lambda handler entry point
│   │   ├── tests/
│   │   │   ├── unit/
│   │   │   └── e2e/
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   └── simulator-ui/                ← Alexa+ experience simulator
│       ├── src/
│       │   ├── components/
│       │   │   ├── VoiceInput.tsx
│       │   │   ├── VoiceOutput.tsx
│       │   │   ├── MissionCard.tsx
│       │   │   ├── CovenantCard.tsx
│       │   │   ├── BurdenDashboard.tsx
│       │   │   ├── MealPlanCard.tsx
│       │   │   └── ReplayViewer.tsx
│       │   ├── hooks/
│       │   │   ├── useSpeechInput.ts
│       │   │   ├── useSpeechOutput.ts
│       │   │   └── useMcpClient.ts
│       │   ├── pages/
│       │   │   ├── Home.tsx
│       │   │   └── Replay.tsx
│       │   ├── App.tsx
│       │   └── main.tsx
│       ├── public/
│       ├── index.html
│       ├── vite.config.ts
│       ├── package.json
│       └── tsconfig.json
│
├── infra/                           ← AWS CDK or SAM IaC
│   ├── lib/
│   │   ├── dynamoStack.ts
│   │   ├── lambdaStack.ts
│   │   └── iamStack.ts
│   ├── bin/
│   │   └── app.ts
│   └── package.json
│
├── specs/                           ← Kiro spec files
│   ├── covenant-engine.md
│   ├── mission-state-machine.md
│   ├── care-dignity-mode.md
│   ├── meal-peace.md
│   ├── burden-balancing.md
│   └── counterfactual-replay.md
│
├── docs/
│   ├── architecture.md
│   ├── mcp-tool-catalog.md
│   ├── demo-script.md
│   └── feedback/                   ← mandatory product feedback per hackathon rules
│       ├── kiro-feedback.md
│       ├── bedrock-feedback.md
│       └── alexa-mcp-feedback.md
│
├── package.json                     ← workspace root (npm workspaces)
├── tsconfig.base.json
├── vitest.config.ts
└── README.md
```

---

## Companion OSS Repository

A **separate** public GitHub repository: `household-covenant-schema`

```
household-covenant-schema/
├── src/
│   ├── schemas/
│   │   ├── covenant.ts
│   │   ├── mission.ts
│   │   ├── event.ts
│   │   └── replay.ts
│   ├── validators/
│   │   ├── validateCovenantContract.ts
│   │   ├── validateMissionSequence.ts
│   │   ├── detectStaleVersion.ts
│   │   └── verifyReplayConsistency.ts
│   └── index.ts
├── tests/
│   ├── covenant.test.ts
│   ├── mission.test.ts
│   └── replay.test.ts
├── LICENSE                          ← MIT
├── package.json
├── tsconfig.json
└── README.md
```

This package is published to npm (or linked via GitHub Packages) and depended on by the main KithWealAI monorepo. This creates an auditable link between the two repositories for Open Source judging.

---

## Spec Files to Create (in Order)

Create these specs before implementing code:

1. `specs/covenant-engine.md` — covenant schema, versioning, validation rules
2. `specs/mission-state-machine.md` — all mission states, legal transitions, audit requirements
3. `specs/care-dignity-mode.md` — language rules, escalation chain, privacy constraints
4. `specs/meal-peace.md` — decision algorithm, pantry state model, burden integration
5. `specs/burden-balancing.md` — scoring model, window definition, assignment algorithm
6. `specs/counterfactual-replay.md` — event recording, replay algorithm, divergence detection

---

## Implementation Order

Given the deadline (Oct 23, 2026 12:00 PM PDT), implement in this order:

| Priority | Package | Reason |
|---|---|---|
| 1 | `shared-contracts` | Everything depends on this |
| 2 | `mcp-server` engine layer | Core product logic |
| 3 | `mcp-server` tools layer | Alexa+ integration surface |
| 4 | `simulator-ui` voice loop | Demo requires it |
| 5 | `infra` deploy to Lambda | Demo requires live endpoint |
| 6 | `household-covenant-schema` OSS package | Open Source mini-challenge |
| 7 | Demo seed data + walkthrough | Judging requirement |
| 8 | Product feedback docs | Mandatory for all tracks |

---

## Naming Conventions

- Files: `camelCase.ts` for modules, `PascalCase.tsx` for React components
- DynamoDB tables: `kithweal_` prefix + snake_case noun
- MCP tool names: `camelCase` verb-noun, e.g. `openMission`, `replanMeal`
- Zod schemas: `PascalCase` + `Schema` suffix, e.g. `CovenantSchema`
- Lambda handlers: single `handler` export per file
- Environment variables: `KITHWEAL_` prefix, SCREAMING_SNAKE_CASE
