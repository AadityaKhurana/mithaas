import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";

import { config } from "../config";
import { MithaasWsClient } from "../ws/wsClient";
import type { CreateRoomResponse, RoomMode, ServerMessage } from "../../../shared/types.ts";

import Navbar from "../components/Navbar";
import QRCodeDisplay from "../components/QRCodeDisplay";
import RoomStatus, { type RoomConnection } from "../components/RoomStatus";

async function createRoom(): Promise<CreateRoomResponse> {
  const response = await fetch(`${config.httpUrl}/rooms`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    throw new Error("Failed to create room");
  }

  const room = await response.json() as Partial<CreateRoomResponse>;
  if (
    !room.code || !/^[A-HJ-NP-Z2-9]{6}$/.test(room.code) ||
    !room.hostToken || !/^[A-Za-z0-9_-]{43}$/.test(room.hostToken) ||
    !room.joinUrl || !room.screenUrl || room.roomId !== room.code ||
    (room.mode !== "open" && room.mode !== "push-to-talk")
  ) {
    throw new Error("Unexpected room response");
  }
  return room as CreateRoomResponse;
}

function HostPage() {
  const wsClient = useRef<MithaasWsClient | null>(null);

  const [roomCode, setRoomCode] = useState("");
  const [guestUrl, setGuestUrl] = useState("");
  const [screenUrl, setScreenUrl] = useState("");
  const [qrCode, setQrCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<RoomMode>("open");
  const [roomClosed, setRoomClosed] = useState(false);
  const [hostJoined, setHostJoined] = useState(false);
  const [error, setError] = useState("");
  const [connectionStatus, setConnectionStatus] = useState<RoomConnection>("disconnected");
  const [copyStatus, setCopyStatus] = useState("");

  useEffect(() => {
    return () => {
      wsClient.current?.disconnect();
    };
  }, []);

  async function handleCreateRoom() {
    setLoading(true);
    setError("");

    try {
      const room = await createRoom();
      const qr = await QRCode.toDataURL(room.joinUrl);

      wsClient.current?.disconnect();

      setRoomCode(room.code);
      setGuestUrl(room.joinUrl);
      setScreenUrl(room.screenUrl);
      setQrCode(qr);
      setCopyStatus("");
      setMode(room.mode);
      setRoomClosed(false);
      setHostJoined(false);
      setConnectionStatus("disconnected");

      wsClient.current = new MithaasWsClient({
        code: room.code,

        onMessage: (message: ServerMessage) => {
          if (message.type === "roomClosed") {
            setRoomClosed(true);
            setHostJoined(false);
            setQrCode("");
          }

          if (message.type === "mode") {
            setMode(message.mode);
            setHostJoined(true);
          }
        },

        onStatusChange: (status) => {
          setConnectionStatus(status);
          if (status !== "open") setHostJoined(false);
        },

        onError: () => {
          setConnectionStatus("error");
        },
      });

      wsClient.current.join("Host", "host", room.hostToken);
      wsClient.current.connect();
    } catch {
      setError("Could not create room. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function handleModeChange(newMode: RoomMode) {
    const sent = wsClient.current?.setMode(newMode) ?? false;

    if (!sent) {
      setError("Mode could not be updated. Check the connection.");
    } else {
      setError("");
    }
  }

  function handleCloseRoom() {
    const sent = wsClient.current?.closeRoom() ?? false;

    if (!sent) {
      setError("Could not close room. Check the connection.");
      return;
    }

    setError("");
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(guestUrl);
      setCopyStatus("Invite link copied.");
    } catch {
      setCopyStatus("Copy the invite link from the open invite page.");
    }
  }

  const startButton = (
    <button className="primary-button create-room-button" onClick={handleCreateRoom} disabled={loading}>
      {loading ? "Creating room…" : roomClosed ? "Create another room" : "Create a room"}
      {!loading && <span aria-hidden="true">↗</span>}
    </button>
  );

  return (
    <div className="host-page">
      <Navbar action={!roomCode} />
      <main className="host-container page-shell">
        {error && <p className="notice notice-error" role="alert">{error}</p>}

        {!roomCode ? (
          <>
            <section className="host-hero" aria-labelledby="host-title">
              <div className="host-intro">
                <p className="section-label">Live caption rooms</p>
                <h1 id="host-title">Bring everyone<br className="desktop-break" /> to the <em>table.</em></h1>
                <p className="hero-description">Host a conversation with live captions and typed replies. Guests can join from their phones with a QR code.</p>
                {startButton}
              </div>
              <div className="signal-art" aria-hidden="true">
                <div className="signal-orbit orbit-outer" />
                <div className="signal-orbit orbit-middle" />
                <div className="signal-orbit orbit-inner" />
                <div className="signal-orbit orbit-offset" />
                <div className="signal-wave">
                  {[19, 39, 66, 100, 53, 31, 17].map((height) => <i key={height} style={{ height: height + "%" }} />)}
                </div>
                <span className="signal-point point-one" />
                <span className="signal-point point-two" />
                <span className="signal-point point-three" />
              </div>
            </section>

            <section className="hosting-guide" id="getting-started" aria-labelledby="hosting-title">
              <h2 id="hosting-title">Set up your room</h2>
              <div className="guide-grid">
                <div>
                  <span className="guide-icon" aria-hidden="true">↗</span>
                  <h3>Invite your guests</h3>
                  <p>Share the link or let guests scan the room’s QR code.</p>
                </div>
                <div>
                  <span className="guide-icon" aria-hidden="true">▤</span>
                  <h3>Open the shared screen</h3>
                  <p>Put the caption feed on a display the whole table can see.</p>
                </div>
                <div>
                  <span className="guide-icon" aria-hidden="true">◌</span>
                  <h3>Speak or type</h3>
                  <p>Guests can follow along and reply from their phones.</p>
                </div>
              </div>
            </section>
          </>
        ) : (
          <>
            <div className="page-heading">
              <div>
                <p className="section-label">Host dashboard</p>
                <h1>Your room</h1>
              </div>
              <RoomStatus status={hostJoined ? "open" : connectionStatus === "open" ? "connecting" : connectionStatus} closed={roomClosed} />
            </div>

            {roomClosed ? (
              <section className="surface state-card">
                <h2>This room has been closed.</h2>
                <p>The conversation has ended. Create another room when you’re ready.</p>
                {startButton}
              </section>
            ) : (
              <div className="host-workspace">
                <section className="surface host-invite" aria-labelledby="invite-title">
                  <div className="invite-details">
                    <h2 id="invite-title">Invite guests</h2>
                    <p>Ask guests to scan the QR code or share the invite link.</p>
                    <div className="room-code-block">
                      <span className="section-label">Room code</span>
                      <strong className="room-code-display">{roomCode}</strong>
                    </div>
                    <div className="invite-actions">
                      <button className="primary-button" onClick={() => void copyInvite()}>Copy invite link</button>
                      <a className="secondary-button" href={guestUrl} target="_blank" rel="noreferrer">Open invite <span aria-hidden="true">↗</span></a>
                    </div>
                    <span className="copy-feedback" role="status">{copyStatus}</span>
                  </div>
                  <div className="room-qr-section">
                    <QRCodeDisplay qrCode={qrCode} />
                  </div>
                </section>

                <div className="host-sidebar">
                  <section className="surface host-screen-card">
                    <h2>Shared screen</h2>
                    <p>Open the live caption feed on a laptop, TV, or projector.</p>
                    <a className="secondary-button" href={screenUrl} target="_blank" rel="noreferrer">Open shared screen <span aria-hidden="true">↗</span></a>
                  </section>

                  <section className="surface host-settings-card">
                    <h2>Room settings</h2>
                    <label className="field-label" htmlFor="room-mode">Microphone mode</label>
                    <select id="room-mode" value={mode} disabled={!hostJoined} onChange={(event) => handleModeChange(event.target.value as RoomMode)}>
                      <option value="open">Open microphone</option>
                      <option value="push-to-talk">Push-to-talk</option>
                    </select>
                    <p className="field-note">{mode === "open" ? "Guests tap to start and stop their microphone." : "Guests hold their microphone button while speaking."}</p>
                    <div className="host-close">
                      <button className="close-room-button" onClick={handleCloseRoom} disabled={!hostJoined}>Close room</button>
                      <p>Ends the conversation and deletes its saved text.</p>
                    </div>
                  </section>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

export default HostPage;
