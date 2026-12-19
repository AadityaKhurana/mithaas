import { DeleteCommand } from "@aws-sdk/lib-dynamodb";
import { db, env, findConnection } from "./lib/store";
import type { WebSocketEvent } from "./lib/websocket";

export async function handler(event: WebSocketEvent) {
  const { connectionId } = event.requestContext;
  const connection = await findConnection(connectionId);
  if (connection) {
    await db.send(new DeleteCommand({
      TableName: env("CONNECTIONS_TABLE"),
      Key: { roomId: connection.roomId, connectionId },
    }));
  }
  return { statusCode: 200 };
}
