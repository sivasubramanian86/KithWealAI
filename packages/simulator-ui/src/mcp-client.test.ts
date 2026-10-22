import { afterEach, describe, expect, it, vi } from "vitest";
import { callMcpTool } from "./mcp-client.js";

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
});
