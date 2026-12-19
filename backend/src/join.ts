import { createHash } from "node:crypto";
import { ConditionalCheckFailedException } from "@aws-sdk/client-dynamodb";
import { UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { broadcast, managementClient, sendToConnection } from "./lib/broadcast";
import { db, env, findConnection, nowSeconds, openRoom, recentCaptions } from "./lib/store";
import { readJoin, type WebSocketEvent } from "./lib/websocket";

const palette = ["#E4572E", "#36B5A6", "#FFCA3A", "#80AAFF", "#F78FB3", "#A8D46F"];

export async function handler(event: WebSocketEvent) {
  const message = readJoin(event);
  if (!message) return { statusCode: 400, body: "Invalid join message" };

  const { connectionId } = event.requestContext;
  const connection = await findConnection(connectionId);
  if (!connection || connection.ttl <= nowSeconds()) {
    return { statusCode: 403, body: "Connection unavailable" };
  }

  const { roomId } = connection;
  const room = await openRoom(roomId);
  if (!room || room.ttl !== connection.ttl) return { statusCode: 404, body: "Room unavailable" };

  const { displayName, role } = message;
  const colourIndex = createHash("sha256").update(displayName).digest()[0] % palette.length;
  const colour = palette[colourIndex];
  try {
    await db.send(new UpdateCommand({
      TableName: env("CONNECTIONS_TABLE"),
      Key: { roomId, connectionId },
      ConditionExpression: "#ttl > :now",
      UpdateExpression: "SET displayName = :name, #role = :role, colour = :colour",
      ExpressionAttributeNames: { "#role": "role", "#ttl": "ttl" },
      ExpressionAttributeValues: {
        ":name": displayName,
        ":role": role,
        ":colour": colour,
        ":now": nowSeconds(),
      },
    }));
  } catch (error) {
    if (!(error instanceof ConditionalCheckFailedException)) throw error;
    return { statusCode: 403, body: "Connection unavailable" };
  }

  const client = managementClient(event);
  for (const caption of await recentCaptions(roomId)) {
    const sent = await sendToConnection(client, roomId, connectionId, Buffer.from(JSON.stringify(caption)));
    if (!sent) return { statusCode: 200 };
  }
  await broadcast(client, roomId, { type: "presence", joined: displayName });
  return { statusCode: 200 };
}
