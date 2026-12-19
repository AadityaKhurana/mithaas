import type { APIGatewayProxyWebsocketEventV2 } from "aws-lambda";
import type { ClientMessage } from "../../../shared/types";

export type WebSocketEvent = APIGatewayProxyWebsocketEventV2;

export function readMessage(event: WebSocketEvent): Record<string, unknown> | undefined {
  if (!event.body || event.isBase64Encoded) return;
  try {
    const body: unknown = JSON.parse(event.body);
    if (body && typeof body === "object" && !Array.isArray(body)) {
      return body as Record<string, unknown>;
    }
  } catch {
    return;
  }
}

export function readJoin(event: WebSocketEvent): Extract<ClientMessage, { action: "join" }> | undefined {
  const body = readMessage(event);
  if (body?.action !== "join" || typeof body.displayName !== "string") return;
  const displayName = body.displayName.trim();
  if (!displayName || displayName.length > 60) return;
  const { role, hostToken } = body;
  if (role !== "guest" && role !== "host" && role !== "screen") return;
  if (hostToken !== undefined && (
    role !== "host" || typeof hostToken !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(hostToken)
  )) return;
  return { action: "join", displayName, role, hostToken };
}

export function readCaption(event: WebSocketEvent): Extract<ClientMessage, { action: "caption" }> | undefined {
  const body = readMessage(event);
  if (body?.action !== "caption") return;
  const { segmentId, isPartial, text, startMs, endMs, rms } = body;
  if (
    typeof segmentId !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(segmentId) ||
    typeof isPartial !== "boolean" ||
    typeof text !== "string" || !text.trim() || text.length > 4000 ||
    typeof startMs !== "number" || !Number.isSafeInteger(startMs) || startMs < 0 ||
    typeof endMs !== "number" || !Number.isSafeInteger(endMs) || endMs < startMs ||
    typeof rms !== "number" || !Number.isFinite(rms) || rms < 0 || rms > 1
  ) return;
  return { action: "caption", segmentId, isPartial, text, startMs, endMs, rms };
}
