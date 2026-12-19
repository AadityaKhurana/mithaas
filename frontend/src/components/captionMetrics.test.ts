import { expect, it, vi } from "vitest";
import { createCaptionMetrics } from "./captionMetrics";
import type { TranscriptTurn } from "./transcript";

const turn: TranscriptTurn = {
  id: "first",
  speaker: "Asha",
  speakerId: "asha",
  text: "Please pass the chai!",
  type: "spoken",
  startMs: 1000,
  endMs: 1600,
};

it("publishes only the first partial and final delays for a segment", () => {
  const publish = vi.fn();
  const record = createCaptionMetrics(publish);
  record({ ...turn, isPartial: true }, 1400);
  record({ ...turn, isPartial: true }, 1700);
  record(turn, 2000);
  record(turn, 2200);
  record({ ...turn, isPartial: true }, 2300);

  expect(publish.mock.calls).toEqual([
    ["PartialDelayMs", 400], ["CaptionDelayMs", 400], ["DuplicateCaption", 0],
  ]);
});

it("detects normalized repeats across speakers within two seconds and skips invalid delays", () => {
  const publish = vi.fn();
  const record = createCaptionMetrics(publish);
  record({ ...turn, endMs: undefined }, 2000);
  record({ ...turn, id: "repeat", endMs: 2050 }, 2100);
  record({ ...turn, id: "duplicate", speaker: "Ravi", speakerId: "ravi", text: "PLEASE pass the chai.", endMs: 2400 }, 2300);
  record({ ...turn, id: "later", speakerId: "meera", endMs: 4300 }, 4501);

  expect(publish.mock.calls).toEqual([
    ["DuplicateCaption", 0], ["CaptionDelayMs", 50], ["DuplicateCaption", 0],
    ["DuplicateCaption", 1], ["CaptionDelayMs", 201], ["DuplicateCaption", 0],
  ]);
});
