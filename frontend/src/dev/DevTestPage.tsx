import { useEffect, useRef, useState } from "react";
import type {
  ConnectionRole,
  RoomMode,
  ServerMessage,
} from "../../../shared/types.ts";
import { config } from "../config";
import {
  emitMockCaptions,
  startMicCapture,
  startTranscribeStream,
  type MicCaptureHandle,
  type TranscribeStreamHandle,
} from "../audio";
import { MithaasWsClient, type WsStatus } from "../ws";

interface FeedItem {
  id: string;
  kind: "caption" | "typed" | "system";
  speaker?: string;
  colour?: string;
  text: string;
  isPartial?: boolean;
  serverMs: number;
}

export default function DevTestPage() {
  const [wsUrl, setWsUrl] = useState(config.wsUrl);
  const [roomCode, setRoomCode] = useState("ABC123");
  const [displayName, setDisplayName] = useState("Guest 1");
  const [role, setRole] = useState<ConnectionRole>("guest");
  const [wsStatus, setWsStatus] = useState<WsStatus>("disconnected");
  const [roomMode, setRoomMode] = useState<RoomMode>("open");
  const [micActive, setMicActive] = useState(false);
  const [rms, setRms] = useState(0);
  const [chunkCount, setChunkCount] = useState(0);
  const [replyText, setReplyText] = useState("");
  const [mockSpeechText, setMockSpeechText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [feed, setFeed] = useState<FeedItem[]>([]);

  const wsRef = useRef<MithaasWsClient | null>(null);
  const micRef = useRef<MicCaptureHandle | null>(null);
  const transcribeRef = useRef<TranscribeStreamHandle | null>(null);
  const cancelMockRef = useRef<(() => void) | null>(null);
  // Monotonic session token prevents a quick PTT tap+release from leaving a session open.
  const audioSessionRef = useRef(0);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) {
        void stopAudioPipeline();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      void stopAudioPipeline();
      wsRef.current?.disconnect();
    };
  }, []);

  function appendSystem(text: string) {
    setFeed((prev) => [
      ...prev,
      {
        id: `sys-${Date.now()}-${Math.random()}`,
        kind: "system",
        text,
        serverMs: Date.now(),
      },
    ]);
  }

  function handleServerMessage(msg: ServerMessage) {
    switch (msg.type) {
      case "caption":
        setFeed((prev) => {
          const idx = prev.findIndex(
            (item) => item.kind === "caption" && item.id === msg.segmentId
          );
          const nextItem: FeedItem = {
            id: msg.segmentId,
            kind: "caption",
            speaker: msg.speaker,
            colour: msg.colour,
            text: msg.text,
            isPartial: msg.isPartial,
            serverMs: msg.serverMs,
          };
          if (idx === -1) {
            return [...prev, nextItem];
          }
          // Never let a stale partial overwrite a locked final caption.
          if (prev[idx].isPartial === false && nextItem.isPartial === true) {
            return prev;
          }
          const copy = prev.slice();
          copy[idx] = nextItem;
          return copy;
        });
        break;
      case "typed":
        setFeed((prev) => [
          ...prev,
          {
            id: `typed-${msg.serverMs}-${Math.random()}`,
            kind: "typed",
            speaker: msg.speaker,
            text: msg.text,
            serverMs: msg.serverMs,
          },
        ]);
        break;
      case "presence":
        appendSystem(`${msg.joined} joined`);
        break;
      case "mode":
        setRoomMode(msg.mode);
        appendSystem(`Mode set to ${msg.mode}`);
        break;
      case "roomClosed":
        appendSystem("Room closed by host");
        void stopAudioPipeline();
        break;
    }
  }

  function handleConnect() {
    setError(null);
    wsRef.current?.disconnect();
    const client = new MithaasWsClient({
      url: wsUrl,
      code: roomCode,
      onStatusChange: setWsStatus,
      onMessage: handleServerMessage,
      onError: (err) => setError(err.message),
    });
    wsRef.current = client;
    client.connect();
    // Queue join once socket opens (also re-sent on reconnect)
    client.join(displayName, role);
  }

  function handleDisconnect() {
    void stopAudioPipeline();
    wsRef.current?.disconnect();
    wsRef.current = null;
  }

  async function stopAudioPipeline() {
    // Invalidate any in-flight startMicCapture/startTranscribeStream call.
    audioSessionRef.current += 1;
    cancelMockRef.current?.();
    cancelMockRef.current = null;
    const mic = micRef.current;
    micRef.current = null;
    if (mic) {
      await mic.stop();
    }
    const transcribe = transcribeRef.current;
    transcribeRef.current = null;
    if (transcribe) {
      await transcribe.stop();
    }
    setMicActive(false);
    setRms(0);
  }

  // Called strictly from a user tap/click.
  // Starts mic capture immediately so iOS Safari keeps AudioContext inside the tap gesture.
  async function handleStartMic() {
    setError(null);
    setChunkCount(0);
    const sessionId = ++audioSessionRef.current;
    try {
      const mic = await startMicCapture({
        onChunk: ({ pcm, rms: chunkRms }) => {
          if (audioSessionRef.current !== sessionId) {
            return;
          }
          setRms(chunkRms);
          setChunkCount((count) => count + 1);
          transcribeRef.current?.pushAudio(pcm, chunkRms);
        },
      });
      if (audioSessionRef.current !== sessionId) {
        // Released/cancelled while getUserMedia was pending — close immediately.
        await mic.stop();
        return;
      }
      micRef.current = mic;
      setMicActive(true);

      if (config.mode.transcribe === "real") {
        const transcribe = await startTranscribeStream({
          onCaption: (caption) => {
            wsRef.current?.sendCaption(caption);
          },
          onError: (err) => setError(`Transcribe error: ${err.message}`),
          onClose: () => {
            if (audioSessionRef.current === sessionId) {
              setMicActive(false);
            }
          },
        });
        if (audioSessionRef.current !== sessionId) {
          await transcribe.stop();
          return;
        }
        transcribeRef.current = transcribe;
      }
    } catch (err) {
      if (audioSessionRef.current === sessionId) {
        await stopAudioPipeline();
        setError(err instanceof Error ? err.message : String(err));
      }
    }
  }

  function handleSimulateSpeech() {
    const text = mockSpeechText.trim();
    if (!text) {
      return;
    }
    if (!wsRef.current || wsStatus !== "open") {
      setError("Connect to WebSocket before simulating speech.");
      return;
    }
    setMockSpeechText("");
    cancelMockRef.current?.();
    cancelMockRef.current = emitMockCaptions({
      text,
      partialIntervalMs: 250,
      onCaption: (caption) => {
        wsRef.current?.sendCaption(caption);
      },
    });
  }

  function handleSendReply() {
    const text = replyText.trim();
    if (!text) {
      return;
    }
    if (wsRef.current?.sendReply(text)) {
      setReplyText("");
    } else {
      setError("Connect to WebSocket before sending a reply.");
    }
  }

  function handleToggleMode() {
    const next: RoomMode = roomMode === "open" ? "push-to-talk" : "open";
    wsRef.current?.setMode(next);
  }

  function handleCloseRoom() {
    wsRef.current?.closeRoom();
  }

  return (
    <main style={{ fontFamily: "system-ui, sans-serif", maxWidth: 760, margin: "0 auto", padding: 16 }}>
      <h1>Mithaas — Person A Dev Harness</h1>
      <p style={{ color: "#555", fontSize: 14 }}>
        Dev-only test page for audio capture (16 kHz PCM), Amazon Transcribe streaming (en-IN),
        and the WebSocket client. Caption text is never logged; audio is never stored.
      </p>

      {error && (
        <div style={{ background: "#fee2e2", color: "#991b1b", padding: 10, borderRadius: 6, marginBottom: 12 }}>
          {error}
        </div>
      )}

      <section style={{ display: "grid", gap: 8, padding: 12, border: "1px solid #ddd", borderRadius: 8, marginBottom: 12 }}>
        <label>
          WebSocket URL:{" "}
          <input
            style={{ width: "100%" }}
            value={wsUrl}
            onChange={(e) => setWsUrl(e.target.value)}
          />
        </label>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <label>
            Room code:{" "}
            <input
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
              style={{ width: 100 }}
            />
          </label>
          <label>
            Display name:{" "}
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </label>
          <label>
            Role:{" "}
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as ConnectionRole)}
            >
              <option value="guest">guest</option>
              <option value="host">host</option>
              <option value="screen">screen</option>
            </select>
          </label>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button onClick={handleConnect} disabled={wsStatus === "open"}>
            Connect
          </button>
          <button onClick={handleDisconnect} disabled={wsStatus === "disconnected"}>
            Disconnect
          </button>
          <span>
            Status: <strong>{wsStatus}</strong>
          </span>
          <span>
            Mode: <strong>{roomMode}</strong>
          </span>
          <button onClick={handleToggleMode} disabled={wsStatus !== "open"}>
            Toggle Mode
          </button>
          <button onClick={handleCloseRoom} disabled={wsStatus !== "open"}>
            Close Room
          </button>
        </div>
      </section>

      <section style={{ display: "grid", gap: 8, padding: 12, border: "1px solid #ddd", borderRadius: 8, marginBottom: 12 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {roomMode === "push-to-talk" ? (
            <button
              onPointerDown={() => void handleStartMic()}
              onPointerUp={() => void stopAudioPipeline()}
              onPointerLeave={() => void stopAudioPipeline()}
              onPointerCancel={() => void stopAudioPipeline()}
            >
              {micActive ? "Release to Stop (PTT)" : "Hold to Talk (PTT)"}
            </button>
          ) : !micActive ? (
            <button onClick={() => void handleStartMic()}>
              Start Mic (user tap)
            </button>
          ) : (
            <button onClick={() => void stopAudioPipeline()}>
              Stop Mic
            </button>
          )}
          <span style={{ fontSize: 13 }}>RMS: {rms.toFixed(3)}</span>
        </div>
        <div style={{ height: 10, background: "#e5e7eb", borderRadius: 4, overflow: "hidden" }}>
          <div
            style={{
              height: "100%",
              width: `${Math.min(100, Math.round(rms * 400))}%`,
              background: "#2563eb",
              transition: "width 80ms linear",
            }}
          />
        </div>
      </section>

      <section style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        <input
          style={{ flex: 1, minWidth: 200 }}
          placeholder="Mock Transcribe: type sentence to emit fake partials → final"
          value={mockSpeechText}
          onChange={(e) => setMockSpeechText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              handleSimulateSpeech();
            }
          }}
        />
        <button onClick={handleSimulateSpeech} disabled={wsStatus !== "open"}>
          Simulate Caption ({config.mode.transcribe})
        </button>
      </section>

      <section style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <input
          style={{ flex: 1 }}
          placeholder="Type a reply..."
          value={replyText}
          onChange={(e) => setReplyText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              handleSendReply();
            }
          }}
        />
        <button onClick={handleSendReply} disabled={wsStatus !== "open"}>
          Send Reply
        </button>
      </section>

      <section style={{ border: "1px solid #ddd", borderRadius: 8, padding: 12, minHeight: 200 }}>
        <h2 style={{ fontSize: 16, marginTop: 0 }}>Live Feed</h2>
        {feed.length === 0 && (
          <p style={{ color: "#777", fontSize: 14 }}>No messages yet.</p>
        )}
        {feed.map((item) => {
          if (item.kind === "system") {
            return (
              <p key={item.id} style={{ color: "#666", fontSize: 12, margin: "4px 0" }}>
                • {item.text}
              </p>
            );
          }
          return (
            <p
              key={item.id}
              style={{
                margin: "6px 0",
                fontStyle: item.isPartial ? "italic" : "normal",
                opacity: item.isPartial ? 0.75 : 1,
              }}
            >
              <strong style={{ color: item.colour ?? "#111" }}>
                {item.speaker}
                {item.kind === "typed" ? " (typed)" : ""}:
              </strong>{" "}
              {item.text}
            </p>
          );
        })}
      </section>

      <aside
        aria-label="Debug overlay"
        style={{
          position: "fixed",
          right: 12,
          bottom: 12,
          background: "rgba(17, 24, 39, 0.92)",
          color: "#f9fafb",
          fontFamily: "ui-monospace, monospace",
          fontSize: 12,
          padding: "10px 12px",
          borderRadius: 8,
          minWidth: 190,
          lineHeight: 1.5,
        }}
      >
        <div style={{ fontWeight: 700, marginBottom: 4 }}>Debug Overlay</div>
        <div>mic level: {rms.toFixed(3)}</div>
        <div>chunks: {chunkCount}</div>
        <div>ws: {config.mode.ws}</div>
        <div>transcribe: {config.mode.transcribe}</div>
        <div>http: {config.mode.http}</div>
      </aside>
    </main>
  );
}
