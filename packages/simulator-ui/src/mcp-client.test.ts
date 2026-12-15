import { afterEach, describe, expect, it, vi } from "vitest";
import { callMcpTool, connectMcp } from "./mcp-client.js";

describe("simulator MCP client", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("initializes, lists tools, and invokes them over Streamable HTTP", async () => {
    const requests: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const request = JSON.parse(String(init.body)) as Record<
          string,
          unknown
        >;
        requests.push(request);
        const method = request.method;
        if (method === "notifications/initialized") {
          return new Response(null, { status: 202 });
        }
        const result =
          method === "tools/list"
            ? { tools: [{ name: "triage_kitchen_leak" }] }
            : method === "tools/call"
              ? {
                  structuredContent: {
                    voice: "The sample leak response is ready.",
                    data: { ok: true },
                  },
                }
              : { protocolVersion: "2025-11-25", serverInfo: { name: "test" } };
        const message = JSON.stringify({
          jsonrpc: "2.0",
          id: request.id,
          result,
        });
        const stream = method === "tools/call";
        return new Response(
          stream ? `event: message\ndata: ${message}\n\n` : message,
          {
            headers: {
              "content-type": stream ? "text/event-stream" : "application/json",
            },
          },
        );
      }),
    );

    await expect(
      callMcpTool("triage_kitchen_leak", { severity: "medium" }),
    ).resolves.toMatchObject({
      voice: "The sample leak response is ready.",
    });
    expect(requests.map((request) => request.method)).toEqual([
      "initialize",
      "notifications/initialized",
      "tools/list",
      "tools/call",
    ]);
    const init = requests[0] as { params: { protocolVersion: string } };
    expect(init.params.protocolVersion).toBe("2025-11-25");
    const call = requests[3] as { params: { name: string } };
    expect(call.params.name).toBe("triage_kitchen_leak");
  });

  it("handles HTTP errors, invalid SSE/JSON-RPC responses, missing tools, missing structuredContent, and reconnects after failure", async () => {
    vi.resetModules();
    const mod = await import("./mcp-client.js");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("server error", { status: 503 })),
    );
    await expect(mod.connectMcp()).rejects.toThrow("MCP_HTTP_503");

    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const req = JSON.parse(String(init.body)) as {
          id?: number;
          method: string;
        };
        if (req.method === "notifications/initialized") {
          return new Response(null, { status: 202 });
        }
        if (req.method === "initialize") {
          return new Response(
            "event: ping\n\ndata: not-json\n\ndata: " +
              JSON.stringify({ jsonrpc: "2.0", id: req.id, result: {} }) +
              "\n\n",
            { headers: { "content-type": "text/event-stream" } },
          );
        }
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: req.id,
            result: { tools: [] },
          }),
          { headers: { "content-type": "application/json" } },
        );
      }),
    );
    await expect(mod.connectMcp()).rejects.toThrow("MCP_TOOLS_UNAVAILABLE");

    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response("event: empty\n\n", {
            headers: { "content-type": "text/event-stream" },
          }),
      ),
    );
    await expect(mod.connectMcp()).rejects.toThrow("MCP_RESPONSE_MISSING");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: { get: () => null },
        text: async () =>
          JSON.stringify({
            jsonrpc: "2.0",
            error: { message: "CUSTOM_RPC_ERROR" },
          }),
      })),
    );
    await expect(mod.connectMcp()).rejects.toThrow("CUSTOM_RPC_ERROR");

    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const req = JSON.parse(String(init.body)) as {
          id?: number;
          method: string;
        };
        if (req.method === "notifications/initialized") {
          return new Response(null, { status: 202 });
        }
        if (req.method === "tools/list") {
          return new Response(
            JSON.stringify({
              jsonrpc: "2.0",
              id: req.id,
              result: { tools: [{ name: "triage_kitchen_leak" }] },
            }),
          );
        }
        if (req.method === "tools/call") {
          return new Response(
            JSON.stringify({ jsonrpc: "2.0", id: req.id, result: {} }),
          );
        }
        return new Response(
          JSON.stringify({ jsonrpc: "2.0", id: req.id, result: {} }),
        );
      }),
    );
    await expect(mod.callMcpTool("triage_kitchen_leak", {})).rejects.toThrow(
      "MCP_TOOL_RESULT_MISSING_STRUCTURED_CONTENT",
    );
    expect(connectMcp).toBeTypeOf("function");
  });
});
