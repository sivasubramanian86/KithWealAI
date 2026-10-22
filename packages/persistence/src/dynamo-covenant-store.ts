import {
  GetCommand,
  QueryCommand,
  TransactWriteCommand,
  type DynamoDBDocumentClient,
  type QueryCommandInput,
} from "@aws-sdk/lib-dynamodb";
import {
  CovenantContractSchema,
  CovenantDraftSchema,
  type CovenantCompilationStore,
  type CovenantContract,
  type CovenantDraft,
  type CovenantType,
} from "@kithweal/shared-contracts";

interface DynamoItem extends Record<string, unknown> {
  familyId?: string;
  type?: string;
  status?: string;
}

type DynamoValue =
  | string
  | number
  | boolean
  | null
  | DynamoValue[]
  | { [key: string]: DynamoValue };

export class DynamoCovenantCompilationStore implements CovenantCompilationStore {
  constructor(
    private readonly client: DynamoDBDocumentClient,
    private readonly tableName: string,
  ) {
    if (!tableName) throw new Error("KITHWEAL_TABLE_NAME is required");
  }

  async getActiveCovenant(
    familyId: string,
    type: CovenantType,
  ): Promise<CovenantContract | null> {
    let cursor: QueryCommandInput["ExclusiveStartKey"];
    do {
      const result = await this.client.send(
        new QueryCommand({
          TableName: this.tableName,
          IndexName: "ActiveCovenantByType",
          KeyConditionExpression: "gsiType = :type AND gsiStatus = :active",
          FilterExpression: "familyId = :familyId",
          ExpressionAttributeValues: {
            ":type": `COVENANT#${type}`,
            ":active": "active",
            ":familyId": familyId,
          },
          ExclusiveStartKey: cursor,
        }),
      );
      const item = (result.Items as DynamoItem[] | undefined)?.find(
        (candidate) =>
          candidate.familyId === familyId &&
          candidate.type === type &&
          candidate.status === "active",
      );
      if (item) {
        const contractItem = Object.fromEntries(
          Object.entries(item).filter(
            ([key]) =>
              ![
                "pk",
                "sk",
                "entityType",
                "gsiType",
                "gsiStatus",
                "ttl",
              ].includes(key),
          ),
        );
        const parsed = CovenantContractSchema.safeParse(contractItem);
        if (!parsed.success) throw new Error("ACTIVE_COVENANT_INVALID");
        return parsed.data;
      }
      cursor = result.LastEvaluatedKey;
    } while (cursor);
    return null;
  }

  async getCompilation(familyId: string, draftId: string) {
    const result = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { pk: `FAMILY#${familyId}`, sk: `DRAFT#${draftId}` },
        ConsistentRead: true,
      }),
    );
    if (!result.Item) return null;
    const draftData = Object.fromEntries(
      Object.entries(result.Item).filter(
        ([key]) => !["pk", "sk", "entityType", "ttl"].includes(key),
      ),
    );
    const draft = CovenantDraftSchema.parse(draftData);
    const contractResult = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { pk: `FAMILY#${familyId}`, sk: `COMPILED#${draftId}` },
        ConsistentRead: true,
      }),
    );
    let contract: CovenantContract | null = null;
    if (contractResult.Item) {
      const contractData = Object.fromEntries(
        Object.entries(contractResult.Item).filter(
          ([key]) => !["pk", "sk", "entityType", "draftId"].includes(key),
        ),
      );
      contract = CovenantContractSchema.parse(contractData);
    }
    return { draft, contract };
  }

  async saveCompilation(
    draft: CovenantDraft,
    contract: CovenantContract | null,
  ): Promise<void> {
    const pk = `FAMILY#${draft.familyId}`;
    const items: Array<Record<string, DynamoValue>> = [
      {
        pk,
        sk: `DRAFT#${draft.draftId}`,
        entityType: "CovenantDraft",
        ...JSON.parse(JSON.stringify(draft)),
        ttl: Math.floor(Date.parse(draft.compiledAt) / 1000) + 86_400,
      } as Record<string, DynamoValue>,
    ];
    if (contract) {
      items.push(
        JSON.parse(
          JSON.stringify({
            pk,
            sk: `COMPILED#${draft.draftId}`,
            entityType: "CompiledCovenantDraft",
            ...contract,
            draftId: draft.draftId,
          }),
        ) as Record<string, DynamoValue>,
      );
    }

    await this.client.send(
      new TransactWriteCommand({
        TransactItems: items.map((Item) => ({
          Put: {
            TableName: this.tableName,
            Item,
            ConditionExpression:
              "attribute_not_exists(pk) AND attribute_not_exists(sk)",
          },
        })),
      }),
    );
  }
}
