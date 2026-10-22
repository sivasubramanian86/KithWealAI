import {
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  type DynamoDBDocumentClient,
  type QueryCommandInput,
} from "@aws-sdk/lib-dynamodb";
import {
  MissionEventSchema,
  MissionSchema,
  type Mission,
  type MissionEvent,
  type MissionStore,
} from "@kithweal/shared-contracts";

export class DynamoMissionStore implements MissionStore {
  constructor(
    private readonly client: DynamoDBDocumentClient,
    private readonly tableName: string,
  ) {}

  async createMission(mission: Mission): Promise<void> {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          pk: `MISSION#${mission.missionId}`,
          sk: "STATE",
          entityType: "Mission",
          gsiFamily: `FAMILY#${mission.familyId}`,
          ...mission,
        },
        ConditionExpression: "attribute_not_exists(pk)",
      }),
    );
  }

  async getMission(missionId: string): Promise<Mission | null> {
    const result = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { pk: `MISSION#${missionId}`, sk: "STATE" },
        ConsistentRead: true,
      }),
    );
    if (!result.Item) return null;
    const item = Object.fromEntries(
      Object.entries(result.Item).filter(
        ([key]) => !["pk", "sk", "entityType", "gsiFamily"].includes(key),
      ),
    );
    return MissionSchema.parse(item);
  }

  async getEventByRequestId(
    missionId: string,
    requestId: string,
  ): Promise<MissionEvent | null> {
    const result = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          pk: `MISSION#${missionId}`,
          sk: `REQUEST#${requestId}`,
        },
        ConsistentRead: true,
      }),
    );
    if (!result.Item) return null;
    const item = Object.fromEntries(
      Object.entries(result.Item).filter(
        ([key]) => key !== "pk" && key !== "sk",
      ),
    );
    return MissionEventSchema.parse(item);
  }

  async listActiveMissions(familyId: string): Promise<Mission[]> {
    const missions: Mission[] = [];
    let cursor: QueryCommandInput["ExclusiveStartKey"];
    do {
      const result = await this.client.send(
        new QueryCommand({
          TableName: this.tableName,
          IndexName: "MissionsByFamily",
          KeyConditionExpression: "gsiFamily = :family",
          FilterExpression:
            "entityType = :mission AND #state IN (:ready, :active, :waiting, :pending, :escalated, :blocked)",
          ExpressionAttributeNames: { "#state": "state" },
          ExpressionAttributeValues: {
            ":family": `FAMILY#${familyId}`,
            ":mission": "Mission",
            ":ready": "READY",
            ":active": "ACTIVE",
            ":waiting": "WAITING_FOR_CONFIRMATION",
            ":pending": "ESCALATION_PENDING",
            ":escalated": "ESCALATED",
            ":blocked": "BLOCKED",
          },
          ExclusiveStartKey: cursor,
        }),
      );
      for (const item of result.Items ?? []) {
        const parsed = MissionSchema.safeParse({
          missionId: item.missionId,
          familyId: item.familyId,
          missionType: item.missionType,
          state: item.state,
          version: item.version,
          assignedTo: item.assignedTo,
          burdenScore: item.burdenScore,
          updatedAt: item.updatedAt,
        });
        if (parsed.success) missions.push(parsed.data);
      }
      cursor = result.LastEvaluatedKey;
    } while (cursor);
    return missions;
  }

  async listMissionEvents(missionId: string): Promise<MissionEvent[]> {
    const events: MissionEvent[] = [];
    let cursor: QueryCommandInput["ExclusiveStartKey"];
    do {
      const result = await this.client.send(
        new QueryCommand({
          TableName: this.tableName,
          KeyConditionExpression: "pk = :mission AND begins_with(sk, :request)",
          ExpressionAttributeValues: {
            ":mission": `MISSION#${missionId}`,
            ":request": "REQUEST#",
          },
          ScanIndexForward: true,
          ConsistentRead: true,
          ExclusiveStartKey: cursor,
        }),
      );
      for (const item of result.Items ?? []) {
        const parsed = MissionEventSchema.safeParse({
          missionId: item.missionId,
          eventId: item.eventId,
          requestId: item.requestId,
          requestFingerprint: item.requestFingerprint,
          eventType: item.eventType,
          fromState: item.fromState,
          toState: item.toState,
          fromVersion: item.fromVersion,
          toVersion: item.toVersion,
          actor: item.actor,
          timestamp: item.timestamp,
          explanation: item.explanation,
        });
        if (parsed.success) events.push(parsed.data);
      }
      cursor = result.LastEvaluatedKey;
    } while (cursor);
    return events.sort((a, b) => a.fromVersion - b.fromVersion);
  }

  async commitTransition(
    expectedVersion: number,
    mission: Mission,
    event: MissionEvent,
  ): Promise<"committed" | "duplicate" | "version-conflict"> {
    try {
      await this.client.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Put: {
                TableName: this.tableName,
                Item: {
                  pk: `MISSION#${mission.missionId}`,
                  sk: "STATE",
                  entityType: "Mission",
                  gsiFamily: `FAMILY#${mission.familyId}`,
                  ...mission,
                },
                ConditionExpression: "version = :expected",
                ExpressionAttributeValues: { ":expected": expectedVersion },
              },
            },
            {
              Put: {
                TableName: this.tableName,
                Item: {
                  pk: `MISSION#${mission.missionId}`,
                  sk: `REQUEST#${event.requestId}`,
                  ...event,
                },
                ConditionExpression:
                  "attribute_not_exists(pk) AND attribute_not_exists(sk)",
              },
            },
          ],
        }),
      );
      return "committed";
    } catch (error) {
      if (await this.getEventByRequestId(mission.missionId, event.requestId)) {
        return "duplicate";
      }
      if (
        error instanceof Error &&
        error.name !== "TransactionCanceledException" &&
        error.name !== "ConditionalCheckFailedException"
      )
        throw error;
      const latest = await this.getMission(mission.missionId);
      if (latest && latest.version !== expectedVersion)
        return "version-conflict";
      throw new Error("MISSION_TRANSITION_TRANSACTION_CANCELLED", {
        cause: error,
      });
    }
  }
}
