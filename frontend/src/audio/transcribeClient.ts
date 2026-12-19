import {
  StartStreamTranscriptionCommand,
  TranscribeStreamingClient,
  type AudioStream,
} from "@aws-sdk/client-transcribe-streaming";
import { fromCognitoIdentityPool } from "@aws-sdk/credential-providers";
import { config } from "../config";
import { CaptionThrottler, type CaptionPayload } from "./captionThrottle";

export type { CaptionPayload };

export interface TranscribeStreamOptions {
  region?: string;
  identityPoolId?: string;
  /** Minimum interval between partial caption emissions (default: 125 ms). */
  partialIntervalMs?: number;
  onCaption: (caption: CaptionPayload) => void;
  onError?: (error: Error) => void;
  onClose?: () => void;
}

export interface TranscribeStreamHandle {
  pushAudio: (pcm: Uint8Array, rms: number) => void;
  stop: () => Promise<void>;
}

const MAX_BUFFERED_CHUNKS = 24; // ~1.2 seconds of PCM if credentials or transport stall

function resolveAwsCredentials(region: string, identityPoolId?: string) {
  const poolId = identityPoolId ?? config.identityPoolId;
  if (poolId) {
    return fromCognitoIdentityPool({
      identityPoolId: poolId,
      clientConfig: { region },
    });
  }

  // Dev keys are strictly gated on config.isDev (statically false in prod builds).
  if (config.isDev && config.devAwsAccessKeyId && config.devAwsSecretAccessKey) {
    return {
      accessKeyId: config.devAwsAccessKeyId,
      secretAccessKey: config.devAwsSecretAccessKey,
    };
  }

  throw new Error(
    "Missing AWS credentials: set VITE_IDENTITY_POOL_ID and VITE_REGION (or dev-only VITE_DEV_AWS_ACCESS_KEY_ID and VITE_DEV_AWS_SECRET_ACCESS_KEY in .env.local)."
  );
}

export interface MockTranscribeOptions {
  text: string;
  partialIntervalMs?: number;
  wordIntervalMs?: number;
  onCaption: (caption: CaptionPayload) => void;
}

/**
 * Mock Transcribe: turns typed text into realistic fake partial -> final
 * CaptionPayload events using the same CaptionThrottler as real streaming.
 * Returns a cancel function to clear any scheduled timers.
 * Never logs caption text.
 */
export function emitMockCaptions(options: MockTranscribeOptions): () => void {
  const words = options.text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return () => {};
  }

  const segmentId = `mock-${Date.now()}`;
  const startMs = Date.now();
  const wordIntervalMs = options.wordIntervalMs ?? 220;
  const throttler = new CaptionThrottler({
    partialIntervalMs: options.partialIntervalMs ?? 250,
    onEmit: options.onCaption,
  });

  const timers: Array<ReturnType<typeof setTimeout>> = [];
  words.forEach((_, idx) => {
    const isFinal = idx === words.length - 1;
    const partialText = words.slice(0, idx + 1).join(" ");
    const timer = setTimeout(() => {
      throttler.push({
        segmentId,
        isPartial: !isFinal,
        text: partialText,
        startMs,
        endMs: Date.now(),
        rms: isFinal ? 0.14 : 0.24,
      });
      if (isFinal) {
        throttler.dispose();
      }
    }, idx * wordIntervalMs);
    timers.push(timer);
  });

  return () => {
    for (const timer of timers) {
      clearTimeout(timer);
    }
    throttler.dispose();
  };
}

/**
 * Streams 16 kHz, 16-bit LE PCM audio chunks directly to Amazon Transcribe
 * (en-IN, partial-results stabilization high) when config.mode.transcribe is "real".
 * Emits throttled partial captions and immediate finals.
 * Never logs caption text and never stores audio.
 */
export function startTranscribeStream(
  options: TranscribeStreamOptions
): TranscribeStreamHandle {
  if (config.mode.transcribe !== "real" && !options.identityPoolId) {
    throw new Error(
      "Transcribe is running in mock mode (no credentials configured). Use emitMockCaptions() on the dev page or configure VITE_IDENTITY_POOL_ID and VITE_REGION."
    );
  }

  const region = options.region ?? config.region;
  if (!region) {
    throw new Error("Missing AWS region: set VITE_REGION in your environment file.");
  }

  const credentials = resolveAwsCredentials(region, options.identityPoolId);
  const client = new TranscribeStreamingClient({ region, credentials });
  const throttler = new CaptionThrottler({
    partialIntervalMs: options.partialIntervalMs ?? 125,
    onEmit: options.onCaption,
  });

  const queue: Uint8Array[] = [];
  let closed = false;
  let latestRms = 0;
  let generation = 0;
  let notifyChunk: (() => void) | null = null;
  const abortController = new AbortController();

  function wakeAudioStream() {
    notifyChunk?.();
  }

  async function* audioStream(session: number): AsyncGenerator<AudioStream> {
    while (!closed && session === generation) {
      if (queue.length === 0) {
        await new Promise<void>((resolve) => {
          notifyChunk = resolve;
        });
        if (session === generation) notifyChunk = null;
        continue;
      }
      const chunk = queue.shift();
      if (chunk) {
        yield { AudioEvent: { AudioChunk: chunk } };
      }
    }
  }

  /** Opens one Transcribe session. Resolves to a promise that settles when the session ends. */
  async function openSession(): Promise<{ done: Promise<Error | null> }> {
    const session = ++generation;
    wakeAudioStream();
    // Transcribe StartTime/EndTime are seconds since THIS stream began.
    const streamStartMs = Date.now();
    const response = await client.send(
      new StartStreamTranscriptionCommand({
        LanguageCode: "en-IN",
        MediaEncoding: "pcm",
        MediaSampleRateHertz: 16000,
        EnablePartialResultsStabilization: true,
        PartialResultsStability: "high",
        AudioStream: audioStream(session),
      }),
      { abortSignal: abortController.signal }
    );

    const done = (async (): Promise<Error | null> => {
      try {
        const stream = response.TranscriptResultStream;
        if (!stream) {
          return null;
        }
        for await (const event of stream) {
          const results = event.TranscriptEvent?.Transcript?.Results;
          if (!results) {
            continue;
          }
          for (const result of results) {
            const segmentId = result.ResultId;
            const text = result.Alternatives?.[0]?.Transcript?.trim();
            if (!segmentId || !text) {
              continue;
            }
            const startSec = result.StartTime ?? 0;
            const endSec = result.EndTime ?? startSec;
            throttler.push({
              segmentId,
              isPartial: Boolean(result.IsPartial),
              text,
              startMs: Math.round(streamStartMs + startSec * 1000),
              endMs: Math.round(streamStartMs + endSec * 1000),
              rms: latestRms,
            });
          }
        }
        return null;
      } catch (err) {
        return err instanceof Error ? err : new Error(String(err));
      }
    })();

    return { done };
  }

  // Return the audio input immediately. The browser transport may consume audio
  // before client.send resolves, so capture must be able to enqueue it meanwhile.
  const supervisor = (async () => {
    try {
      let session = await openSession();
      let retried = false;
      for (;;) {
        const error = await session.done;
        if (closed || !error) {
          return;
        }
        if (retried) {
          options.onError?.(error);
          return;
        }
        // Reconnect once (e.g. Transcribe's 15 s no-audio or idle-timeout close).
        retried = true;
        session = await openSession();
      }
    } catch (error) {
      if (!closed) options.onError?.(error instanceof Error ? error : new Error(String(error)));
    } finally {
      closed = true;
      queue.length = 0;
      wakeAudioStream();
      throttler.dispose();
      client.destroy();
      options.onClose?.();
    }
  })();

  return {
    pushAudio(pcm: Uint8Array, rms: number) {
      if (closed) {
        return;
      }
      latestRms = rms;
      if (queue.length >= MAX_BUFFERED_CHUNKS) {
        queue.shift(); // drop oldest chunk to bound memory under backpressure
      }
      queue.push(pcm);
      wakeAudioStream();
    },
    async stop() {
      if (closed) {
        return;
      }
      closed = true;
      throttler.dispose();
      wakeAudioStream();
      abortController.abort();
      await supervisor;
    },
  };
}
