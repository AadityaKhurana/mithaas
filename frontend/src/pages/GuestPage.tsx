
import { useEffect, useLayoutEffect, useState, useRef } from "react";
import { useParams } from "react-router-dom";

import Navbar from "../components/Navbar";
import MicButton from "../components/MicButton";
import ChatInput from "../components/ChatInput";
import SpeakerTile from "../components/SpeakerTile";
import TranscriptRows from "../components/TranscriptRows";
import { getLiveSpeakerGrid, toTranscriptTurn, updateTranscript, type TranscriptTurn } from "../components/transcript";
import RoomStatus, { type RoomConnection } from "../components/RoomStatus";
import { useTranscribe } from "../audio";

import { MithaasWsClient } from "../ws/wsClient";
import type { ServerMessage } from "../../../shared/types.ts";

function GuestPage() {
  const { code } = useParams<{ code: string }>();

  const normalizedCode = (code ?? "").toUpperCase();
  const wsClient = useRef<MithaasWsClient | null>(null);

  const isValidRoomCode = /^[A-Z0-9]{6}$/.test(normalizedCode);

  const [name, setName] = useState("");
  const [consent, setConsent] = useState(false);
  const [joined, setJoined] = useState(false);
  const [feed, setFeed] = useState<TranscriptTurn[]>([]);
  const [, refreshSpeakerActivity] = useState(0);
  const feedRef = useRef<HTMLDivElement>(null);
  const liveGrid = getLiveSpeakerGrid(feed, performance.now());
  const gridExpiry = liveGrid?.expiresAt;
  const history = liveGrid?.history ?? feed;

  useEffect(() => {
    if (gridExpiry === undefined) return;
    const timeout = window.setTimeout(() => refreshSpeakerActivity((value) => value + 1), Math.ceil(gridExpiry - performance.now()));
    return () => window.clearTimeout(timeout);
  }, [gridExpiry]);

  useLayoutEffect(() => {
    const transcript = feedRef.current;
    if (transcript) transcript.scrollTop = transcript.scrollHeight;
  }, [history]);

  const [micMode, setMicMode] = useState<
    "open" | "push-to-talk"
  >("open");

  const [connectionStatus, setConnectionStatus] = useState<RoomConnection>("disconnected");

  const [roomClosed, setRoomClosed] = useState(false);
  const [error, setError] = useState("");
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
    if (message.type === "caption" || message.type === "typed") {
      const turn = { ...toTranscriptTurn(message), receivedAt: performance.now() };
      setFeed((previous) => updateTranscript(previous, turn));
    }

    if (message.type === "mode") {
      setMicMode(message.mode);
      setConnectionStatus("open");
    }

    if (message.type === "presence" && message.joined === trimmedName) {
      setConnectionStatus("open");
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
      onStatusChange: (status) => setConnectionStatus(status === "open" ? "connecting" : status),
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

  const isSpeaking = micMode === "push-to-talk" ? mic.talking : mic.active;
  const micMessage = mic.error && /subscriptionrequired|needs a subscription|not subscribed/i.test(mic.error)
    ? "Microphone captions are temporarily unavailable. You can still type a reply."
    : mic.error;
  const canParticipate = connectionStatus === "open" && !roomClosed;

  return (
    <div className="guest-page">
      <Navbar />
      <main className="guest-container page-shell">
        {!isValidRoomCode ? (
          <section className="surface state-card guest-join">
            <h1>Invalid room code</h1>
            <p>Ask your host for a fresh invite link or scan their QR code again.</p>
          </section>
        ) : !joined ? (
          <section className="surface guest-join">
            <p className="section-label">Room <span className="room-code-inline">{normalizedCode}</span></p>
            <h1>Join the conversation.</h1>
            <p className="guest-intro">Enter the name your table should see beside your captions and replies.</p>
            <form className="join-form" onSubmit={(event) => { event.preventDefault(); handleJoinRoom(); }}>
              <label className="field-label" htmlFor="guest-name">Display name</label>
              <input id="guest-name" placeholder="Your name" autoComplete="nickname" value={name} maxLength={30} onChange={(event) => setName(event.target.value)} />
              <label className="consent-section">
                <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
                <span>I agree to have my speech transcribed and shown in this room.</span>
              </label>
              <p className="field-note">Audio isn’t saved. Saved conversation text is deleted when the host closes the room.</p>
              {error && <p className="notice notice-error" role="alert">{error}</p>}
              <button className="primary-button join-button" type="submit" disabled={!isValidName || !consent}>Join room <span aria-hidden="true">↗</span></button>
            </form>
          </section>
        ) : (
          <>
            <div className="page-heading">
              <div>
                <p className="section-label">Room <span className="room-code-inline">{normalizedCode}</span></p>
                <h1>Conversation</h1>
                <p className="guest-display-name">Joined as <strong>{name}</strong></p>
              </div>
              <RoomStatus status={connectionStatus} closed={roomClosed} />
            </div>
            {roomClosed ? (
              <section className="surface state-card">
                <h2>This room has been closed.</h2>
                <p>The conversation has ended.</p>
              </section>
            ) : (
              <div className="guest-workspace">
                <div className="guest-actions">
                  <section className="surface guest-card">
                    <h2>Type a reply</h2>
                    <ChatInput onSend={sendReply} disabled={!canParticipate} />
                    {error && <p className="notice notice-error" role="alert">{error}</p>}
                  </section>
                  <section className="surface guest-card">
                    <div className="microphone-heading">
                      <div>
                        <h2>Microphone</h2>
                        <p className="field-note">{micMode === "push-to-talk" ? "Hold the button while you speak." : "Tap to start or stop live captions."}</p>
                      </div>
                      {isSpeaking && <span className="mic-live" role="status">Listening</span>}
                    </div>
                    <MicButton
                      mode={micMode}
                      isRecording={isSpeaking}
                      disabled={!canParticipate}
                      onToggle={() => void mic.toggle()}
                      onPressStart={() => void mic.pressStart()}
                      onPressEnd={mic.pressEnd}
                    />
                    {micMessage && <p role="alert" className="notice notice-error">{micMessage}</p>}
                  </section>
                </div>
                <section className="surface guest-card guest-transcript" aria-labelledby="guest-feed-title">
                  <h2 id="guest-feed-title">Conversation feed</h2>
                  {liveGrid && (
                    <div className="speaker-grid" role="group" aria-label="Live speakers">
                      {liveGrid.tiles.map(({ speaker, current, turns }) => (
                        <SpeakerTile key={speaker} speaker={current.speaker} turns={turns} />
                      ))}
                    </div>
                  )}
                  <div className="guest-feed" ref={feedRef} tabIndex={0} role="log" aria-labelledby="guest-feed-title" aria-relevant="additions">
                    {feed.length === 0 ? (
                      <p className="field-note">Captions and typed replies will appear here.</p>
                    ) : <TranscriptRows turns={history} />}
                  </div>
                </section>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

export default GuestPage;
