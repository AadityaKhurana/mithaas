import { createHash } from "node:crypto";
import { broadcast, managementClient } from "./lib/broadcast";
import { env, findConnection, nowSeconds, openRoom, writeWhileRoomOpen, type Caption } from "./lib/store";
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

  const { segmentId, isPartial, text, startMs, endMs } = message;
  const caption: Caption = {
    type: "caption",
    segmentId,
    speaker: connection.displayName,
    speakerId: createHash("sha256").update(connectionId).digest("base64url").slice(0, 16),
    colour: connection.colour,
    isPartial,
    text,
    startMs,
    endMs,
    serverMs: Date.now(),
  };
  if (!isPartial) {
    const saved = await writeWhileRoomOpen(room, {
      Put: {
        TableName: env("TURNS_TABLE"),
        Item: {
          ...caption,
          roomId,
          turnKey: `${String(startMs).padStart(16, "0")}#${segmentId}#${connectionId}`,
          ttl: room.ttl,
        },
      },
    });
    if (!saved) return { statusCode: 404, body: "Room unavailable" };
  }
  await broadcast(managementClient(event), roomId, caption);
  return { statusCode: 200 };
}
