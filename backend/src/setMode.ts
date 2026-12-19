import { ConditionalCheckFailedException } from "@aws-sdk/client-dynamodb";
import { UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { broadcast, managementClient } from "./lib/broadcast";
import { findHost } from "./lib/host";
import { db, roomCondition } from "./lib/store";
import { readMessage, type WebSocketEvent } from "./lib/websocket";

export async function handler(event: WebSocketEvent) {
  const message = readMessage(event);
  if (message?.action !== "setMode" || (message.mode !== "open" && message.mode !== "push-to-talk")) {
    return { statusCode: 400, body: "Invalid mode message" };
  }
  const host = await findHost(event.requestContext.connectionId);
  if (!host) return { statusCode: 403, body: "Host credentials required" };

  const { mode } = message;
  const condition = roomCondition(host);
  try {
    await db.send(new UpdateCommand({
      ...condition,
      UpdateExpression: "SET #mode = :mode",
      ExpressionAttributeNames: { ...condition.ExpressionAttributeNames, "#mode": "mode" },
      ExpressionAttributeValues: { ...condition.ExpressionAttributeValues, ":mode": mode },
    }));
  } catch (error) {
    if (!(error instanceof ConditionalCheckFailedException)) throw error;
    return { statusCode: 404, body: "Room unavailable" };
  }
  await broadcast(managementClient(event), host.roomId, { type: "mode", mode });
  return { statusCode: 200 };
}
