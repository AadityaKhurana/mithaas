import { METRIC_NAMESPACE, type MetricName } from "../../shared/types";
import { findConnection, nowSeconds, openRoom } from "./lib/store";
import { readMessage, type WebSocketEvent } from "./lib/websocket";

const units = {
  CaptionDelayMs: "Milliseconds",
  PartialDelayMs: "Milliseconds",
  WrongSpeaker: "Count",
  DuplicateCaption: "Count",
} satisfies Record<MetricName, "Milliseconds" | "Count">;

const maxDelayMs = 6 * 60 * 60 * 1000;

export async function handler(event: WebSocketEvent) {
  const message = readMessage(event);
  if (
    message?.action !== "metric" || typeof message.name !== "string" ||
    !Object.hasOwn(units, message.name) || typeof message.value !== "number" ||
    !Number.isFinite(message.value) || message.value < 0
  ) {
    return { statusCode: 400, body: "Invalid metric message" };
  }

  const name = message.name as MetricName;
  const value = message.value;
  const unit = units[name];
  if (unit === "Count" ? value !== 0 && value !== 1 : value > maxDelayMs) {
    return { statusCode: 400, body: "Invalid metric value" };
  }

  const connection = await findConnection(event.requestContext.connectionId);
  if (!connection?.role || !connection.displayName || connection.ttl <= nowSeconds()) {
    return { statusCode: 403, body: "Join the room before sending metrics" };
  }
  const room = await openRoom(connection.roomId);
  if (!room || room.ttl !== connection.ttl) {
    return { statusCode: 404, body: "Room unavailable" };
  }

  // A dimensionless EMF event matches the dashboard and contains no room or participant data.
  process.stdout.write(JSON.stringify({
    _aws: {
      Timestamp: Date.now(),
      CloudWatchMetrics: [{
        Namespace: METRIC_NAMESPACE,
        Dimensions: [[]],
        Metrics: [{ Name: name, Unit: unit }],
      }],
    },
    [name]: value,
  }) + "\n");
  return { statusCode: 200 };
}
