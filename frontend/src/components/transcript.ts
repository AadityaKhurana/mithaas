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
const SPEAKER_TILE_HOLD_MS = 1800;

export function getSpeakerActivity(turns: TranscriptTurn[], now: number) {
  const latestBySpeaker = new Map<string, TranscriptTurn>();
  for (const turn of turns) {
    if (turn.type === "spoken") latestBySpeaker.set(turn.speakerId ?? turn.speaker, turn);
  }

  const active: string[] = [];
  const retained = new Set<string>();
  let nextChangeAt = Infinity;
  for (const [speaker, turn] of latestBySpeaker) {
    if (turn.receivedAt === undefined) continue;
    const speakingUntil = turn.receivedAt + (turn.isPartial ? SPEAKER_TIMEOUT_MS : 0);
    if (turn.isPartial && speakingUntil > now) {
      active.push(speaker);
      nextChangeAt = Math.min(nextChangeAt, speakingUntil);
    }
    if (speakingUntil + SPEAKER_TILE_HOLD_MS > now) {
      retained.add(speaker);
      nextChangeAt = Math.min(nextChangeAt, speakingUntil + SPEAKER_TILE_HOLD_MS);
    }
  }
  return { active, retained, latestBySpeaker, nextChangeAt };
}

export type SpeakerGridSession = { speakers: (string | null)[]; startMs: number };

export function updateSpeakerGridSession(
  session: SpeakerGridSession | undefined,
  { active, retained, latestBySpeaker }: ReturnType<typeof getSpeakerActivity>,
): SpeakerGridSession {
  const speakers = session?.speakers.map((speaker) => speaker && retained.has(speaker) ? speaker : null) ?? [];
  const knownSpeakers = new Set(speakers);
  for (const speaker of active) {
    if (knownSpeakers.has(speaker)) continue;
    const vacant = speakers.indexOf(null);
    if (vacant < 0) speakers.push(speaker);
    else speakers[vacant] = speaker;
  }
  while (speakers.at(-1) === null) speakers.pop();
  const startMs = Math.min(session?.startMs ?? Infinity, ...active.map((speaker) => latestBySpeaker.get(speaker)?.startMs ?? Infinity));
  if (session && startMs === session.startMs && speakers.length === session.speakers.length
      && speakers.every((speaker, index) => speaker === session.speakers[index])) {
    return session;
  }

  return { speakers, startMs };
}

export function getSpeakerGrid(turns: TranscriptTurn[], { speakers, startMs }: SpeakerGridSession) {
  const tiles = new Map<string, TranscriptTurn[]>();
  for (const speaker of speakers) {
    if (speaker !== null) tiles.set(speaker, []);
  }
  const history: TranscriptTurn[] = [];
  for (const turn of turns) {
    const tile = turn.type === "spoken" && turn.startMs >= startMs
      ? tiles.get(turn.speakerId ?? turn.speaker)
      : undefined;
    if (tile) tile.push(turn);
    else history.push(turn);
  }

  return {
    tiles: speakers.map((id) => {
      const turns = id === null ? undefined : tiles.get(id);
      const latest = turns?.at(-1);
      return id !== null && turns && latest ? { id, speaker: latest.speaker, turns } : null;
    }),
    history,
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
