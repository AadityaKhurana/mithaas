
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";

import { config } from "../config";
import { MithaasWsClient } from "../ws/wsClient";
import type { CreateRoomResponse, RoomMode, ServerMessage } from "../../../shared/types.ts";

import Navbar from "../components/Navbar";
import QRCodeDisplay from "../components/QRCodeDisplay";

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
  const [connectionStatus, setConnectionStatus] = useState<
    "connected" | "disconnected" | "error"
  >("disconnected");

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
          setConnectionStatus(status === "open" ? "connected" : "disconnected");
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

  return (
    <div className="host-page">
      <Navbar />

      <main className="host-container">

        {/* Page heading */}
        <section className="host-heading">
          <div>
            <p className="host-eyebrow">YOUR DINNER, CONNECTED</p>
            <h1>Host Dashboard</h1>
            <p>
              Create a room and invite your guests to join
              the conversation.
            </p>
          </div>

          <button
            className="primary-button create-room-button"
            onClick={handleCreateRoom}
            disabled={loading || (!!roomCode && !roomClosed)}
          >
            {loading ? "Creating room..." : "+ Create Room"}
          </button>
        </section>

        {error && (
          <div className="host-error">
            {error}
          </div>
        )}

        {/* Empty state */}
        {!roomCode && !loading && (
          <section className="host-empty-state">
            <div className="empty-icon">✦</div>
            <h2>Your table is waiting.</h2>
            <p>
              Create a room to generate a unique code and QR
              invitation for your guests.
            </p>
          </section>
        )}

        {/* Loading state */}
        {loading && (
          <div className="host-loading">
            Creating your room...
          </div>
        )}

        {/* Room details */}
        {roomCode && (
          <>
            <section className="host-room-card">
              <div className="room-card-heading">
                <div>
                  <p className="host-eyebrow">YOUR ROOM</p>
                  <h2>Room Details</h2>
                </div>

                <span
                  className={`room-status ${
                    roomClosed ? "closed" : "active"
                  }`}
                >
                  {roomClosed ? "Closed" : "Active"}
                </span>
              </div>

              <div className="room-details-grid">

                {/* Room information */}
                <div className="room-information">
                  <p className="detail-label">ROOM CODE</p>
                  <div className="room-code-display">
                    {roomCode}
                  </div>

                  <div className="room-link-group">
                    <p className="detail-label">GUEST LINK</p>
                    <a
                      href={guestUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {guestUrl}
                    </a>
                  </div>

                  <div className="room-link-group">
                    <p className="detail-label">SCREEN LINK</p>
                    <a
                      href={screenUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {screenUrl}
                    </a>
                  </div>
                </div>

                {/* QR code */}
                <div className="room-qr-section">
                  <h3>Invite your guests</h3>
                  <QRCodeDisplay qrCode={qrCode} />
                </div>

              </div>
            </section>

            {/* Room settings */}
            <section className="host-settings-card">
              <div>
                <p className="host-eyebrow">CONFIGURATION</p>
                <h2>Room Settings</h2>
                <p className="settings-description">
                  Choose how guests can use their microphones.
                </p>
              </div>

              {!roomClosed ? (
                <>
                  <div className="settings-control">
                    <label htmlFor="room-mode">
                      Microphone mode
                    </label>

                    <select
                      id="room-mode"
                      value={mode}
                      disabled={!hostJoined}
                      onChange={(e) =>
                        handleModeChange(e.target.value as RoomMode)
                      }
                    >
                      <option value="open">Open Mode</option>
                      <option value="push-to-talk">
                        Push-to-talk
                      </option>
                    </select>
                  </div>

                  <div className="current-mode">
                    <span>Current mode</span>
                    <strong>
                      {mode === "open"
                        ? "Open Mode"
                        : "Push-to-talk"}
                    </strong>
                  </div>

                  <button
                    className="close-room-button"
                    onClick={handleCloseRoom}
                    disabled={!hostJoined}
                  >
                    Close Room
                  </button>
                </>
              ) : (
                <div className="closed-room-message">
                  <strong>This room has been closed.</strong>
                  <p>
                    Create a new room whenever you're ready
                    to host another conversation.
                  </p>
                </div>
              )}

              <div className="connection-status">
                Connection: {connectionStatus}
              </div>
            </section>
          </>
        )}

      </main>
    </div>
  );
}

export default HostPage;
