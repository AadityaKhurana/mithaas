import { PutCommand } from "@aws-sdk/lib-dynamodb";
import { broadcast, managementClient } from "./lib/broadcast";
import { db, env, findConnection, nowSeconds, openRoom, type Caption } from "./lib/store";
import { readCaption, type WebSocketEvent } from "./lib/websocket";

export async function handler(event: WebSocketEvent) {
  const message = readCaption(event);
  if (!message) return { statusCode: 400, body: "Invalid caption message" };

  const { connectionId } = event.requestContext;
  const connection = await findConnection(connectionId);
  if (
    !connection?.displayName || !connection.colour || !connection.role ||
    connection.role === "screen" || connection.ttl <= nowSeconds()
  ) {
    return { statusCode: 403, body: "Join as a speaker before sending captions" };
  }

  const { roomId } = connection;
  const room = await openRoom(roomId);
  if (!room || room.ttl !== connection.ttl) return { statusCode: 404, body: "Room unavailable" };

  const { segmentId, isPartial, text, startMs } = message;
  const caption: Caption = {
    type: "caption",
    segmentId,
    speaker: connection.displayName,
    colour: connection.colour,
    isPartial,
    text,
    startMs,
    serverMs: Date.now(),
  };
  if (!isPartial) {
    await db.send(new PutCommand({
      TableName: env("TURNS_TABLE"),
      Item: {
        ...caption,
        roomId,
        turnKey: `${String(startMs).padStart(16, "0")}#${segmentId}#${connectionId}`,
        ttl: room.ttl,
      },
    }));
  }
  await broadcast(managementClient(event), roomId, caption);
  return { statusCode: 200 };
}
