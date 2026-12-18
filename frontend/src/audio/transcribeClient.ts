import {
  StartStreamTranscriptionCommand,
  TranscribeStreamingClient,
  type AudioStream,
} from "@aws-sdk/client-transcribe-streaming";
import { fromCognitoIdentityPool } from "@aws-sdk/credential-providers";
import { CaptionThrottler, type CaptionPayload } from "./captionThrottle";

export type { CaptionPayload };

export interface TranscribeStreamOptions {
  region?: string;
  identityPoolId?: string;
  /** Minimum interval between partial caption emissions (default: 250ms ≈ 4/s). */
  partialIntervalMs?: number;
  onCaption: (caption: CaptionPayload) => void;
  onError?: (error: Error) => void;
  onClose?: () => void;
}

export interface TranscribeStreamHandle {
  pushAudio: (pcm: Uint8Array, rms: number) => void;
  stop: () => Promise<void>;
}

const MAX_BUFFERED_CHUNKS = 50; // ~5 seconds cap in memory if network stalls

function resolveAwsCredentials(region: string, identityPoolId?: string) {
  const poolId = identityPoolId ?? import.meta.env.VITE_IDENTITY_POOL_ID;
  if (poolId) {
    return fromCognitoIdentityPool({
      identityPoolId: poolId,
      clientConfig: { region },
    });
  }

  if (import.meta.env.DEV) {
    const accessKeyId = import.meta.env.VITE_DEV_AWS_ACCESS_KEY_ID;
    const secretAccessKey = import.meta.env.VITE_DEV_AWS_SECRET_ACCESS_KEY;
    if (accessKeyId && secretAccessKey) {
      return { accessKeyId, secretAccessKey };
    }
  }

  throw new Error(
    "Missing AWS credentials: set VITE_IDENTITY_POOL_ID and VITE_REGION (or dev-only VITE_DEV_AWS_ACCESS_KEY_ID and VITE_DEV_AWS_SECRET_ACCESS_KEY in .env.local)."
  );
}

/**
 * Streams 16 kHz, 16-bit LE PCM audio chunks directly to Amazon Transcribe
 * (en-IN, partial-results stabilization high).
 * Emits throttled partial captions (~4/s) and immediate finals.
 * Never logs caption text and never stores audio.
 */
export async function startTranscribeStream(
  options: TranscribeStreamOptions
): Promise<TranscribeStreamHandle> {
  const region = options.region ?? import.meta.env.VITE_REGION;
  if (!region) {
    throw new Error("Missing AWS region: set VITE_REGION in your environment file.");
  }

  const credentials = resolveAwsCredentials(region, options.identityPoolId);
  const client = new TranscribeStreamingClient({ region, credentials });
  const throttler = new CaptionThrottler({
    partialIntervalMs: options.partialIntervalMs ?? 250,
    onEmit: options.onCaption,
  });

  const queue: Uint8Array[] = [];
  let closed = false;
  let latestRms = 0;
  let notifyChunk: (() => void) | null = null;
  const abortController = new AbortController();

  async function* audioStream(): AsyncGenerator<AudioStream> {
    while (!closed || queue.length > 0) {
      if (queue.length === 0) {
        await new Promise<void>((resolve) => {
          notifyChunk = resolve;
        });
        notifyChunk = null;
        continue;
      }
      const chunk = queue.shift();
      if (chunk) {
        yield { AudioEvent: { AudioChunk: chunk } };
      }
    }
  }

  const command = new StartStreamTranscriptionCommand({
    LanguageCode: "en-IN",
    MediaEncoding: "pcm",
    MediaSampleRateHertz: 16000,
    EnablePartialResultsStabilization: true,
    PartialResultsStability: "high",
    AudioStream: audioStream(),
  });

  const response = await client.send(command, {
    abortSignal: abortController.signal,
  });

  const consumerPromise = (async () => {
    try {
      const stream = response.TranscriptResultStream;
      if (!stream) {
        return;
      }

      for await (const event of stream) {
        const results = event.TranscriptEvent?.Transcript?.Results;
        if (!results || results.length === 0) {
          continue;
        }

        for (const result of results) {
          const segmentId = result.ResultId;
          const alternative = result.Alternatives?.[0];
          const text = alternative?.Transcript?.trim();
          if (!segmentId || !text) {
            continue;
          }

          const startMs = Math.round((result.StartTime ?? 0) * 1000);
          const endMs = Math.round((result.EndTime ?? result.StartTime ?? 0) * 1000);

          throttler.push({
            segmentId,
            isPartial: Boolean(result.IsPartial),
            text,
            startMs,
            endMs,
            rms: latestRms,
          });
        }
      }
    } catch (err) {
      if (!closed && options.onError) {
        options.onError(err instanceof Error ? err : new Error(String(err)));
      }
    } finally {
      throttler.dispose();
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
      notifyChunk?.();
    },
    async stop() {
      if (closed) {
        return;
      }
      closed = true;
      throttler.dispose();
      notifyChunk?.();
      abortController.abort();
      await consumerPromise;
      client.destroy();
    },
  };
}
