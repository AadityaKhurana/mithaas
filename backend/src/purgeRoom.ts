import { ApiGatewayManagementApiClient, DeleteConnectionCommand, GoneException } from "@aws-sdk/client-apigatewaymanagementapi";
import { ConditionalCheckFailedException } from "@aws-sdk/client-dynamodb";
import { DeleteCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import type { DynamoDBStreamEvent } from "aws-lambda";
import type { RoomClosedBroadcast } from "../../shared/types";
import { sendToConnection } from "./lib/broadcast";
import { db, env } from "./lib/store";

const closedMessage: RoomClosedBroadcast = { type: "roomClosed" };

async function deleteRows(
  table: string,
  sortKey: "turnKey" | "connectionId",
  roomId: string,
  ttl: number,
  beforeDelete?: (key: string) => Promise<void>,
) {
  let cursor: Record<string, unknown> | undefined;
  do {
    const page = await db.send(new QueryCommand({
      TableName: table,
      KeyConditionExpression: "roomId = :roomId",
      FilterExpression: "#ttl = :ttl",
      ProjectionExpression: "#key",
      ExpressionAttributeNames: { "#ttl": "ttl", "#key": sortKey },
      ExpressionAttributeValues: { ":roomId": roomId, ":ttl": ttl },
      ExclusiveStartKey: cursor,
      ConsistentRead: true,
      Limit: 25,
    }));
    await Promise.all((page.Items ?? []).map(async (item) => {
      const key = item[sortKey] as string;
      await beforeDelete?.(key);
      await db.send(new DeleteCommand({ TableName: table, Key: { roomId, [sortKey]: key } }));
    }));
    cursor = page.LastEvaluatedKey;
  } while (cursor);
}

export async function handler(event: DynamoDBStreamEvent): Promise<void> {
  const client = new ApiGatewayManagementApiClient({ endpoint: env("WS_MANAGEMENT_URL") });
  const data = Buffer.from(JSON.stringify(closedMessage));
  for (const record of event.Records) {
    const image = record.dynamodb?.NewImage;
    const roomId = image?.roomId?.S;
    const ttl = Number(image?.ttl?.N);
    if (record.eventName !== "MODIFY" || image?.status?.S !== "closed" || !roomId || !Number.isSafeInteger(ttl)) continue;

    // Remove transcript data before notifying clients. Connection rows remain until
    // each socket is handled so a retry can resume after a partial failure.
    await deleteRows(env("TURNS_TABLE"), "turnKey", roomId, ttl);
    await deleteRows(env("CONNECTIONS_TABLE"), "connectionId", roomId, ttl, async (connectionId) => {
      await sendToConnection(client, roomId, connectionId, data);
      try {
        await client.send(new DeleteConnectionCommand({ ConnectionId: connectionId }));
      } catch (error) {
        if (!(error instanceof GoneException)) throw error;
      }
    });
    try {
      await db.send(new DeleteCommand({
        TableName: env("ROOMS_TABLE"),
        Key: { roomId },
        ConditionExpression: "#status = :closed AND #ttl = :ttl",
        ExpressionAttributeNames: { "#status": "status", "#ttl": "ttl" },
        ExpressionAttributeValues: { ":closed": "closed", ":ttl": ttl },
      }));
    } catch (error) {
      if (!(error instanceof ConditionalCheckFailedException)) throw error;
    }
  }
}
