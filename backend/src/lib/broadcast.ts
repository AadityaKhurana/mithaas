import {
  ApiGatewayManagementApiClient,
  GoneException,
  PostToConnectionCommand,
} from "@aws-sdk/client-apigatewaymanagementapi";
import { DeleteCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import type { ServerMessage } from "../../../shared/types";
import { db, env, nowSeconds } from "./store";
import type { WebSocketEvent } from "./websocket";

export function managementClient(event: WebSocketEvent): ApiGatewayManagementApiClient {
  const { domainName, stage } = event.requestContext;
  const endpoint = process.env.WS_MANAGEMENT_URL ?? `https://${domainName}/${stage}`;
  return new ApiGatewayManagementApiClient({ endpoint });
}

export async function sendToConnection(
  client: ApiGatewayManagementApiClient,
  roomId: string,
  connectionId: string,
  data: Uint8Array,
): Promise<boolean> {
  try {
    await client.send(new PostToConnectionCommand({ ConnectionId: connectionId, Data: data }));
    return true;
  } catch (error) {
    if (!(error instanceof GoneException)) throw error;
    await db.send(new DeleteCommand({
      TableName: env("CONNECTIONS_TABLE"),
      Key: { roomId, connectionId },
    }));
    return false;
  }
}

export async function broadcast(
  client: ApiGatewayManagementApiClient,
  roomId: string,
  message: ServerMessage,
): Promise<void> {
  const data = Buffer.from(JSON.stringify(message));
  let cursor: Record<string, unknown> | undefined;
  do {
    const page = await db.send(new QueryCommand({
      TableName: env("CONNECTIONS_TABLE"),
      KeyConditionExpression: "roomId = :roomId",
      FilterExpression: "#ttl > :now AND attribute_exists(displayName)",
      ExpressionAttributeNames: { "#ttl": "ttl" },
      ExpressionAttributeValues: { ":roomId": roomId, ":now": nowSeconds() },
      ProjectionExpression: "connectionId",
      ExclusiveStartKey: cursor,
      ConsistentRead: true,
    }));
    const results = await Promise.allSettled((page.Items ?? []).map(({ connectionId }) =>
      sendToConnection(client, roomId, connectionId as string, data),
    ));
    const failed = results.filter((result) => result.status === "rejected").length;
    if (failed) console.warn("WebSocket delivery failed", { roomId, failed });
    cursor = page.LastEvaluatedKey;
  } while (cursor);
}
