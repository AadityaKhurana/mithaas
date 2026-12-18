import { config } from "../config";
import type {
  ClientMessage,
  ConnectionRole,
  RoomMode,
  ServerMessage,
} from "../../../shared/types.ts";

export type WsStatus = "disconnected" | "connecting" | "open" | "reconnecting";

export interface MithaasWsClientOptions {
  /** Base WebSocket URL, e.g. wss://xxxx.execute-api.region.amazonaws.com/prod or ws://localhost:8080 */
  url?: string;
  /** Room code appended as ?code=XXXXXX */
  code: string;
  onMessage?: (message: ServerMessage) => void;
  onStatusChange?: (status: WsStatus) => void;
  onError?: (error: Error) => void;
  /** Maximum reconnect attempts after unexpected disconnect (default: unlimited; delay caps at 10 s). */
  maxReconnectAttempts?: number;
  /** Base delay for exponential reconnect backoff in ms (default: 1000). */
  reconnectBaseDelayMs?: number;
  /** Keep-alive ping interval in ms (default: 5 min to stay under API GW 10-min idle timeout). Set 0 to disable. */
  pingIntervalMs?: number;
}

export interface CaptionSendInput {
  segmentId: string;
  isPartial: boolean;
  text: string;
  startMs: number;
  endMs: number;
  rms: number;
}

const DEFAULT_PING_INTERVAL_MS = 5 * 60 * 1000;
/** Max messages held while disconnected; oldest are dropped first. */
const MAX_QUEUED_MESSAGES = 100;

function buildRoomUrl(baseUrl: string, code: string): string {
  const trimmed = baseUrl.trim();
  const sep = trimmed.includes("?") ? "&" : "?";
  return `${trimmed}${sep}code=${encodeURIComponent(code.trim().toUpperCase())}`;
}

/**
 * WebSocket client compatible with both the local mock server and
 * AWS API Gateway WebSocket API (?code=XXXXXX, shared/types.ts contract).
 * Never logs caption text.
 */
export class MithaasWsClient {
  private readonly url: string;
  private readonly maxReconnectAttempts: number;
  private readonly reconnectBaseDelayMs: number;
  private readonly pingIntervalMs: number;
  private readonly onMessage?: (message: ServerMessage) => void;
  private readonly onStatusChange?: (status: WsStatus) => void;
  private readonly onError?: (error: Error) => void;

  private ws: WebSocket | null = null;
  private status: WsStatus = "disconnected";
  private manualClose = false;
  private roomClosed = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private lastJoin: { displayName: string; role: ConnectionRole } | null = null;
  private queue: ClientMessage[] = [];

  constructor(options: MithaasWsClientOptions) {
    const baseUrl = options.url ?? config.wsUrl;
    if (!baseUrl) {
      throw new Error("Missing WebSocket URL: pass url or set VITE_WS_URL.");
    }
    this.url = buildRoomUrl(baseUrl, options.code);
    this.maxReconnectAttempts = options.maxReconnectAttempts ?? Number.POSITIVE_INFINITY;
    this.reconnectBaseDelayMs = options.reconnectBaseDelayMs ?? 1000;
    this.pingIntervalMs = options.pingIntervalMs ?? DEFAULT_PING_INTERVAL_MS;
    this.onMessage = options.onMessage;
    this.onStatusChange = options.onStatusChange;
    this.onError = options.onError;
  }

  getStatus(): WsStatus {
    return this.status;
  }

  connect(): void {
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN ||
        this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    this.manualClose = false;
    this.roomClosed = false;
    this.setStatus(this.reconnectAttempts > 0 ? "reconnecting" : "connecting");

    const ws = new WebSocket(this.url);
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectAttempts = 0;
      this.setStatus("open");
      this.startPingTimer();
      if (this.lastJoin) {
        this.send({
          action: "join",
          displayName: this.lastJoin.displayName,
          role: this.lastJoin.role,
        });
      }
      this.flushQueue();
    };

    ws.onmessage = (event: MessageEvent<unknown>) => {
      if (typeof event.data !== "string") {
        return;
      }
      try {
        const parsed = JSON.parse(event.data) as
          | ServerMessage
          | { type: "pong"; serverMs: number };
        if (parsed.type === "pong") {
          return;
        }
        if (parsed.type === "roomClosed") {
          this.roomClosed = true;
          this.clearPingTimer();
          this.clearReconnectTimer();
        }
        this.onMessage?.(parsed);
      } catch (err) {
        this.onError?.(
          err instanceof Error ? err : new Error("Failed to parse server message")
        );
      }
    };

    ws.onerror = () => {
      this.onError?.(new Error("WebSocket connection error"));
    };

    ws.onclose = () => {
      this.ws = null;
      this.clearPingTimer();
      if (this.manualClose || this.roomClosed) {
        this.setStatus("disconnected");
        return;
      }
      this.scheduleReconnect();
    };
  }

  disconnect(): void {
    this.manualClose = true;
    this.queue = [];
    this.clearReconnectTimer();
    this.clearPingTimer();
    if (this.ws) {
      this.ws.close(1000, "client disconnect");
      this.ws = null;
    }
    this.setStatus("disconnected");
  }

  /**
   * Sends now if the socket is open and returns true. Otherwise returns false and,
   * unless the message is a join (re-sent on open) or a stale partial caption,
   * queues it for delivery after the next reconnect.
   */
  send(message: ClientMessage): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      this.enqueue(message);
      return false;
    }
    this.ws.send(JSON.stringify(message));
    return true;
  }

  private enqueue(message: ClientMessage): void {
    if (this.manualClose || this.roomClosed) {
      return;
    }
    if (message.action === "join") {
      return;
    }
    if (message.action === "caption" && message.isPartial) {
      return;
    }
    this.queue.push(message);
    if (this.queue.length > MAX_QUEUED_MESSAGES) {
      this.queue.shift();
    }
  }

  private flushQueue(): void {
    const pending = this.queue;
    this.queue = [];
    for (const message of pending) {
      this.send(message);
    }
  }

  sendPing(): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.ws.send(JSON.stringify({ action: "ping" }));
    return true;
  }

  join(displayName: string, role: ConnectionRole): boolean {
    this.lastJoin = { displayName, role };
    return this.send({ action: "join", displayName, role });
  }

  sendCaption(caption: CaptionSendInput): boolean {
    return this.send({
      action: "caption",
      segmentId: caption.segmentId,
      isPartial: caption.isPartial,
      text: caption.text,
      startMs: caption.startMs,
      endMs: caption.endMs,
      rms: caption.rms,
    });
  }

  sendReply(text: string): boolean {
    return this.send({ action: "reply", text });
  }

  setMode(mode: RoomMode): boolean {
    return this.send({ action: "setMode", mode });
  }

  closeRoom(): boolean {
    return this.send({ action: "closeRoom" });
  }

  private startPingTimer(): void {
    this.clearPingTimer();
    if (this.pingIntervalMs <= 0) {
      return;
    }
    this.pingTimer = setInterval(() => {
      this.sendPing();
    }, this.pingIntervalMs);
  }

  private clearPingTimer(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      this.setStatus("disconnected");
      return;
    }
    this.reconnectAttempts += 1;
    const delayMs = Math.min(
      this.reconnectBaseDelayMs * 2 ** (this.reconnectAttempts - 1),
      10000
    );
    this.setStatus("reconnecting");
    this.clearReconnectTimer();
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delayMs);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private setStatus(next: WsStatus): void {
    if (this.status !== next) {
      this.status = next;
      this.onStatusChange?.(next);
    }
  }
}
