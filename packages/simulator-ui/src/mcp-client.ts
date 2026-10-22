const protocolVersion = "2025-11-25";
let nextRequestId = 0;
let connection: Promise<void> | null = null;

type JsonRpcMessage = {
  id?: number;
  result?: unknown;
  error?: { message?: string };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseMessages(body: string, contentType: string): JsonRpcMessage[] {
  if (!contentType.includes("text/event-stream")) {
    return [JSON.parse(body) as JsonRpcMessage];
  }
  return body.split(/\r?\n\r?\n/).flatMap((event) => {
    const data = event
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .join("\n");
    if (!data) return [];
    try {
      return [JSON.parse(data) as JsonRpcMessage];
    } catch {
      return [];
    }
  });
}

async function request(
  method: string,
  params?: Record<string, unknown>,
  notification = false,
): Promise<unknown> {
  const id = notification ? undefined : ++nextRequestId;
  const endpoint =
    (import.meta as { env?: { VITE_MCP_URL?: string } }).env?.VITE_MCP_URL ??
    "/mcp";
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
      "mcp-protocol-version": protocolVersion,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      ...(id === undefined ? {} : { id }),
      method,
      ...(params === undefined ? {} : { params }),
    }),
  });
  if (notification && response.status === 202) return null;
  if (!response.ok) throw new Error(`MCP_HTTP_${response.status}`);
  const messages = parseMessages(
    await response.text(),
    response.headers.get("content-type") ?? "",
  );
  const message = messages.find((entry) => entry.id === id) ?? messages.at(-1);
  if (!message || message.error) {
    throw new Error(message?.error?.message ?? "MCP_RESPONSE_MISSING");
  }
  return message.result;
}

async function initialize(): Promise<void> {
  await request("initialize", {
    protocolVersion,
    capabilities: {},
    clientInfo: { name: "kithweal-independent-simulator", version: "0.1.0" },
  });
  await request("notifications/initialized", undefined, true);
  const result = (await request("tools/list", {})) as {
    tools?: Array<{ name?: string }>;
  };
  if (!result.tools?.some((tool) => tool.name === "triage_kitchen_leak")) {
    throw new Error("MCP_TOOLS_UNAVAILABLE");
  }
}

export function connectMcp(): Promise<void> {
  connection ??= initialize().catch((error: unknown) => {
    connection = null;
    throw error;
  });
  return connection;
}

export async function callMcpTool(
  name: string,
  args: unknown,
): Promise<unknown> {
  await connectMcp();
  const result = await request("tools/call", {
    name,
    arguments: args,
  });
  if (isRecord(result) && isRecord(result.structuredContent)) {
    return result.structuredContent;
  }
  throw new Error("MCP_TOOL_RESULT_MISSING_STRUCTURED_CONTENT");
}
