import { ConditionalCheckFailedException } from "@aws-sdk/client-dynamodb";
import { UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { findHost } from "./lib/host";
import { db, roomCondition } from "./lib/store";
import { readMessage, type WebSocketEvent } from "./lib/websocket";

export async function handler(event: WebSocketEvent) {
  if (readMessage(event)?.action !== "closeRoom") {
    return { statusCode: 400, body: "Invalid close message" };
  }
  const host = await findHost(event.requestContext.connectionId);
  if (!host) return { statusCode: 403, body: "Host credentials required" };

  const condition = roomCondition(host);
  try {
    // The closed state blocks new writes and creates the durable cleanup event.
    await db.send(new UpdateCommand({
      ...condition,
      UpdateExpression: "SET #status = :closed",
      ExpressionAttributeValues: { ...condition.ExpressionAttributeValues, ":closed": "closed" },
    }));
  } catch (error) {
    if (!(error instanceof ConditionalCheckFailedException)) throw error;
    return { statusCode: 404, body: "Room unavailable" };
  }
  return { statusCode: 200 };
}
