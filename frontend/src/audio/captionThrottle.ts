export interface CaptionPayload {
  segmentId: string;
  isPartial: boolean;
  text: string;
  startMs: number;
  endMs: number;
  rms: number;
}

export interface CaptionThrottlerOptions {
  /** Minimum interval between partial emissions in ms (default: 250ms ≈ 4/s). */
  partialIntervalMs?: number;
  onEmit: (caption: CaptionPayload) => void;
}

/**
 * Throttles partial captions to ~4/s (250 ms default) while emitting finals
 * immediately. Keeps only the latest pending partial per segmentId.
 * Never logs caption text.
 */
export class CaptionThrottler {
  private readonly intervalMs: number;
  private readonly onEmit: (caption: CaptionPayload) => void;
  private lastPartialEmitAt = 0;
  private pendingPartial: CaptionPayload | null = null;
  private timerId: ReturnType<typeof setTimeout> | null = null;

  constructor(options: CaptionThrottlerOptions) {
    this.intervalMs = options.partialIntervalMs ?? 250;
    this.onEmit = options.onEmit;
  }

  push(caption: CaptionPayload): void {
    if (!caption.isPartial) {
      // Final result: cancel any stale pending partial for the same segment and emit immediately.
      if (this.pendingPartial?.segmentId === caption.segmentId) {
        this.clearPending();
      }
      this.onEmit(caption);
      return;
    }

    const now = Date.now();
    const elapsed = now - this.lastPartialEmitAt;

    if (elapsed >= this.intervalMs && this.timerId === null) {
      this.lastPartialEmitAt = now;
      this.onEmit(caption);
      return;
    }

    // Within cooldown window: retain only the newest partial and schedule emission.
    this.pendingPartial = caption;
    if (this.timerId === null) {
      const waitMs = Math.max(0, this.intervalMs - elapsed);
      this.timerId = setTimeout(() => {
        this.timerId = null;
        if (this.pendingPartial) {
          const next = this.pendingPartial;
          this.pendingPartial = null;
          this.lastPartialEmitAt = Date.now();
          this.onEmit(next);
        }
      }, waitMs);
    }
  }

  private clearPending(): void {
    this.pendingPartial = null;
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  dispose(): void {
    this.clearPending();
  }
}
