import { useState, useEffect, useRef } from "react";
import { useParams } from "react-router-dom";

import Navbar from "../components/Navbar";
import TranscriptRows from "../components/TranscriptRows";
import { toTranscriptTurn, updateTranscript, type TranscriptTurn } from "../components/transcript";
import RoomStatus, { type RoomConnection } from "../components/RoomStatus";

import { MithaasWsClient } from "../ws/wsClient";
import type { ServerMessage } from "../../../shared/types.ts";
import { config } from "../config";

function ScreenPage() {
  const { code } = useParams<{ code: string }>();

  const normalizedCode = (code ?? "").toUpperCase();
  const isValidRoomCode = /^[A-Z0-9]{6}$/.test(normalizedCode);

  const [turns, setTurns] = useState<TranscriptTurn[]>([]);
  const [reportedTurns, setReportedTurns] = useState<string[]>([]);
  const [roomClosed, setRoomClosed] = useState(false);

  const [connectionStatus, setConnectionStatus] = useState<RoomConnection>("disconnected");
  const [largeText, setLargeText] = useState(false);

  const wsClient = useRef<MithaasWsClient | null>(null);

  // Auto-scroll state and feed reference.
  const feedRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(true);

  // Automatically scroll when new turns arrive.
  useEffect(() => {
    if (autoScroll && feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [turns, autoScroll]);

  // Connect the screen to the room.
  useEffect(() => {
    if (!isValidRoomCode) return;

    setRoomClosed(false);

    const client = new MithaasWsClient({
      code: normalizedCode,

      onMessage: (message: ServerMessage) => {
        if (message.type === "mode" || (message.type === "presence" && message.joined === "Dinner Screen")) {
          setConnectionStatus("open");
        }

        if (message.type === "caption" || message.type === "typed") {
          addTurn(toTranscriptTurn(message));
        }

        if (message.type === "roomClosed") {
          setRoomClosed(true);
          setTurns([]);
          setReportedTurns([]);
        }
      },

      onStatusChange: (status) => setConnectionStatus(status === "open" ? "connecting" : status),
      onError: () => {
        setConnectionStatus("error");
      },
    });

    wsClient.current = client;

    client.connect();
    client.join("Dinner Screen", "screen");

    return () => {
      client.disconnect();

      if (wsClient.current === client) {
        wsClient.current = null;
      }
    };
  }, [normalizedCode, isValidRoomCode]);

  // Pause auto-scroll when the user scrolls upwards.
  function handleFeedScroll() {
    const feed = feedRef.current;

    if (!feed) return;

    const isAtBottom =
      feed.scrollHeight - feed.scrollTop - feed.clientHeight < 30;

    setAutoScroll(isAtBottom);
  }

  function addTurn(turn: TranscriptTurn) {
    setTurns((previous) => {
      const next = updateTranscript(previous, turn);
      return next === previous ? previous : next.slice(-10);
    });
  }

  function handleWrongSpeaker(segmentId: string) {
    if (reportedTurns.includes(segmentId)) return;
    wsClient.current?.sendMetric("WrongSpeaker", 1);
    setReportedTurns((previous) => [...previous, segmentId]);
  }

  function addDemoCaption(isPartial: boolean) {
    const now = Date.now();
    addTurn(toTranscriptTurn({
      type: "caption",
      segmentId: "demo-1",
      speaker: "Asha",
      colour: "#E4572E",
      text: isPartial ? "Can you pass" : "Can you pass the salt?",
      isPartial,
      startMs: now,
      endMs: now + 500,
      serverMs: now,
    }));
  }

  return (
    <div className="screen-page">
      <Navbar />
      <main className="screen-container page-shell">
        {!isValidRoomCode ? (
          <section className="surface state-card">
            <h1>Invalid room code</h1>
            <p>Open the shared-screen link from the host dashboard.</p>
          </section>
        ) : (
          <>
            <div className="page-heading screen-heading">
              <div>
                <p className="section-label">Shared screen · <span className="room-code-inline">{normalizedCode}</span></p>
                <h1>Live captions</h1>
              </div>
              <RoomStatus status={connectionStatus} closed={roomClosed} />
            </div>
            {roomClosed ? (
              <section className="surface state-card">
                <h2>This room has been closed.</h2>
                <p>The conversation has ended.</p>
              </section>
            ) : (
              <>
                {config.isDev && <details className="test-controls">
                  <summary>Caption demo controls</summary>
                  <div className="test-actions">
                    <button className="secondary-button" onClick={() => addDemoCaption(true)}>Add partial caption</button>
                    <button className="secondary-button" onClick={() => addDemoCaption(false)}>Finalize caption</button>
                    <button className="secondary-button" onClick={() => addTurn(toTranscriptTurn({ type: "typed", speaker: "Ravi", text: "Yes, here you go!", serverMs: Date.now() }))}>Add typed reply</button>
                  </div>
                </details>}

                <section className="screen-transcript" aria-labelledby="transcript-heading">
                  <div className="transcript-toolbar">
                    <h2 id="transcript-heading">Conversation</h2>
                    <button className="secondary-button size-toggle" aria-pressed={largeText} onClick={() => setLargeText((value) => !value)}>
                      <span aria-hidden="true">Aa</span> Large text
                    </button>
                  </div>
                  <div
                    className="conversation-panel"
                    data-large-text={largeText}
                    ref={feedRef}
                    onScroll={handleFeedScroll}
                    tabIndex={0}
                    role="log"
                    aria-labelledby="transcript-heading"
                    aria-relevant="additions"
                  >
                    {turns.length === 0 ? (
                      <div className="screen-empty">
                        <div className="empty-captions-icon" aria-hidden="true"><i /><i /><i /></div>
                        <h3>Waiting for conversation</h3>
                        <p>Live captions and typed replies will appear here as guests participate.</p>
                      </div>
                    ) : <TranscriptRows turns={turns} onReport={handleWrongSpeaker} reported={reportedTurns} />}
                  </div>
                  {!autoScroll && <div className="transcript-footer">
                    <span>Live scrolling paused</span>
                    <button className="secondary-button" onClick={() => setAutoScroll(true)}>Jump to latest <span aria-hidden="true">↓</span></button>
                  </div>}
                </section>
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}

export default ScreenPage;
