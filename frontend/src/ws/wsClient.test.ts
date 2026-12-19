import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MithaasWsClient, type WsStatus } from "./wsClient";

class MockWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: MockWebSocket[] = [];

  readyState = MockWebSocket.CONNECTING;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(public readonly url: string) {
    MockWebSocket.instances.push(this);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.();
  }

  triggerOpen(): void {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.();
  }

  triggerMessage(payload: unknown): void {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }

  triggerUnexpectedClose(): void {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.();
  }
}

describe("MithaasWsClient", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    MockWebSocket.instances = [];
    vi.stubGlobal("WebSocket", MockWebSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("returns false when sending while disconnected", () => {
    const client = new MithaasWsClient({ url: "ws://localhost:8080", code: "abc123" });
    expect(client.sendReply("hello")).toBe(false);
  });

  it("reconnects with backoff and re-sends join after unexpected close", () => {
    const statuses: WsStatus[] = [];
    const client = new MithaasWsClient({
      url: "ws://localhost:8080",
      code: "abc123",
      reconnectBaseDelayMs: 100,
      pingIntervalMs: 0,
      onStatusChange: (s) => statuses.push(s),
    });

    client.connect();
    const ws1 = MockWebSocket.instances[0];
    expect(ws1.url).toBe("ws://localhost:8080?code=ABC123");

    ws1.triggerOpen();
    expect(client.join("Asha", "guest")).toBe(true);
    expect(ws1.sent).toHaveLength(1);

    ws1.triggerUnexpectedClose();
    expect(statuses).toContain("reconnecting");

    vi.advanceTimersByTime(100);
    expect(MockWebSocket.instances).toHaveLength(2);
    const ws2 = MockWebSocket.instances[1];
    ws2.triggerOpen();
    expect(ws2.sent.map((s) => JSON.parse(s))).toContainEqual({
      action: "join",
      displayName: "Asha",
      role: "guest",
    });

    client.disconnect();
  });

  it("does not reconnect after roomClosed", () => {
    const statuses: WsStatus[] = [];
    const client = new MithaasWsClient({
      url: "ws://localhost:8080",
      code: "ABC123",
      reconnectBaseDelayMs: 100,
      pingIntervalMs: 0,
      onStatusChange: (s) => statuses.push(s),
    });

    client.connect();
    const ws1 = MockWebSocket.instances[0];
    ws1.triggerOpen();
    ws1.triggerMessage({ type: "roomClosed" });
    ws1.triggerUnexpectedClose();

    vi.advanceTimersByTime(5000);
    expect(MockWebSocket.instances).toHaveLength(1);
    expect(client.getStatus()).toBe("disconnected");
    expect(statuses).not.toContain("reconnecting");
  });

  it("sends a private host token on the initial join and every reconnect", () => {
    const client = new MithaasWsClient({
      url: "wss://api.example/live",
      code: "ABC234",
      reconnectBaseDelayMs: 100,
      pingIntervalMs: 0,
    });
    const hostToken = "x".repeat(43);
    const expected = { action: "join", displayName: "Host", role: "host", hostToken };
    client.join("Host", "host", hostToken);
    client.connect();
    const first = MockWebSocket.instances[0];
    first.triggerOpen();
    expect(JSON.parse(first.sent[0])).toEqual(expected);
    expect(first.url).toBe("wss://api.example/live?code=ABC234");

    first.triggerUnexpectedClose();
    vi.advanceTimersByTime(100);
    const next = MockWebSocket.instances[1];
    next.triggerOpen();
    expect(JSON.parse(next.sent[0])).toEqual(expected);
    expect(client.closeRoom()).toBe(false);
    expect(next.sent).toHaveLength(1);
    next.triggerMessage({ type: "mode", mode: "open" });
    expect(JSON.parse(next.sent[1])).toEqual({ action: "closeRoom" });
    client.disconnect();
  });

  it("queues replies while disconnected, drops partials, and flushes after join on reconnect", () => {
    const client = new MithaasWsClient({
      url: "ws://localhost:8080",
      code: "abc123",
      pingIntervalMs: 0,
    });
    client.join("Asha", "guest");
    client.connect();
    expect(client.sendReply("hi")).toBe(false);
    client.sendCaption({ segmentId: "s1", isPartial: true, text: "x", startMs: 0, endMs: 1, rms: 0.1 });
    client.sendCaption({ segmentId: "s1", isPartial: false, text: "x y", startMs: 0, endMs: 2, rms: 0.1 });

    const ws = MockWebSocket.instances[0];
    ws.triggerOpen();
    expect(ws.sent.map((s) => JSON.parse(s).action)).toEqual(["join"]);
    ws.triggerMessage({ type: "mode", mode: "open" });
    const actions = ws.sent.map((s) => JSON.parse(s).action);
    expect(actions).toEqual(["join", "reply", "caption"]);
    client.disconnect();
  });
});
