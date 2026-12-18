import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ConnectionRole,
  RoomMode,
  ServerMessage,
} from "../../../shared/types.ts";
import { MithaasWsClient, type CaptionSendInput, type WsStatus } from "./wsClient";

export interface UseRoomSocketOptions {
  /** Room code; the socket connects only when this is non-empty. */
  code: string;
  displayName: string;
  role: ConnectionRole;
  /** Set false to stay disconnected (e.g. before the user has chosen a name). */
  enabled?: boolean;
  /** Override VITE_WS_URL (dev only). */
  url?: string;
  onMessage?: (message: ServerMessage) => void;
}

export interface RoomSocket {
  status: WsStatus;
  mode: RoomMode;
  roomClosed: boolean;
  error: string | null;
  sendCaption: (caption: CaptionSendInput) => boolean;
  sendReply: (text: string) => boolean;
  setMode: (mode: RoomMode) => boolean;
  closeRoom: () => boolean;
}

/**
 * React hook around MithaasWsClient: connects to `${VITE_WS_URL}?code=...`, joins,
 * reconnects with backoff, and exposes room mode / closed state from server messages.
 * Page code (Person B) should consume `onMessage` for caption, typed and presence events.
 */
export function useRoomSocket(options: UseRoomSocketOptions): RoomSocket {
  const { code, displayName, role, url, enabled = true } = options;
  const [status, setStatus] = useState<WsStatus>("disconnected");
  const [mode, setModeState] = useState<RoomMode>("open");
  const [roomClosed, setRoomClosed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clientRef = useRef<MithaasWsClient | null>(null);
  const onMessageRef = useRef(options.onMessage);
  onMessageRef.current = options.onMessage;

  useEffect(() => {
    if (!enabled || !code.trim() || !displayName.trim()) {
      return;
    }
    setRoomClosed(false);
    setError(null);
    let client: MithaasWsClient;
    try {
      client = new MithaasWsClient({
        url,
        code,
        onStatusChange: setStatus,
        onError: (err) => setError(err.message),
        onMessage: (message) => {
          if (message.type === "mode") {
            setModeState(message.mode);
          } else if (message.type === "roomClosed") {
            setRoomClosed(true);
          }
          onMessageRef.current?.(message);
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return;
    }
    clientRef.current = client;
    client.join(displayName.trim(), role);
    client.connect();
    return () => {
      client.disconnect();
      clientRef.current = null;
    };
  }, [code, displayName, role, url, enabled]);

  return {
    status,
    mode,
    roomClosed,
    error,
    sendCaption: useCallback((c) => clientRef.current?.sendCaption(c) ?? false, []),
    sendReply: useCallback((t) => clientRef.current?.sendReply(t) ?? false, []),
    setMode: useCallback((m) => clientRef.current?.setMode(m) ?? false, []),
    closeRoom: useCallback(() => clientRef.current?.closeRoom() ?? false, []),
  };
}
