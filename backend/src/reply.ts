import { randomUUID } from "node:crypto";
import { broadcast, managementClient } from "./lib/broadcast";
import { env, findConnection, nowSeconds, writeWhileRoomOpen, type TypedReply } from "./lib/store";
import { readMessage, type WebSocketEvent } from "./lib/websocket";

export async function handler(event: WebSocketEvent) {
  const message = readMessage(event);
  if (message?.action !== "reply" || typeof message.text !== "string") {
    return { statusCode: 400, body: "Invalid reply message" };
  }
  const text = message.text.trim();
  if (!text || text.length > 4000) return { statusCode: 400, body: "Invalid reply text" };

  const connection = await findConnection(event.requestContext.connectionId);
  if (!connection?.displayName || !connection.role || connection.role === "screen" || connection.ttl <= nowSeconds()) {
    return { statusCode: 403, body: "Join as a participant before replying" };
  }

  const serverMs = Date.now();
  const reply: TypedReply = { type: "typed", speaker: connection.displayName, text, serverMs };
  const saved = await writeWhileRoomOpen(connection, {
    Put: {
      TableName: env("TURNS_TABLE"),
      Item: {
        ...reply,
        roomId: connection.roomId,
        turnKey: `${String(serverMs).padStart(16, "0")}#reply#${randomUUID()}`,
        ttl: connection.ttl,
      },
    },
  });
  if (!saved) return { statusCode: 404, body: "Room unavailable" };
  await broadcast(managementClient(event), connection.roomId, reply);
  return { statusCode: 200 };
}
