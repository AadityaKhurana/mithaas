import { useRef, useState } from "react";
import type { ServerMessage } from "../../../shared/types.ts";
import { useTranscribe } from "../audio";
import { config } from "../config";
import { useRoomSocket } from "../ws";

/**
 * Phone-friendly debug panel, shown on any page when the URL has ?debug=1.
 * Shows mic level, connection state, mode, and the last partial/final caption heard.
 * Uses the same hooks Person B's pages should use.
 */
export default function DebugPanel() {
  const initialCode = new URLSearchParams(window.location.search).get("code") ?? "";
  const [code, setCode] = useState(initialCode.toUpperCase());
  const [name, setName] = useState("");
  const [joined, setJoined] = useState(false);
  const [lastPartial, setLastPartial] = useState("");
  const [lastFinal, setLastFinal] = useState("");
  const [sent, setSent] = useState(0);
  const handledRoomClosed = useRef(false);

  const socket = useRoomSocket({
    code,
    displayName: name,
    role: "guest",
    enabled: joined,
    onMessage: (m: ServerMessage) => {
      if (m.type === "caption") {
        (m.isPartial ? setLastPartial : setLastFinal)(`${m.speaker}: ${m.text}`);
      }
    },
  });

  const mic = useTranscribe({
    mode: socket.mode,
    onCaption: (caption) => {
      setSent((n) => n + 1);
      socket.sendCaption(caption);
      (caption.isPartial ? setLastPartial : setLastFinal)(`(you) ${caption.text}`);
    },
  });

  if (socket.roomClosed && !handledRoomClosed.current) {
    handledRoomClosed.current = true;
    void mic.stop();
  }

  const ptt = socket.mode === "push-to-talk";
  const box: React.CSSProperties = {
    position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 9999, background: "#111",
    color: "#eee", font: "13px system-ui", padding: 10, maxHeight: "55vh", overflow: "auto",
  };

  return (
    <aside style={box} aria-label="Debug panel">
      <strong>Debug</strong> · ws: {socket.status} · mode: {socket.mode} · transcribe: {config.mode.transcribe}
      {socket.roomClosed && " · ROOM CLOSED"}
      <div style={{ margin: "6px 0" }}>
        <input placeholder="room code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} style={{ width: 90 }} />{" "}
        <input placeholder="your name" value={name} onChange={(e) => setName(e.target.value)} style={{ width: 120 }} />{" "}
        <button onClick={() => setJoined((j) => !j)} disabled={!code || !name}>{joined ? "Leave" : "Join"}</button>
      </div>
      <div>
        {ptt ? (
          <button
            style={{ padding: "14px 20px", touchAction: "none", userSelect: "none" }}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); void mic.pressStart(); }}
            onPointerUp={mic.pressEnd}
            onPointerLeave={mic.pressEnd}
            onPointerCancel={mic.pressEnd}
            onContextMenu={(e) => e.preventDefault()}
            disabled={!joined}
          >
            {mic.talking ? "Talking…" : "Hold to talk"}
          </button>
        ) : (
          <button style={{ padding: "14px 20px" }} onClick={() => void mic.toggle()} disabled={!joined}>
            {mic.active ? "Stop mic" : "Start mic"}
          </button>
        )}{" "}
        sent captions: {sent}
      </div>
      <div style={{ margin: "6px 0" }}>
        mic level: <progress value={Math.min(1, mic.rms * 4)} max={1} style={{ width: 140 }} /> {mic.rms.toFixed(3)}
      </div>
      <div>partial: {lastPartial || "—"}</div>
      <div>final: {lastFinal || "—"}</div>
      {(mic.error || socket.error) && <div style={{ color: "#fca5a5" }}>{mic.error ?? socket.error}</div>}
    </aside>
  );
}
