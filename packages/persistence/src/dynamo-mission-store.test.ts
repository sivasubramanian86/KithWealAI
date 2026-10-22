import {
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  type DynamoDBDocumentClient,
} from "@aws-sdk/lib-dynamodb";
import { describe, expect, it, vi } from "vitest";
import type { Mission, MissionEvent } from "@kithweal/shared-contracts";
import { DynamoMissionStore } from "./dynamo-mission-store.js";

const mission: Mission = {
  missionId: "mission-1",
  familyId: "family-1",
  missionType: "kitchen-leak",
  state: "READY",
  version: 1,
  updatedAt: "2026-10-22T10:00:00.000Z",
};

const event: MissionEvent = {
  missionId: "mission-1",
  eventId: "event-1",
  requestId: "request-1",
  requestFingerprint: "fingerprint-1",
  eventType: "STATE_TRANSITION",
  fromState: "DRAFT",
  toState: "READY",
  fromVersion: 0,
  toVersion: 1,
  actor: "adult-1",
  timestamp: "2026-10-22T10:00:00.000Z",
  explanation: { code: "MISSION_READY", metadata: {} },
};

type Command = { input: Record<string, unknown> };

function createStore(handler: (command: Command) => Promise<unknown>) {
  const send = vi.fn(handler);
  return {
    store: new DynamoMissionStore(
      { send } as unknown as DynamoDBDocumentClient,
      "missions",
    ),
    send,
  };
}

function dynamoMission(value: Mission) {
  return {
    pk: `MISSION#${value.missionId}`,
    sk: "STATE",
    entityType: "Mission",
    gsiFamily: `FAMILY#${value.familyId}`,
    ...value,
  };
}

function dynamoEvent(value: MissionEvent) {
  return {
    pk: `MISSION#${value.missionId}`,
    sk: `REQUEST#${value.requestId}`,
    ...value,
  };
}

function cancelledTransaction() {
  return Object.assign(new Error("transaction cancelled"), {
    name: "TransactionCanceledException",
  });
}

describe("DynamoMissionStore", () => {
  it("creates a mission with a duplicate guard", async () => {
    const { store, send } = createStore(async () => ({}));

    await store.createMission(mission);

    const command = send.mock.calls[0]?.[0] as PutCommand;
    expect(command).toBeInstanceOf(PutCommand);
    expect(command.input.ConditionExpression).toBe("attribute_not_exists(pk)");
    expect(command.input.Item).toMatchObject({
      pk: "MISSION#mission-1",
      sk: "STATE",
      gsiFamily: "FAMILY#family-1",
      ...mission,
    });
  });

  it("returns committed when the transaction succeeds", async () => {
    const { store, send } = createStore(async () => ({}));

    await expect(store.commitTransition(0, mission, event)).resolves.toBe(
      "committed",
    );
    const command = send.mock.calls[0]?.[0] as TransactWriteCommand;
    expect(command).toBeInstanceOf(TransactWriteCommand);
    expect(command.input.TransactItems).toHaveLength(2);
    expect(command.input.TransactItems?.[0]?.Put?.ConditionExpression).toBe(
      "version = :expected",
    );
    expect(
      command.input.TransactItems?.[1]?.Put?.ConditionExpression,
    ).toContain("attribute_not_exists(pk)");
  });

  it("returns duplicate when the request event already exists", async () => {
    const { store } = createStore(async (command) => {
      if (command instanceof TransactWriteCommand) throw cancelledTransaction();
      if (command instanceof GetCommand) return { Item: dynamoEvent(event) };
      throw new Error("unexpected command");
    });

    await expect(store.commitTransition(0, mission, event)).resolves.toBe(
      "duplicate",
    );
  });

  it("returns version-conflict when the stored mission advanced", async () => {
    const latest = { ...mission, version: 2 };
    const { store } = createStore(async (command) => {
      if (command instanceof TransactWriteCommand) throw cancelledTransaction();
      if (command instanceof GetCommand) {
        return command.input.Key &&
          (command.input.Key as { sk?: string }).sk === "STATE"
          ? { Item: dynamoMission(latest) }
          : {};
      }
      throw new Error("unexpected command");
    });

    await expect(store.commitTransition(1, mission, event)).resolves.toBe(
      "version-conflict",
    );
  });

  it("paginates family missions and returns only schema-valid active rows", async () => {
    const firstKey = { pk: "MISSION#cursor", sk: "STATE" };
    const { store, send } = createStore(async (command) => {
      if (!(command instanceof QueryCommand))
        throw new Error("unexpected command");
      if (send.mock.calls.length === 1) {
        return {
          Items: [
            dynamoMission(mission),
            { entityType: "Mission", state: "INVALID" },
          ],
          LastEvaluatedKey: firstKey,
        };
      }
      return {
        Items: [
          dynamoMission({
            ...mission,
            missionId: "mission-2",
            state: "ACTIVE",
          }),
        ],
      };
    });

    await expect(store.listActiveMissions("family-1")).resolves.toEqual([
      mission,
      { ...mission, missionId: "mission-2", state: "ACTIVE" },
    ]);
    const secondQuery = send.mock.calls[1]?.[0] as QueryCommand;
    expect(secondQuery.input.ExclusiveStartKey).toEqual(firstKey);
  });
});
