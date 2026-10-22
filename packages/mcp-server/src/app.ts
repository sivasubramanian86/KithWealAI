import {
  createMcpHandler,
  McpServer,
  type CallToolResult,
} from "@modelcontextprotocol/server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { alexaToolContracts, type AlexaToolName } from "./tool-contracts.js";
import {
  runAlexaTool,
  toMcpToolResult,
  type AlexaToolDependencies,
} from "./tool-handlers.js";

export function createMcpApp(
  dependencies: AlexaToolDependencies,
  mode: "fixture" | "configured" = "configured",
) {
  const app = new Hono();
  app.use(
    "*",
    cors({
      origin: "*",
      allowHeaders: ["Content-Type", "Accept", "mcp-protocol-version"],
      allowMethods: ["GET", "POST", "OPTIONS"],
      exposeHeaders: ["Content-Type", "mcp-protocol-version"],
    }),
  );
  const mcpHandler = createMcpHandler(() => {
    const server = new McpServer({
      name: "kithwealai-covenant-engine",
      version: "0.1.0",
    });
    const register = (name: AlexaToolName) => {
      const tool = alexaToolContracts[name];
      server.registerTool(
        name,
        {
          description: tool.description,
          inputSchema: tool.input,
          outputSchema: tool.output,
          annotations: tool.annotations,
        },
        async (input: unknown): Promise<CallToolResult> => {
          const result = await runAlexaTool(name, input, dependencies);
          return toMcpToolResult(result);
        },
      );
    };
    register("create_covenant");
    register("get_active_missions");
    register("triage_kitchen_leak");
    register("confirm_medication_taken");
    register("evaluate_escalation");
    register("replan_family_meal");
    register("replay_covenant_scenario");
    return server;
  });

  app.get("/healthz", (context) => context.json({ status: "ok", mode }));
  app.get("/readyz", (context) => context.json({ status: "ready" }));
  app.all("/mcp", (context) => mcpHandler.fetch(context.req.raw));
  return app;
}
