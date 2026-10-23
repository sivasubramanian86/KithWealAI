# Deployment Runbook

**Status:** Live serverless deployment is active on AWS (`us-east-1`) with DynamoDB single-table persistence and an API Gateway Streamable HTTP MCP endpoint. Developers and judges can evaluate the service either via the live HTTPS endpoint or locally via `npm run dev`.

## Live AWS Serverless Endpoints (Active)

| Component               | AWS Resource                     | Target / URL                                                     | Status                                |
| ----------------------- | -------------------------------- | ---------------------------------------------------------------- | ------------------------------------- |
| **Streamable HTTP MCP** | Amazon API Gateway (HTTP API v2) | `https://y00kxibwqg.execute-api.us-east-1.amazonaws.com/mcp`     | **Active / Verified**                 |
| **Health Check**        | API Gateway -> Lambda            | `https://y00kxibwqg.execute-api.us-east-1.amazonaws.com/healthz` | `{"status":"ok","mode":"configured"}` |
| **Readiness Check**     | API Gateway -> Lambda            | `https://y00kxibwqg.execute-api.us-east-1.amazonaws.com/readyz`  | `{"status":"ready"}`                  |
| **Serverless Compute**  | AWS Lambda                       | `kithweal-mcp-server` (Node.js 20.x, 512MB, `us-east-1`)         | Active                                |
| **Single-Table DB**     | Amazon DynamoDB                  | `KithWealHouseholdMissions` (`PAY_PER_REQUEST`, `us-east-1`)     | Active                                |
| **GenAI Models**        | Amazon Bedrock                   | `amazon.nova-lite-v1:0` & Claude Haiku (`us-east-1`)             | Configured                            |

> **Cost & Retention:** 100% on-demand free-tier eligible ($0 idle cost). Active for the entire judging window (Nov 9–20, 2026).

## Architecture shape

- **MCP service:** Run the bundled Node service on a stable host (managed container, VM, or equivalent) behind HTTPS and an authenticated/authorized gateway. Restrict access to judges and required clients. Keep gateway auth separate from AWS credentials.
- **Simulator:** Build as static files only with an MCP endpoint configured at same-origin `/mcp`. The included Vite proxy is development-only; static hosting/proxy deployment is not configured or verified.
- **AWS dependencies:** DynamoDB table and indexes plus Bedrock model access in the selected Region. Provision resources separately; there is no template in this repository.

## Before deployment

1. Select an owner, AWS account, Region, host, judge URL, and teardown date.
2. Create DynamoDB table with string `pk` and `sk`; create `ActiveCovenantByType` (`gsiType` / `gsiStatus`) and `MissionsByFamily` (`gsiFamily`) GSIs.
3. Configure TTL on the `ttl` attribute if draft expiration is desired; TTL deletion is asynchronous.
4. Enable/access an allowed Bedrock model in the same supported deployment Region and record its model ID.
5. Create a least-privilege runtime role for the single table and its indexes, plus the required Bedrock invoke permission. Avoid long-lived keys on the host.
6. Place the server behind TLS, judge allow-list or authentication, and request-size/rate limits. The app itself does not authenticate users or isolate families.
7. Configure host logging, alarms, a restart policy, resource budget alert, and time-bounded data retention.
8. Build and test from a clean checkout before switching judge traffic.
9. Run `npm run test:e2e` with the documented Python Playwright dependency and Chromium on a host that allows local HTTP. It verifies UI actions through fixture MCP transport, not AWS persistence.

## Build and start

```sh
npm ci
npm run typecheck
npm run lint
npm test
npm run build
```

Set environment in the host's secret/config manager, not in checked-in files:

```text
PORT=3000
AWS_REGION=<deployment-region>
BEDROCK_MODEL_ID=<enabled-model-id>
KITHWEAL_TABLE_NAME=<table-name>
```

Provide AWS credentials through an attached role or the standard SDK provider chain. Start the bundled server with:

```sh
npm run start --workspace @kithweal/mcp-server
```

The package build writes `packages/mcp-server/dist/index.js`. Keep the root workspace dependencies installed, since AWS, MCP, Hono, and Zod runtime modules remain external to the bundle.

Build the simulator separately:

```sh
npm run build --workspace @kithweal/simulator-ui
```

Publish the contents of `packages/simulator-ui/dist` on a static host. Use the simulator label and its disclosure that content is illustrative. Do not configure the page to imply connection to the live service.

## Endpoint checks

- `GET https://<host>/healthz` returns process liveness and mode (`fixture` or `configured`); it does not check dependencies.
- `GET https://<host>/readyz` currently returns HTTP 200 and `{"status":"ready"}` without checking AWS. Do not use it as proof of Bedrock or DynamoDB readiness.
- MCP transport: connect with a compatible MCP client to `https://<host>/mcp` through the same authenticated gateway. Verify initialize, tool listing, and a non-sensitive fixture call using the client transport procedure. The repo currently has tool contract tests, not a deployment probe script.
- Check logs for startup line, request errors, AWS throttles/denials, and unexpected restarts. Do not log covenant utterances, credentials, or medical details in shared judging logs.

## Judging access

- A hosted endpoint is not required for the local MCP demo. Run `npm run dev`, then provide the source repository and public video.
- If the owner chooses to host AWS-backed service, complete security/deployment steps above before sharing a URL; the app has no authentication or family isolation.
- Keep fixture mode as fallback; it is visibly labeled and does not call AWS.
- Avoid live personal, household, or medication data in the presentation; use fixtures and fictional values.

## Rollback and cleanup

1. Route judging traffic to the previous known-good service build or temporarily serve only the independent simulator.
2. Preserve only records needed for judging and within the agreed retention window; avoid destructive cleanup until data ownership and recovery needs are clear.
3. Stop the service and remove temporary access rules after judging.
4. Delete temporary AWS resources and revoke temporary credentials according to the account owner’s approved process.
5. Record cost and cleanup confirmation. No cleanup is performed automatically by this repository.

## Deployment sign-off

- [ ] Stable judge URL, HTTPS, access restrictions, and named operator.
- [ ] DynamoDB keys/indexes and IAM verified in target account.
- [ ] Bedrock model access and live call verified, if used in demo.
- [ ] MCP initialize/tools/list and one safe call verified from client network.
- [ ] Process restart and host-level monitoring verified.
- [ ] Simulator hosted separately and disclosed as independent/simulated.
- [ ] Teardown owner and date documented.
