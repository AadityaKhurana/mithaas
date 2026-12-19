import WebSocket from "ws";
import type { ConnectionRole, ServerMessage } from "../../../shared/types.ts";

function getArg(flag: string, fallback: string): string {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return fallback;
}

const urlBase = getArg("--url", "ws://localhost:8080");
const code = getArg("--code", "ABC123").toUpperCase();
const displayName = getArg("--name", "CLI-Screen");
const roleRaw = getArg("--role", "screen");
const role: ConnectionRole =
  roleRaw === "host" || roleRaw === "guest" || roleRaw === "screen"
    ? roleRaw
    : "screen";

const sep = urlBase.includes("?") ? "&" : "?";
const targetUrl = `${urlBase}${sep}code=${encodeURIComponent(code)}`;

console.log(`[cli] connecting to ${targetUrl} as ${displayName} (${role})`);

const ws = new WebSocket(targetUrl);

ws.on("open", () => {
  console.log("[cli] connected — sending join");
  ws.send(JSON.stringify({ action: "join", displayName, role }));
});

ws.on("message", (raw) => {
  try {
    const msg = JSON.parse(raw.toString("utf8")) as ServerMessage | { type: "pong"; serverMs: number };
    switch (msg.type) {
      case "caption": {
        const tag = msg.isPartial ? "partial" : "FINAL";
        console.log(`[${tag}] ${msg.speaker} (${msg.colour}) [${msg.segmentId}]: ${msg.text}`);
        break;
      }
      case "typed":
        console.log(`[TYPED] ${msg.speaker}: ${msg.text}`);
        break;
      case "presence":
        console.log(`[PRESENCE] ${msg.joined} joined`);
        break;
      case "mode":
        console.log(`[MODE] ${msg.mode}`);
        break;
      case "roomClosed":
        console.log("[ROOM_CLOSED]");
        break;
      case "pong":
        console.log(`[PONG] serverMs=${msg.serverMs}`);
        break;
    }
  } catch {
    console.log("[cli] unparseable message");
  }
});

ws.on("close", (closeCode, reason) => {
  console.log(`[cli] disconnected code=${closeCode} reason=${reason.toString() || "-"}`);
});

ws.on("error", (err) => {
  console.error(`[cli] error: ${err.message}`);
});
