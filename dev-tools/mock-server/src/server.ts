import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { WebSocketServer, WebSocket, type RawData } from "ws";
import type {
  ClientMessage,
  ConnectionRole,
  RoomMode,
  ServerMessage,
} from "../../../shared/types.ts";

// Extend shared/types.ts locally without modifying the shared contract.
// Coordinate adding "metric" and "ping" to shared/types.ts with the team.
type MetricMessage = {
  action: "metric";
  name?: string;
  delayMs?: number;
  segmentId?: string;
  mixUp?: boolean;
};
type PingMessage = { action: "ping" };
type MockClientMessage = ClientMessage | MetricMessage | PingMessage;

type StoredTurn =
  | Extract<ServerMessage, { type: "caption" }>
  | Extract<ServerMessage, { type: "typed" }>;

interface ClientMeta {
  connectionId: string;
  displayName: string;
  role: ConnectionRole;
  colour: string;
}

interface RoomState {
  roomId: string;
  code: string;
  mode: RoomMode;
  nextColourIndex: number;
  clients: Map<WebSocket, ClientMeta>;
  /** In-memory ring of the last MAX_REPLAY_TURNS final turns (never partials). */
  finalTurns: StoredTurn[];
}

const PORT = Number(process.env.PORT ?? 8080);
const MAX_REPLAY_TURNS = 10;

const COLOURS = [
  "#E4572E",
  "#2563EB",
  "#059669",
  "#D97706",
  "#7C3AED",
  "#DB2777",
  "#0891B2",
  "#4F46E5",
] as const;

const rooms = new Map<string, RoomState>();

function getOrCreateRoom(code: string): RoomState {
  let room = rooms.get(code);
  if (!room) {
    room = {
      roomId: randomUUID().slice(0, 8),
      code,
      mode: "open",
      nextColourIndex: 0,
      clients: new Map(),
      finalTurns: [],
    };
    rooms.set(code, room);
  }
  return room;
}

function recordFinalTurn(room: RoomState, turn: StoredTurn): void {
  room.finalTurns.push(turn);
  if (room.finalTurns.length > MAX_REPLAY_TURNS) {
    room.finalTurns.splice(0, room.finalTurns.length - MAX_REPLAY_TURNS);
  }
}

function sendJson(ws: WebSocket, payload: ServerMessage | { type: "pong"; serverMs: number }): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcast(room: RoomState, payload: ServerMessage): void {
  const data = JSON.stringify(payload);
  for (const client of room.clients.keys()) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  }
}

function parseCode(reqUrl: string | undefined): string {
  const url = new URL(reqUrl ?? "/", `http://localhost:${PORT}`);
  return (url.searchParams.get("code") ?? "").trim().toUpperCase();
}

function parseMessage(raw: RawData): MockClientMessage | null {
  try {
    const parsed = JSON.parse(raw.toString("utf8")) as unknown;
    if (!parsed || typeof parsed !== "object" || !("action" in parsed)) {
      return null;
    }
    return parsed as MockClientMessage;
  } catch {
    return null;
  }
}

function makeRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

const httpServer = createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === "POST" && req.url?.startsWith("/rooms")) {
    const code = makeRoomCode();
    const room = getOrCreateRoom(code);
    console.log(`[mock] ts=${Date.now()} event=createRoom roomId=${room.roomId} code=${code}`);
    res.writeHead(201, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        roomId: room.roomId,
        code,
        joinUrl: `/join/${code}`,
        screenUrl: `/screen/${code}`,
      })
    );
    return;
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Not Found" }));
});

const wss = new WebSocketServer({
  server: httpServer,
  verifyClient(info, callback) {
    const code = parseCode(info.req.url);
    if (!code) {
      console.log(`[mock] ts=${Date.now()} reject reason=missing_code`);
      callback(false, 400, "Missing ?code=XXXXXX query parameter");
      return;
    }
    callback(true);
  },
});

httpServer.listen(PORT, () => {
  console.log(`[mock] ts=${Date.now()} listening ws://localhost:${PORT}?code=XXXXXX (and POST /rooms)`);
});

wss.on("connection", (ws, req) => {
  const code = parseCode(req.url);
  if (!code) {
    ws.close(1008, "Missing ?code=XXXXXX");
    return;
  }

  const room = getOrCreateRoom(code);
  const connectionId = randomUUID().slice(0, 8);
  const colour = COLOURS[room.nextColourIndex % COLOURS.length];
  room.nextColourIndex += 1;

  room.clients.set(ws, {
    connectionId,
    displayName: "Guest",
    role: "guest",
    colour,
  });

  console.log(
    `[mock] ts=${Date.now()} event=connect roomId=${room.roomId} code=${code} connId=${connectionId} clients=${room.clients.size}`
  );

  ws.on("message", (raw) => {
    const msg = parseMessage(raw);
    const meta = room.clients.get(ws);
    if (!msg || !meta) {
      return;
    }

    const serverMs = Date.now();

    switch (msg.action) {
      case "join": {
        const displayName =
          typeof msg.displayName === "string" && msg.displayName.trim()
            ? msg.displayName.trim()
            : "Guest";
        const role: ConnectionRole =
          msg.role === "host" || msg.role === "screen" || msg.role === "guest"
            ? msg.role
            : "guest";

        meta.displayName = displayName;
        meta.role = role;

        console.log(
          `[mock] ts=${serverMs} event=join roomId=${room.roomId} connId=${meta.connectionId} role=${meta.role} replay=${room.finalTurns.length}`
        );

        // Send current mode and replay last 10 final turns to the newcomer.
        sendJson(ws, { type: "mode", mode: room.mode });
        for (const turn of room.finalTurns) {
          sendJson(ws, turn);
        }

        // Broadcast presence to everyone in the room.
        broadcast(room, { type: "presence", joined: meta.displayName });
        break;
      }

      case "caption": {
        const segmentId = String(msg.segmentId ?? "");
        const isPartial = Boolean(msg.isPartial);
        const startMs = Number(msg.startMs ?? 0);
        const endMs = Number(msg.endMs ?? startMs);
        const text = typeof msg.text === "string" ? msg.text : "";

        // Never log caption text — IDs and timings only.
        console.log(
          `[mock] ts=${serverMs} event=caption roomId=${room.roomId} connId=${meta.connectionId} segmentId=${segmentId} isPartial=${isPartial} startMs=${startMs} endMs=${endMs} delayMs=${serverMs - endMs}`
        );

        const outbound: Extract<ServerMessage, { type: "caption" }> = {
          type: "caption",
          segmentId,
          speaker: meta.displayName,
          colour: meta.colour,
          isPartial,
          text,
          startMs,
          serverMs,
        };

        broadcast(room, outbound);

        // Store finals only.
        if (!isPartial) {
          recordFinalTurn(room, outbound);
        }
        break;
      }

      case "reply": {
        const text = typeof msg.text === "string" ? msg.text : "";

        // Never log reply text — IDs and timings only.
        console.log(
          `[mock] ts=${serverMs} event=reply roomId=${room.roomId} connId=${meta.connectionId}`
        );

        const outbound: Extract<ServerMessage, { type: "typed" }> = {
          type: "typed",
          speaker: meta.displayName,
          text,
          serverMs,
        };

        broadcast(room, outbound);
        recordFinalTurn(room, outbound);
        break;
      }

      case "setMode": {
        if (msg.mode === "open" || msg.mode === "push-to-talk") {
          room.mode = msg.mode;
          console.log(
            `[mock] ts=${serverMs} event=setMode roomId=${room.roomId} connId=${meta.connectionId} mode=${room.mode}`
          );
          broadcast(room, { type: "mode", mode: room.mode });
        }
        break;
      }

      case "closeRoom": {
        console.log(
          `[mock] ts=${serverMs} event=closeRoom roomId=${room.roomId} connId=${meta.connectionId} clearedTurns=${room.finalTurns.length}`
        );
        broadcast(room, { type: "roomClosed" });
        const sockets = Array.from(room.clients.keys());
        room.finalTurns = [];
        room.clients.clear();
        rooms.delete(code);
        for (const client of sockets) {
          client.close(1000, "room closed");
        }
        break;
      }

      case "metric": {
        const delayMs = typeof msg.delayMs === "number" ? msg.delayMs : undefined;
        const segmentId = typeof msg.segmentId === "string" ? msg.segmentId : undefined;
        const mixUp = typeof msg.mixUp === "boolean" ? msg.mixUp : undefined;
        console.log(
          `[mock] ts=${serverMs} event=metric roomId=${room.roomId} connId=${meta.connectionId} segmentId=${segmentId ?? "-"} delayMs=${delayMs ?? "-"} mixUp=${mixUp ?? "-"}`
        );
        break;
      }

      case "ping": {
        console.log(
          `[mock] ts=${serverMs} event=ping roomId=${room.roomId} connId=${meta.connectionId}`
        );
        sendJson(ws, { type: "pong", serverMs });
        break;
      }
    }
  });

  ws.on("close", () => {
    const existed = room.clients.delete(ws);
    if (existed) {
      console.log(
        `[mock] ts=${Date.now()} event=disconnect roomId=${room.roomId} connId=${connectionId} clients=${room.clients.size}`
      );
      if (room.clients.size === 0 && rooms.get(code) === room) {
        room.finalTurns = [];
        rooms.delete(code);
      }
    }
  });
});
