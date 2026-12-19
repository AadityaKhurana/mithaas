import { useState, useEffect, useRef } from "react";
import { useParams } from "react-router-dom";

import Navbar from "../components/Navbar";
import CaptionCard from "../components/CaptionCard";
import RoomStatus, { type RoomConnection } from "../components/RoomStatus";

import { MithaasWsClient } from "../ws/wsClient";
import type { ServerMessage } from "../../../shared/types.ts";
import { config } from "../config";

type Turn = {
  segmentId: string;
  speaker: string;
  colour: string;
  text: string;
  type: "spoken" | "typed";
  isPartial: boolean;
  startMs: number;
};

function ScreenPage() {
  const { code } = useParams<{ code: string }>();

  const normalizedCode = (code ?? "").toUpperCase();
  const isValidRoomCode = /^[A-Z0-9]{6}$/.test(normalizedCode);

  const [turns, setTurns] = useState<Turn[]>([]);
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

        if (message.type === "caption") {
          handleCaption({
            segmentId: message.segmentId,
            speaker: message.speaker,
            colour: message.colour,
            text: message.text,
            isPartial: message.isPartial,
            startMs: message.startMs,
          });
        }

        if (message.type === "typed") {
          handleTypedReply(message.speaker, message.text, message.serverMs);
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

  // Add or update a spoken caption.
  function handleCaption(newCaption: Omit<Turn, "type">) {
    setTurns((previousTurns) => {
      const existingIndex = previousTurns.findIndex(
        (turn) => turn.segmentId === newCaption.segmentId
      );

      if (existingIndex !== -1) {
        // Never let an old partial overwrite a finalized caption.
        if (
          !previousTurns[existingIndex].isPartial &&
          newCaption.isPartial
        ) {
          return previousTurns;
        }

        const updatedTurns = [...previousTurns];

        updatedTurns[existingIndex] = {
          ...updatedTurns[existingIndex],
          ...newCaption,
        };

        return updatedTurns
          .sort((a, b) => a.startMs - b.startMs)
          .slice(-10);
      }

      const newTurn: Turn = {
        ...newCaption,
        type: "spoken",
      };

      return [...previousTurns, newTurn]
        .sort((a, b) => a.startMs - b.startMs)
        .slice(-10);
    });
  }

  // Add a typed reply received from the server.
  function handleTypedReply(speaker: string, text: string, serverMs = Date.now()) {
    const newTurn: Turn = {
      segmentId: `reply:${serverMs}:${speaker}:${text}`,
      speaker,
      colour: "#333333",
      text,
      type: "typed",
      isPartial: false,
      startMs: serverMs,
    };

    setTurns((previousTurns) => {
      if (previousTurns.some((turn) => turn.segmentId === newTurn.segmentId)) return previousTurns;
      return [...previousTurns, newTurn].sort((a, b) => a.startMs - b.startMs).slice(-10);
    });
  }

  function handleWrongSpeaker(segmentId: string) {
    if (reportedTurns.includes(segmentId)) return;
    wsClient.current?.sendMetric("WrongSpeaker", 1);
    setReportedTurns((previous) => [...previous, segmentId]);
  }

  // Demo caption uses a stable ID for partial and final versions.
  const demoSegmentId = "demo-1";

  function addPartialCaption() {
    handleCaption({
      segmentId: demoSegmentId,
      speaker: "Asha",
      colour: "#E4572E",
      text: "Can you pass",
      isPartial: true,
      startMs: Date.now(),
    });
  }

  function addFinalCaption() {
    handleCaption({
      segmentId: demoSegmentId,
      speaker: "Asha",
      colour: "#E4572E",
      text: "Can you pass the salt?",
      isPartial: false,
      startMs: Date.now(),
    });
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
                    <button className="secondary-button" onClick={addPartialCaption}>Add partial caption</button>
                    <button className="secondary-button" onClick={addFinalCaption}>Finalize caption</button>
                    <button className="secondary-button" onClick={() => handleTypedReply("Ravi", "Yes, here you go!")}>Add typed reply</button>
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
                    ) : turns.map((turn) => (
                      <div className="screen-turn" key={turn.segmentId}>
                        <CaptionCard speaker={turn.speaker} colour={turn.type === "spoken" ? turn.colour : undefined} text={turn.text} type={turn.type} isPartial={turn.isPartial} />
                        {turn.type === "spoken" && !turn.isPartial && (
                          <button
                            className="wrong-speaker-button"
                            onClick={() => handleWrongSpeaker(turn.segmentId)}
                            disabled={reportedTurns.includes(turn.segmentId)}
                          >
                            {reportedTurns.includes(turn.segmentId) ? "Reported" : "Wrong speaker?"}
                          </button>
                        )}
                      </div>
                    ))}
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
