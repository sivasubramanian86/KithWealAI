import {
  GetCommand,
  QueryCommand,
  TransactWriteCommand,
  type DynamoDBDocumentClient,
} from "@aws-sdk/lib-dynamodb";
import { describe, expect, it, vi } from "vitest";
import type {
  CovenantContract,
  CovenantDraft,
} from "@kithweal/shared-contracts";
import { DynamoCovenantCompilationStore } from "./dynamo-covenant-store.js";

const contract: CovenantContract = {
  familyId: "family-1",
  covenantId: "cov-1",
  version: 1,
  type: "meal",
  boundRoles: ["parent"],
  trigger: { code: "LATE_ARRIVAL", params: {} },
  boundary: {
    autonomousActions: ["SHOW_CHECKLIST"],
    confirmationRequiredActions: ["NOTIFY_ROLE"],
  },
  sensitivity: "low",
  escalationPath: [],
  completionSemantics: "explicit-confirmation-required",
  ambiguityPolicy: "hold-and-retry",
  exceptions: [],
  rules: [
    {
      ruleId: "rule-1",
      description: "Re-plan dinner calmly",
      condition: { code: "LATE_ARRIVAL", params: {} },
    },
  ],
  activatedBy: "parent",
  createdAt: "2026-10-22T10:00:00.000Z",
  status: "active",
};

const draft: CovenantDraft = {
  familyId: "family-1",
  draftId: "draft-1",
  sourceUtterance: "Re-plan dinner calmly when delayed.",
  compiledAt: "2026-10-22T10:00:00.000Z",
  compiledBy: "bedrock",
  proposal: null,
  validationErrors: [],
};

type Command = { input: Record<string, unknown> };

function createStore(handler: (command: Command) => Promise<unknown>) {
  const send = vi.fn(handler);
  return {
    store: new DynamoCovenantCompilationStore(
      { send } as unknown as DynamoDBDocumentClient,
      "covenants",
    ),
    send,
  };
}

describe("DynamoCovenantCompilationStore", () => {
  it("requires a non-empty table name", () => {
    expect(
      () =>
        new DynamoCovenantCompilationStore(
          { send: vi.fn() } as unknown as DynamoDBDocumentClient,
          "",
        ),
    ).toThrow("KITHWEAL_TABLE_NAME is required");
  });

  it("queries active covenants across pages, validates schema, and handles absent rows", async () => {
    const cursor = { pk: "page-2" };
    const { store, send } = createStore(async (command) => {
      if (!(command instanceof QueryCommand)) {
        throw new Error("unexpected command");
      }
      if (send.mock.calls.length === 1) {
        return {
          Items: [
            {
              pk: "FAMILY#other",
              sk: "COVENANT#1",
              familyId: "other",
              type: "meal",
              status: "active",
            },
          ],
          LastEvaluatedKey: cursor,
        };
      }
      return {
        Items: [
          {
            pk: "FAMILY#family-1",
            sk: "COVENANT#1",
            entityType: "CovenantContract",
            gsiType: "COVENANT#meal",
            gsiStatus: "active",
            ttl: 12345,
            ...contract,
          },
        ],
      };
    });

    await expect(store.getActiveCovenant("family-1", "meal")).resolves.toEqual(
      contract,
    );
    expect(
      (send.mock.calls[1]?.[0] as QueryCommand).input.ExclusiveStartKey,
    ).toEqual(cursor);

    const empty = createStore(async () => ({}));
    await expect(
      empty.store.getActiveCovenant("family-1", "meal"),
    ).resolves.toBeNull();

    const invalid = createStore(async () => ({
      Items: [{ familyId: "family-1", type: "meal", status: "active" }],
    }));
    await expect(
      invalid.store.getActiveCovenant("family-1", "meal"),
    ).rejects.toThrow("ACTIVE_COVENANT_INVALID");
  });

  it("loads draft-only and compiled covenant records", async () => {
    const missing = createStore(async () => ({}));
    await expect(
      missing.store.getCompilation("family-1", "draft-1"),
    ).resolves.toBeNull();

    const draftOnly = createStore(async (command) => {
      const sk = (command.input.Key as { sk: string }).sk;
      if (sk === "DRAFT#draft-1") {
        return {
          Item: {
            pk: "FAMILY#family-1",
            sk,
            entityType: "CovenantDraft",
            ttl: 1,
            ...draft,
          },
        };
      }
      return {};
    });
    await expect(
      draftOnly.store.getCompilation("family-1", "draft-1"),
    ).resolves.toEqual({ draft, contract: null });

    const withContract = createStore(async (command) => {
      if (!(command instanceof GetCommand)) throw new Error("unexpected");
      const sk = (command.input.Key as { sk: string }).sk;
      if (sk === "DRAFT#draft-1") {
        return {
          Item: {
            pk: "FAMILY#family-1",
            sk,
            entityType: "CovenantDraft",
            ttl: 1,
            ...draft,
          },
        };
      }
      return {
        Item: {
          pk: "FAMILY#family-1",
          sk,
          entityType: "CompiledCovenantDraft",
          draftId: draft.draftId,
          ...contract,
        },
      };
    });
    await expect(
      withContract.store.getCompilation("family-1", "draft-1"),
    ).resolves.toEqual({ draft, contract });
  });

  it("persists draft alone or draft plus compiled contract atomically", async () => {
    const { store, send } = createStore(async () => ({}));

    await store.saveCompilation(draft, null);
    const firstTx = send.mock.calls[0]?.[0] as TransactWriteCommand;
    expect(firstTx).toBeInstanceOf(TransactWriteCommand);
    expect(firstTx.input.TransactItems).toHaveLength(1);

    await store.saveCompilation(draft, contract);
    const secondTx = send.mock.calls[1]?.[0] as TransactWriteCommand;
    expect(secondTx.input.TransactItems).toHaveLength(2);
    expect(
      secondTx.input.TransactItems?.[1]?.Put?.ConditionExpression,
    ).toContain("attribute_not_exists(sk)");
  });
});
