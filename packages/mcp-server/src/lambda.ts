import { handle } from "hono/aws-lambda";
import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import {
  DynamoCovenantCompilationStore,
  DynamoMissionStore,
} from "@kithweal/persistence";
import { BedrockCovenantProposer } from "./bedrock-covenant-proposer.js";
import { createMcpApp } from "./app.js";
import { createFixtureDependencies } from "./fixtures/alexa-tools.js";

const fixtureMode = process.env.ENABLE_FIXTURES === "true";
const tableName = process.env.KITHWEAL_TABLE_NAME;
const modelId = process.env.BEDROCK_MODEL_ID;

const documentClient =
  !fixtureMode && tableName
    ? DynamoDBDocumentClient.from(new DynamoDBClient({}), {
        marshallOptions: { removeUndefinedValues: true },
      })
    : null;

const dependencies = fixtureMode
  ? createFixtureDependencies()
  : {
      covenantStore:
        documentClient && tableName
          ? new DynamoCovenantCompilationStore(documentClient, tableName)
          : null,
      missionStore:
        documentClient && tableName
          ? new DynamoMissionStore(documentClient, tableName)
          : null,
      proposer: modelId
        ? new BedrockCovenantProposer(new BedrockRuntimeClient({}), modelId)
        : null,
    };

const app = createMcpApp(dependencies, fixtureMode ? "fixture" : "configured");

export const handler = handle(app);
