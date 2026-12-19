/**
 * Mithaas WebSocket message contract, shared by frontend and backend.
 * Coordinate any change here with Persons A, B and C.
 */

export type RoomMode = "open" | "push-to-talk";
export type ConnectionRole = "guest" | "screen" | "host";

export type CreateRoomResponse = {
  roomId: string;
  code: string;
  mode: RoomMode;
  joinUrl: string;
  screenUrl: string;
  hostToken: string;
};

export const METRIC_NAMESPACE = "Mithaas";

export type MetricName =
  | "CaptionDelayMs"
  | "PartialDelayMs"
  | "WrongSpeaker"
  | "DuplicateCaption";

// ---------- Client -> server ----------

export type JoinMessage = {
  action: "join";
  displayName: string;
  role: ConnectionRole;
  hostToken?: string;
};

export type CaptionMessage = {
  action: "caption";
  segmentId: string;
  isPartial: boolean;
  text: string;
  startMs: number;
  endMs: number;
  rms: number;
};

export type ReplyMessage = { action: "reply"; text: string };
export type SetModeMessage = { action: "setMode"; mode: RoomMode };
export type CloseRoomMessage = { action: "closeRoom" };
export type MetricMessage = {
  action: "metric";
  name: MetricName;
  value: number;
};

export type ClientMessage =
  | JoinMessage
  | CaptionMessage
  | ReplyMessage
  | SetModeMessage
  | CloseRoomMessage
  | MetricMessage;

// ---------- Server -> client ----------

export type CaptionBroadcast = {
  type: "caption";
  segmentId: string;
  speaker: string;
  speakerId?: string;
  colour: string;
  isPartial: boolean;
  text: string;
  startMs: number;
  endMs?: number;
  serverMs: number;
};

export type TypedBroadcast = {
  type: "typed";
  speaker: string;
  text: string;
  serverMs: number;
};

export type PresenceBroadcast = {
  type: "presence";
  joined?: string;
  left?: string;
};

export type ModeBroadcast = { type: "mode"; mode: RoomMode };
export type RoomClosedBroadcast = { type: "roomClosed" };

export type ServerMessage =
  | CaptionBroadcast
  | TypedBroadcast
  | PresenceBroadcast
  | ModeBroadcast
  | RoomClosedBroadcast;
