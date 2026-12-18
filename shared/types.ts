export type RoomMode = "open" | "push-to-talk";
export type ConnectionRole = "guest" | "screen" | "host";

export type ClientMessage =
  | { action: "join"; displayName: string; role: ConnectionRole }
  | {
      action: "caption";
      segmentId: string;
      isPartial: boolean;
      text: string;
      startMs: number;
      endMs: number;
      rms: number;
    }
  | { action: "reply"; text: string }
  | { action: "setMode"; mode: RoomMode }
  | { action: "closeRoom" };

export type ServerMessage =
  | {
      type: "caption";
      segmentId: string;
      speaker: string;
      colour: string;
      isPartial: boolean;
      text: string;
      startMs: number;
      serverMs: number;
    }
  | { type: "typed"; speaker: string; text: string; serverMs: number }
  | { type: "presence"; joined: string }
  | { type: "mode"; mode: RoomMode }
  | { type: "roomClosed" };
