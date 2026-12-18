import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CaptionThrottler, type CaptionPayload } from "./captionThrottle";

function makeCaption(
  segmentId: string,
  text: string,
  isPartial: boolean
): CaptionPayload {
  return {
    segmentId,
    isPartial,
    text,
    startMs: 1000,
    endMs: 1500,
    rms: 0.2,
  };
}

describe("CaptionThrottler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("throttles rapid partials to ~4/s (250 ms) and keeps the latest", () => {
    const sent: CaptionPayload[] = [];
    const mockWs = { sendCaption: (c: CaptionPayload) => sent.push(c) };

    const throttler = new CaptionThrottler({
      partialIntervalMs: 250,
      onEmit: (c) => mockWs.sendCaption(c),
    });

    throttler.push(makeCaption("seg-1", "hello", true));
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toBe("hello");

    throttler.push(makeCaption("seg-1", "hello world", true));
    throttler.push(makeCaption("seg-1", "hello world today", true));
    expect(sent).toHaveLength(1);

    vi.advanceTimersByTime(250);
    expect(sent).toHaveLength(2);
    expect(sent[1].text).toBe("hello world today");

    throttler.dispose();
  });

  it("emits finals immediately and cancels stale pending partials", () => {
    const sent: CaptionPayload[] = [];
    const throttler = new CaptionThrottler({
      partialIntervalMs: 250,
      onEmit: (c) => sent.push(c),
    });

    throttler.push(makeCaption("seg-1", "one", true));
    throttler.push(makeCaption("seg-1", "one two", true));
    throttler.push(makeCaption("seg-1", "one two three", false));

    expect(sent).toHaveLength(2);
    expect(sent[1].isPartial).toBe(false);
    expect(sent[1].text).toBe("one two three");

    vi.advanceTimersByTime(500);
    expect(sent).toHaveLength(2);

    throttler.dispose();
  });
});
