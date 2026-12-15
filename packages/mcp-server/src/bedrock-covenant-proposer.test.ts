import {
  BedrockRuntimeClient,
  ConverseCommand,
} from "@aws-sdk/client-bedrock-runtime";
import { describe, expect, it, vi } from "vitest";
import { BedrockCovenantProposer } from "./bedrock-covenant-proposer.js";

describe("BedrockCovenantProposer", () => {
  it("parses JSON text responses from Bedrock Converse", async () => {
    const send = vi.fn<(command: unknown) => Promise<unknown>>(async () => ({
      output: {
        message: {
          content: [
            { text: JSON.stringify({ type: "meal", confidence: 0.9 }) },
          ],
        },
      },
    }));
    const proposer = new BedrockCovenantProposer(
      { send } as unknown as BedrockRuntimeClient,
      "amazon.nova-lite-v1:0",
    );

    await expect(proposer.propose("Plan dinner calmly")).resolves.toEqual({
      type: "meal",
      confidence: 0.9,
    });
    expect(send.mock.calls[0]?.[0]).toBeInstanceOf(ConverseCommand);
  });

  it("returns raw text when Bedrock output is not valid JSON", async () => {
    const send = vi.fn(async () => ({
      output: {
        message: {
          content: [{ text: "non-json-response" }],
        },
      },
    }));
    const proposer = new BedrockCovenantProposer(
      { send } as unknown as BedrockRuntimeClient,
      "amazon.nova-lite-v1:0",
    );

    await expect(proposer.propose("Plan dinner calmly")).resolves.toBe(
      "non-json-response",
    );
  });

  it("throws when Bedrock response contains no text block", async () => {
    const send = vi.fn(async () => ({ output: { message: {} } }));
    const proposer = new BedrockCovenantProposer(
      { send } as unknown as BedrockRuntimeClient,
      "amazon.nova-lite-v1:0",
    );

    await expect(proposer.propose("Plan dinner calmly")).rejects.toThrow(
      "BEDROCK_RESPONSE_MISSING_TEXT",
    );
  });
});
