import { afterEach, describe, expect, it, vi } from "vitest";

describe("mcp-server entrypoints", () => {
  const originalArgv = process.argv.slice();
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.argv = originalArgv.slice();
    process.env = { ...originalEnv };
    vi.resetModules();
    vi.restoreAllMocks();
    vi.doUnmock("@hono/node-server");
    vi.doUnmock("hono/aws-lambda");
    vi.doUnmock("@aws-sdk/client-bedrock-runtime");
    vi.doUnmock("@aws-sdk/client-dynamodb");
    vi.doUnmock("@aws-sdk/lib-dynamodb");
  });

  it("starts index.ts in fixture mode and configured mode", async () => {
    const serveMock = vi.fn((_opts, cb?: (info: { port: number }) => void) => {
      cb?.({ port: 4001 });
    });
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);

    vi.doMock("@hono/node-server", () => ({ serve: serveMock }));
    vi.doMock("@aws-sdk/client-bedrock-runtime", () => ({
      BedrockRuntimeClient: vi.fn(),
      ConverseCommand: vi.fn(),
    }));
    vi.doMock("@aws-sdk/client-dynamodb", () => ({
      DynamoDBClient: vi.fn(),
    }));
    vi.doMock("@aws-sdk/lib-dynamodb", () => ({
      DynamoDBDocumentClient: { from: vi.fn(() => ({ send: vi.fn() })) },
      GetCommand: vi.fn(),
      PutCommand: vi.fn(),
      QueryCommand: vi.fn(),
      TransactWriteCommand: vi.fn(),
    }));

    process.argv = ["node", "index.js", "--fixtures"];
    process.env.PORT = "4001";
    await import("./index.js");
    expect(serveMock).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledWith(
      "MCP server listening on http://localhost:4001",
    );

    vi.resetModules();
    serveMock.mockClear();
    process.argv = ["node", "index.js"];
    delete process.env.PORT;
    process.env.KITHWEAL_TABLE_NAME = "KithWealHouseholdMissions";
    process.env.BEDROCK_MODEL_ID = "amazon.nova-lite-v1:0";
    await import("./index.js");
    expect(serveMock).toHaveBeenCalledTimes(1);

    vi.resetModules();
    serveMock.mockClear();
    delete process.env.KITHWEAL_TABLE_NAME;
    delete process.env.BEDROCK_MODEL_ID;
    await import("./index.js");
    expect(serveMock).toHaveBeenCalledTimes(1);
  });

  it("wires lambda.ts handler in fixture and configured modes", async () => {
    const handleMock = vi.fn(() => vi.fn());
    vi.doMock("hono/aws-lambda", () => ({ handle: handleMock }));
    vi.doMock("@aws-sdk/client-bedrock-runtime", () => ({
      BedrockRuntimeClient: vi.fn(),
      ConverseCommand: vi.fn(),
    }));
    vi.doMock("@aws-sdk/client-dynamodb", () => ({
      DynamoDBClient: vi.fn(),
    }));
    vi.doMock("@aws-sdk/lib-dynamodb", () => ({
      DynamoDBDocumentClient: { from: vi.fn(() => ({ send: vi.fn() })) },
      GetCommand: vi.fn(),
      PutCommand: vi.fn(),
      QueryCommand: vi.fn(),
      TransactWriteCommand: vi.fn(),
    }));

    process.env.ENABLE_FIXTURES = "true";
    await import("./lambda.js");
    expect(handleMock).toHaveBeenCalledTimes(1);

    vi.resetModules();
    handleMock.mockClear();
    process.env.ENABLE_FIXTURES = "false";
    process.env.KITHWEAL_TABLE_NAME = "KithWealHouseholdMissions";
    process.env.BEDROCK_MODEL_ID = "amazon.nova-lite-v1:0";
    await import("./lambda.js");
    expect(handleMock).toHaveBeenCalledTimes(1);

    vi.resetModules();
    handleMock.mockClear();
    delete process.env.KITHWEAL_TABLE_NAME;
    delete process.env.BEDROCK_MODEL_ID;
    await import("./lambda.js");
    expect(handleMock).toHaveBeenCalledTimes(1);
  });
});
