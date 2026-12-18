import { WebSocketServer, WebSocket } from "ws";

const PORT = Number(process.env.PORT ?? 8080);

const COLOURS = [
  "#2563eb",
  "#dc2626",
  "#059669",
  "#d97706",
  "#7c3aed",
  "#db2777",
  "#0891b2",
  "#4f46e5",
];

/** @type {Map<string, { mode: "open" | "push-to-talk", nextColour: number, clients: Map<WebSocket, { displayName: string, role: string, colour: string }> }>} */
const rooms = new Map();

function getOrCreateRoom(code) {
  let room = rooms.get(code);
  if (!room) {
    room = { mode: "open", nextColour: 0, clients: new Map() };
    rooms.set(code, room);
  }
  return room;
}

function broadcast(room, payload) {
  const data = JSON.stringify(payload);
  for (const client of room.clients.keys()) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  }
}

const wss = new WebSocketServer({ port: PORT });

wss.on("listening", () => {
  console.log(`[mock-server] listening on ws://localhost:${PORT}?code=XXXXXX`);
});

wss.on("connection", (ws, req) => {
  const reqUrl = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  const code = (reqUrl.searchParams.get("code") ?? "").trim().toUpperCase();

  if (!code) {
    ws.close(1008, "Missing ?code=XXXXXX query parameter");
    return;
  }

  const room = getOrCreateRoom(code);
  const colour = COLOURS[room.nextColour % COLOURS.length];
  room.nextColour += 1;

  room.clients.set(ws, { displayName: "Anonymous", role: "guest", colour });
  console.log(`[mock-server] [${code}] connected (clients=${room.clients.size})`);

  // Send current room mode to newly connected client
  ws.send(JSON.stringify({ type: "mode", mode: room.mode }));

  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString("utf8"));
    } catch {
      return;
    }

    const meta = room.clients.get(ws);
    if (!meta || !msg || typeof msg.action !== "string") {
      return;
    }

    const serverMs = Date.now();

    switch (msg.action) {
      case "join": {
        if (typeof msg.displayName === "string" && msg.displayName.trim()) {
          meta.displayName = msg.displayName.trim();
        }
        if (typeof msg.role === "string") {
          meta.role = msg.role;
        }
        console.log(`[mock-server] [${code}] join role=${meta.role}`);
        broadcast(room, { type: "presence", joined: meta.displayName });
        break;
      }

      case "caption": {
        // Never log caption text! Log metadata only.
        const text = typeof msg.text === "string" ? msg.text : "";
        console.log(
          `[mock-server] [${code}] caption segmentId=${msg.segmentId} isPartial=${Boolean(msg.isPartial)} len=${text.length} rms=${Number(msg.rms ?? 0).toFixed(3)}`
        );
        broadcast(room, {
          type: "caption",
          segmentId: String(msg.segmentId ?? ""),
          speaker: meta.displayName,
          colour: meta.colour,
          isPartial: Boolean(msg.isPartial),
          text,
          startMs: Number(msg.startMs ?? 0),
          serverMs,
        });
        break;
      }

      case "reply": {
        // Never log reply text! Log metadata only.
        const text = typeof msg.text === "string" ? msg.text : "";
        console.log(`[mock-server] [${code}] reply len=${text.length}`);
        broadcast(room, {
          type: "typed",
          speaker: meta.displayName,
          text,
          serverMs,
        });
        break;
      }

      case "setMode": {
        if (msg.mode === "open" || msg.mode === "push-to-talk") {
          room.mode = msg.mode;
          console.log(`[mock-server] [${code}] setMode mode=${room.mode}`);
          broadcast(room, { type: "mode", mode: room.mode });
        }
        break;
      }

      case "closeRoom": {
        console.log(`[mock-server] [${code}] closeRoom`);
        broadcast(room, { type: "roomClosed" });
        for (const client of room.clients.keys()) {
          client.close(1000, "room closed");
        }
        rooms.delete(code);
        break;
      }

      default:
        break;
    }
  });

  ws.on("close", () => {
    room.clients.delete(ws);
    console.log(`[mock-server] [${code}] disconnected (clients=${room.clients.size})`);
    if (room.clients.size === 0) {
      rooms.delete(code);
    }
  });
});
