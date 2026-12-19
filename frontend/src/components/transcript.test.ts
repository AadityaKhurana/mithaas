import { expect, it } from "vitest";
import { getLiveSpeakerGrid, groupTranscript, toTranscriptTurn, updateTranscript, type TranscriptTurn } from "./transcript";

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

it("tiles active speakers when they exceed the column capacity and preserves typed replies", () => {
  const [a, b, c, d] = ["a", "b", "c", "d"].map((id, i) => ({
    ...speech(id, id, 10 + i, 30), isPartial: true, receivedAt: 200,
  }));
  const earlierD = { ...speech("earlier-d", "d", 11, 13), isPartial: false };
  const reply = toTranscriptTurn({ type: "typed", speaker: "Ravi", text: "Yes", serverMs: 14 });
  const prior = speech("prior", "a", 1, 5);
  const feed = [prior, a, b, earlierD, c, d, reply];

  expect(getLiveSpeakerGrid([a, b, reply], 201, 2)).toBeUndefined();
  expect(getLiveSpeakerGrid([a, b, reply], 201, 1)?.tiles).toHaveLength(2);
  expect(getLiveSpeakerGrid([a, b, c, reply], 201, 2)?.tiles).toHaveLength(3);
  expect(getLiveSpeakerGrid([a, b, c, reply], 201, 3)).toBeUndefined();
  expect(getLiveSpeakerGrid(feed, 201, 4)).toBeUndefined();
  const grid = getLiveSpeakerGrid(feed, 201, 3);
  expect(grid?.tiles.map(({ turns }) => turns)).toEqual([[a], [b], [earlierD, d], [c]]);
  expect(grid?.history).toEqual([prior, reply]);
  expect(getLiveSpeakerGrid(updateTranscript([a, b, c, reply], { ...c, isPartial: false }), 201, 2)).toBeUndefined();
  expect(getLiveSpeakerGrid(feed, 5200, 1)).toBeUndefined();
});
