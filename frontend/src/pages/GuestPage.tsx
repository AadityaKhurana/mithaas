
import { useEffect, useState, useRef } from "react";
import { useParams } from "react-router-dom";

import Navbar from "../components/Navbar";
import MicButton from "../components/MicButton";
import ChatInput from "../components/ChatInput";
import CaptionCard from "../components/CaptionCard";
import { useTranscribe } from "../audio";

import { MithaasWsClient } from "../ws/wsClient";
import type { ServerMessage } from "../../../shared/types.ts";

type FeedItem = {
  id: string;
  speaker: string;
  text: string;
  type: "spoken" | "typed";
};

function GuestPage() {
  const { code } = useParams<{ code: string }>();

  const normalizedCode = (code ?? "").toUpperCase();
  const wsClient = useRef<MithaasWsClient | null>(null);

  const isValidRoomCode = /^[A-Z0-9]{6}$/.test(normalizedCode);

  const [name, setName] = useState("");
  const [consent, setConsent] = useState(false);
  const [joined, setJoined] = useState(false);
  const [feed, setFeed] = useState<FeedItem[]>([]);

  const [micMode, setMicMode] = useState<
    "open" | "push-to-talk"
  >("open");

  const [connectionStatus, setConnectionStatus] = useState<
    "connected" | "disconnected" | "error"
  >("disconnected");

  const [roomClosed, setRoomClosed] = useState(false);
  const [error, setError] = useState("");
  const [joinedCount, setJoinedCount] = useState<string | null>(null);
  const mic = useTranscribe({
    mode: micMode,
    onCaption: (caption) => wsClient.current?.sendCaption(caption),
  });

  const trimmedName = name.trim();

  const isValidName =
    trimmedName.length >= 2 &&
    trimmedName.length <= 30;

  useEffect(() => {
    return () => {
      wsClient.current?.disconnect();
    };
  }, []);

  function handleServerMessage(message: ServerMessage) {
    if (message.type === "caption") {
      setFeed((previousFeed) => {
        const existingIndex = previousFeed.findIndex(
          (item) => item.id === message.segmentId
        );

        const newItem: FeedItem = {
          id: message.segmentId,
          speaker: message.speaker,
          text: message.text,
          type: "spoken",
        };

        if (existingIndex !== -1) {
          const updatedFeed = [...previousFeed];
          updatedFeed[existingIndex] = newItem;
          return updatedFeed;
        }

        return [...previousFeed, newItem];
      });
    }

    if (message.type === "typed") {
      const id = `reply:${message.serverMs}:${message.speaker}:${message.text}`;
      setFeed((previousFeed) => previousFeed.some((item) => item.id === id) ? previousFeed : [
        ...previousFeed, {
          id,
          speaker: message.speaker,
          text: message.text,
          type: "typed",
        },
      ]);
    }

    if (message.type === "mode") {
      setMicMode(message.mode);
    }

    if (message.type === "presence") {
      if (message.joined) setJoinedCount(message.joined);
    }

    if (message.type === "roomClosed") {
      setRoomClosed(true);
      setFeed([]);
      void mic.stop();
    }
  }

  function handleJoinRoom() {
    if (!isValidName || !consent || !isValidRoomCode) return;

    setError("");
    setName(trimmedName);

    wsClient.current = new MithaasWsClient({
      code: normalizedCode,
      onMessage: handleServerMessage,
      onStatusChange: (status) => {
        setConnectionStatus(
          status === "open" ? "connected" : "disconnected"
        );
      },
      onError: () => {
        setConnectionStatus("error");
      },
    });

    wsClient.current.connect();
    wsClient.current.join(trimmedName, "guest");

    setJoined(true);
  }

  function sendReply(message: string) {
    const sent = wsClient.current?.sendReply(message) ?? false;

    if (!sent) {
      setError("Message could not be sent. Check your connection.");
      return;
    }

    setError("");
  }

  return (
    <div className="guest-page">
      <Navbar />

      {!isValidRoomCode ? (
        <div className="guest-container">
          <div className="guest-card">
            <h2>Invalid Room Code</h2>
            <p>Please check the room link and try again.</p>
          </div>
        </div>
      ) : (
        <>
          <div className="guest-room-info">
            Room Code: <strong>{normalizedCode}</strong>
          </div>

          {!joined ? (
            <div className="guest-container">
              <div className="guest-card">
                <h2>Welcome to Mithaas!</h2>

                <p className="guest-subtitle">
                  Every voice belongs at the table.
                </p>

                <p>Enter your name to join the conversation.</p>

                <input
                  className="guest-name-input"
                  type="text"
                  placeholder="Your name"
                  value={name}
                  maxLength={30}
                  onChange={(e) => setName(e.target.value)}
                />

                <div className="consent-section">
                  <label>
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(e) =>
                        setConsent(e.target.checked)
                      }
                    />
                    I consent to my speech being transcribed and displayed.
                  </label>
                </div>

                <p className="privacy-note">
                  Audio is not saved. Conversation text is deleted
                  when the room closes.
                </p>

                {error && <p className="host-error">{error}</p>}

                <button
                  className="primary-button join-button"
                  onClick={handleJoinRoom}
                  disabled={!isValidName || !consent}
                >
                  Join Room
                </button>
              </div>
            </div>
          ) : (
            <div className="guest-container">
              <div className="guest-welcome">
                <h2>Welcome, {name}!</h2>
                <p>
                  You have joined room {normalizedCode}.
                </p>
              </div>

              <div className="connection-status">
                <span className="status-dot" />
                Connection status: {connectionStatus}
                {joinedCount !== null && (
                  <span> · Joined: {joinedCount}</span>
                )}
              </div>

              {error && <div className="host-error">{error}</div>}

              {roomClosed ? (
                <div className="guest-card">
                  <h3>This room has been closed.</h3>
                  <p>The conversation has ended.</p>
                </div>
              ) : (
                <>
                  <div className="guest-card microphone-section">
                    <h3>Microphone</h3>

                    <label className="mode-selector">
                      Microphone Mode:
                      <select value={micMode} disabled>
                        <option value="open">Open Mode</option>
                        <option value="push-to-talk">
                          Push-to-talk
                        </option>
                      </select>
                    </label>

                    <p className="mic-status">
                      Microphone status:{" "}
                      <strong>
                        {(micMode === "push-to-talk" ? mic.talking : mic.active) ? "Active" : "Inactive"}
                      </strong>
                    </p>

                    <div className="mic-button-wrapper">
                      <MicButton
                        mode={micMode}
                        isRecording={micMode === "push-to-talk" ? mic.talking : mic.active}
                        disabled={connectionStatus !== "connected"}
                        onToggle={() => void mic.toggle()}
                        onPressStart={() => void mic.pressStart()}
                        onPressEnd={mic.pressEnd}
                      />
                    </div>

                    {mic.error && <p role="alert" className="host-error">{mic.error}</p>}
                  </div>

                  <div className="guest-card">
                    <h3>Send a typed reply</h3>
                    <ChatInput onSend={sendReply} disabled={connectionStatus !== "connected"} />
                  </div>

                  <div className="guest-card">
                    <h3>Conversation Feed</h3>

                    <div className="guest-feed">
                      {feed.length === 0 ? (
                        <p>Waiting for conversation...</p>
                      ) : (
                        feed.map((item) => (
                          <CaptionCard
                            key={item.id}
                            speaker={item.speaker}
                            text={item.text}
                            type={item.type}
                          />
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default GuestPage;
