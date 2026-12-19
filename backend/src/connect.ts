import { env, openRoom, writeWhileRoomOpen, type Connection } from "./lib/store";
import type { WebSocketEvent } from "./lib/websocket";

export async function handler(event: WebSocketEvent) {
  const code = event.queryStringParameters?.code?.trim().toUpperCase();
  if (!code || !/^[A-HJ-NP-Z2-9]{6}$/.test(code)) {
    return { statusCode: 400, body: "A valid room code is required" };
  }

  const room = await openRoom(code);
  if (!room) return { statusCode: 404, body: "Room unavailable" };

  const connection: Connection = {
    roomId: room.roomId,
    connectionId: event.requestContext.connectionId,
    ttl: room.ttl,
  };
  const saved = await writeWhileRoomOpen(room, {
    Put: { TableName: env("CONNECTIONS_TABLE"), Item: connection },
  });
  if (!saved) return { statusCode: 404, body: "Room unavailable" };
  return { statusCode: 200 };
}
