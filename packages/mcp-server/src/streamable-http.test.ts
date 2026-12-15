import { describe, expect, it } from "vitest";
import { createMcpApp } from "./app.js";
import {
  createFixtureDependencies,
  toolInputFixtures,
} from "./fixtures/alexa-tools.js";
import { alexaToolContracts, type AlexaToolName } from "./tool-contracts.js";

const protocolVersion = "2025-11-25";
let requestId = 0;

function mcpPost(app: ReturnType<typeof createMcpApp>, message: unknown) {
  return app.request("/mcp", {
    method: "POST",
    headers: {
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
      "mcp-protocol-version": protocolVersion,
    },
    body: JSON.stringify(message),
  });
}

async function readMessages(
  response: Response,
): Promise<Array<Record<string, unknown>>> {
  const body = await response.text();
  if (!response.headers.get("content-type")?.includes("text/event-stream")) {
    return [JSON.parse(body) as Record<string, unknown>];
  }
  return body.split(/\r?\n\r?\n/).flatMap((event) => {
    const data = event
      .split(/\r?\n/)
      .find((line) => line.startsWith("data:"))
      ?.slice(5)
      .trim();
    return data ? [JSON.parse(data) as Record<string, unknown>] : [];
  });
}

async function callTool(
  app: ReturnType<typeof createMcpApp>,
  name: AlexaToolName,
  args: unknown,
) {
  const id = ++requestId;
  const response = await mcpPost(app, {
    jsonrpc: "2.0",
    id,
    method: "tools/call",
    params: { name, arguments: args },
  });
  expect(response.status).toBe(200);
  const message = (await readMessages(response)).find(
    (entry) => entry.id === id,
  );
  expect(message).toBeDefined();
  return message?.result as Record<string, unknown>;
}

describe("Streamable HTTP MCP app", () => {
  it("answers health and negotiates MCP protocol 2025-11-25", async () => {
    const configuredApp = createMcpApp(createFixtureDependencies());
    const configuredHealth = await configuredApp.request("/healthz");
    expect(await configuredHealth.json()).toEqual({
      status: "ok",
      mode: "configured",
    });
    const ready = await configuredApp.request("/readyz");
    expect(ready.status).toBe(200);
    expect(await ready.json()).toEqual({ status: "ready" });

    const app = createMcpApp(createFixtureDependencies(), "fixture");
    const health = await app.request("/healthz");
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: "ok", mode: "fixture" });

    const response = await mcpPost(app, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion,
        capabilities: {},
        clientInfo: { name: "contract-test", version: "1.0.0" },
      },
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain(protocolVersion);
    const initialized = await mcpPost(app, {
      jsonrpc: "2.0",
      method: "notifications/initialized",
    });
    expect(initialized.status).toBe(202);
  });

  it("lists all requested tools through Streamable HTTP", async () => {
    const app = createMcpApp(createFixtureDependencies(), "fixture");
    const response = await mcpPost(app, {
      jsonrpc: "2.0",
      id: ++requestId,
      method: "tools/list",
      params: {},
    });
    const messages = await readMessages(response);
    expect(response.status).toBe(200);
    const result = messages[0]?.result as { tools: Array<{ name: string }> };
    expect(result.tools.map((tool) => tool.name).sort()).toEqual(
      Object.keys(alexaToolContracts).sort(),
    );
  });

  it.each(Object.keys(alexaToolContracts) as AlexaToolName[])(
    "%s passes its output contract over MCP tools/call",
    async (name) => {
      const app = createMcpApp(createFixtureDependencies(), "fixture");
      const result = await callTool(app, name, toolInputFixtures[name]);
      expect(result.structuredContent).toBeDefined();
      alexaToolContracts[name].output.parse(result.structuredContent);
    },
  );

  it("replays a mission through MCP without changing the live mission", async () => {
    const dependencies = createFixtureDependencies();
    const app = createMcpApp(dependencies, "fixture");
    const triage = await callTool(app, "triage_kitchen_leak", {
      ...toolInputFixtures.triage_kitchen_leak,
      missionId: "replay-flow-mission",
      requestId: "replay-flow-request",
    });
    expect(triage.structuredContent).toMatchObject({
      data: { result: { mission: { state: "READY" } } },
    });
    const beforeReplay = await dependencies.missionStore?.getMission(
      "replay-flow-mission",
    );

    const replay = await callTool(app, "replay_covenant_scenario", {
      familyId: "family-1",
      missionId: "replay-flow-mission",
      alternatePath: { "replay-flow-request": "CANCELLED" },
    });
    expect(replay.structuredContent).toMatchObject({
      data: {
        result: { originalState: "READY", replayedState: "CANCELLED" },
      },
    });
    expect(
      await dependencies.missionStore?.getMission("replay-flow-mission"),
    ).toEqual(beforeReplay);
  });
});
