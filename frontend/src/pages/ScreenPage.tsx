
import { useState, useEffect, useRef } from "react";
import { useParams } from "react-router-dom";

import Navbar from "../components/Navbar";
import CaptionCard from "../components/CaptionCard";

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

  const [connectionStatus, setConnectionStatus] = useState<
    "connected" | "disconnected" | "error"
  >("disconnected");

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

      onStatusChange: (status) => {
        if (status === "open") {
          setConnectionStatus("connected");
        } else if (status === "connecting" || status === "reconnecting") {
          setConnectionStatus("disconnected");
        } else {
          setConnectionStatus("disconnected");
        }
      },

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

      {!isValidRoomCode ? (
        <div className="screen-header">
          <h2 className="room-label">Invalid Room Code</h2>
        </div>
      ) : (
        <>
          <div className="screen-header">
            <h2 className="room-label">
              Room: {normalizedCode}
            </h2>
          </div>

          <div className="connection-status">
            <span className="status-dot" />
            Connection status: {connectionStatus}
          </div>

          {roomClosed && (
            <div className="host-error">
              This room has been closed.
            </div>
          )}

          {/* Demo controls */}
          {config.isDev && !roomClosed && <div className="test-controls">
            <h3>Test Controls</h3>

            <button
              className="primary-button"
              onClick={addPartialCaption}
            >
              Add Partial Caption
            </button>

            <button
              className="primary-button"
              onClick={addFinalCaption}
            >
              Finalize Caption
            </button>

            <button
              className="secondary-button"
              onClick={() =>
                handleTypedReply("Ravi", "Yes, here you go!")
              }
            >
              Add Typed Reply
            </button>
          </div>}

          <h3>Conversation</h3>

          <div
            className="conversation-panel"
            ref={feedRef}
            onScroll={handleFeedScroll}
          >
            {turns.length === 0 ? (
              <p>Waiting for captions...</p>
            ) : (
              turns.map((turn) => (
                <div key={turn.segmentId}>
                  <CaptionCard
                    speaker={turn.speaker}
                    colour={turn.colour}
                    text={turn.text}
                    type={turn.type}
                    isPartial={turn.isPartial}
                  />

                  {turn.type === "spoken" && !turn.isPartial && (
                    <button
                      className="wrong-speaker-button"
                      onClick={() =>
                        handleWrongSpeaker(turn.segmentId)
                      }
                      disabled={reportedTurns.includes(turn.segmentId)}
                    >
                      {reportedTurns.includes(turn.segmentId)
                        ? "Reported"
                        : "Wrong speaker?"}
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          <p className="scroll-status">
            {autoScroll
              ? "Live scrolling enabled"
              : "Auto-scroll paused. Scroll to the bottom to resume."}
          </p>
        </>
      )}
    </div>
  );
}

export default ScreenPage;
