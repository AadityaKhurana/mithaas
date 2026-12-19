import type { CaptionBroadcast, TypedBroadcast } from "../../../shared/types";

export type TranscriptTurn = {
  id: string;
  speaker: string;
  speakerId?: string;
  text: string;
  type: "spoken" | "typed";
  colour?: string;
  isPartial?: boolean;
  startMs: number;
  endMs?: number;
  receivedAt?: number;
};

export function toTranscriptTurn(message: CaptionBroadcast | TypedBroadcast): TranscriptTurn {
  if (message.type === "typed") {
    return {
      id: `reply:${message.serverMs}:${message.speaker}:${message.text}`,
      type: "typed",
      speaker: message.speaker,
      text: message.text,
      startMs: message.serverMs,
    };
  }
  const { segmentId, speaker, speakerId, text, colour, isPartial, startMs, endMs } = message;
  return {
    id: `caption:${speakerId ?? speaker}:${segmentId}`,
    type: "spoken", speaker, speakerId, text, colour, isPartial, startMs, endMs,
  };
}

export function updateTranscript(turns: TranscriptTurn[], turn: TranscriptTurn): TranscriptTurn[] {
  const index = turns.findIndex((previous) => previous.id === turn.id);
  if (index < 0) return [...turns, turn].sort((a, b) => a.startMs - b.startMs);
  const previous = turns[index];
  if (turn.type === "typed" || (!previous.isPartial && turn.isPartial)) return turns;
  if (turn.isPartial && previous.endMs !== undefined && (turn.endMs ?? turn.startMs) < previous.endMs) {
    return turns;
  }
  const updated = [...turns];
  updated[index] = turn;
  return updated.sort((a, b) => a.startMs - b.startMs);
}

const SPEAKER_TIMEOUT_MS = 5000;

export function getLiveSpeakerGrid(turns: TranscriptTurn[], now: number, columnCapacity: number) {
  const latestBySpeaker = new Map<string, TranscriptTurn>();
  for (const turn of turns) {
    if (turn.type === "spoken") latestBySpeaker.set(turn.speakerId ?? turn.speaker, turn);
  }

  const active = [...latestBySpeaker].flatMap(([speaker, turn]) => {
    if (!turn.isPartial || turn.receivedAt === undefined) return [];
    const expiresAt = turn.receivedAt + SPEAKER_TIMEOUT_MS;
    return expiresAt > now ? [{ speaker, current: turn, turns: [] as TranscriptTurn[], expiresAt }] : [];
  });
  if (active.length <= columnCapacity) return;

  const startMs = Math.min(...active.map((tile) => tile.current.startMs));
  const tiles = new Map(active.map((tile) => [tile.speaker, tile]));
  const history: TranscriptTurn[] = [];
  for (const turn of turns) {
    const tile = turn.type === "spoken" && turn.startMs >= startMs
      ? tiles.get(turn.speakerId ?? turn.speaker)
      : undefined;
    if (tile) tile.turns.push(turn);
    else history.push(turn);
  }

  return {
    tiles: active,
    history,
    expiresAt: Math.min(...active.map((tile) => tile.expiresAt)),
  };
}

/** Group overlapping speech in chronological rows with one column per speaker. */
export function groupTranscript(turns: TranscriptTurn[]): TranscriptTurn[][][] {
  const rows: TranscriptTurn[][][] = [];
  let speech: { columns: TranscriptTurn[][]; speakers: Map<string, TranscriptTurn[]>; endMs: number } | undefined;
  for (const turn of turns) {
    if (turn.type === "typed") {
      rows.push([[turn]]);
      continue;
    }
    if (!speech || turn.startMs >= speech.endMs) {
      speech = { columns: [], speakers: new Map(), endMs: turn.startMs };
      rows.push(speech.columns);
    }
    const speaker = turn.speakerId ?? turn.speaker;
    let column = speech.speakers.get(speaker);
    if (!column) {
      column = [];
      speech.speakers.set(speaker, column);
      speech.columns.push(column);
    }
    column.push(turn);
    speech.endMs = Math.max(speech.endMs, turn.endMs ?? turn.startMs);
  }
  return rows;
}
