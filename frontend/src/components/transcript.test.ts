import { expect, it } from "vitest";
import { getSpeakerActivity, getSpeakerGrid, groupTranscript, toTranscriptTurn, updateSpeakerGridSession, updateTranscript, type TranscriptTurn } from "./transcript";

const speech = (id: string, speakerId: string, startMs: number, endMs?: number): TranscriptTurn => ({
  id, speaker: "Asha", speakerId, type: "spoken", text: id, startMs, endMs,
});

it("puts overlapping speakers side by side, including guests with the same name", () => {
  const a = speech("a", "speaker-a", 10, 40);
  const b = speech("b", "speaker-b", 20, 35);
  const c = speech("c", "speaker-a", 25, 45);
  const d = speech("d", "speaker-b", 45, 55);

  expect(groupTranscript([a, b, c, d])).toEqual([[[a, c], [b]], [[d]]]);
});

it("keeps typed replies full width without dividing overlapping speech", () => {
  const a = speech("a", "speaker-a", 10, 40);
  const reply = toTranscriptTurn({ type: "typed", speaker: "Ravi", text: "Yes", serverMs: 15 });
  const b = speech("b", "speaker-b", 20, 35);

  expect(groupTranscript([a, reply, b])).toEqual([[[a], [b]], [[reply]]]);
});

it("keeps older captions without a known end time in separate rows", () => {
  const a = speech("a", "speaker-a", 10);
  const b = speech("b", "speaker-b", 11, 35);

  expect(groupTranscript([a, b])).toEqual([[[a]], [[b]]]);
});

it("ignores stale partials and keeps their final replacement", () => {
  const partial = { ...speech("a", "speaker-a", 10, 30), isPartial: true };
  const stale = { ...partial, endMs: 25, text: "older" };
  const final = { ...partial, isPartial: false, text: "finished" };

  expect(updateTranscript([partial], stale)).toEqual([partial]);
  expect(updateTranscript([partial], final)).toEqual([final]);
  expect(updateTranscript([final], partial)).toEqual([final]);
});

it("keeps speaker positions and captions through pauses while typed replies stay in the feed", () => {
  const [a, b, c, d] = ["a", "b", "c", "d"].map((id, i) => ({
    ...speech(id, id, 10 + i, 30), isPartial: true, receivedAt: 200,
  }));
  const earlierD = { ...speech("earlier-d", "d", 11, 13), isPartial: false };
  const reply = toTranscriptTurn({ type: "typed", speaker: "Ravi", text: "Yes", serverMs: 14 });
  const prior = speech("prior", "a", 1, 5);
  const feed = [prior, a, b, earlierD, c, d, reply];

  const activity = getSpeakerActivity(feed, 201);
  expect(activity.active).toEqual(["a", "b", "d", "c"]);
  expect(activity.nextChangeAt).toBe(5200);
  const session = updateSpeakerGridSession(undefined, activity);
  const grid = getSpeakerGrid(feed, session);
  expect(grid.tiles.map((tile) => tile?.turns)).toEqual([[a], [b], [earlierD, d], [c]]);
  expect(grid.history).toEqual([prior, reply]);

  const finalA = { ...a, isPartial: false, receivedAt: 600 };
  const paused = updateTranscript(feed, finalA);
  const duringPause = getSpeakerActivity(paused, 1000);
  expect(duringPause.active).toEqual(["b", "d", "c"]);
  expect(updateSpeakerGridSession(session, duringPause)).toBe(session);
  expect(getSpeakerGrid(paused, session).tiles[0]?.turns).toEqual([finalA]);

  const resumedA = { ...a, id: "a-next", startMs: 32, endMs: 36, receivedAt: 1200 };
  const resumed = updateTranscript(paused, resumedA);
  expect(updateSpeakerGridSession(session, getSpeakerActivity(resumed, 1201))).toBe(session);
  expect(getSpeakerGrid(resumed, session).tiles[0]?.turns).toEqual([finalA, resumedA]);

  const afterPause = updateSpeakerGridSession(session, getSpeakerActivity(paused, 2400));
  expect(afterPause.speakers).toEqual([null, "b", "d", "c"]);
  expect(getSpeakerGrid(paused, afterPause).history).toEqual([prior, finalA, reply]);
  const newcomer = { ...speech("e", "e", 34, 39), isPartial: true, receivedAt: 2450 };
  expect(updateSpeakerGridSession(afterPause, getSpeakerActivity([...paused, newcomer], 2451)).speakers).toEqual(["e", "b", "d", "c"]);
  expect(getSpeakerActivity(feed, 5200).active).toEqual([]);
});
