export { startMicCapture } from "./micCapture";
export type {
  MicCaptureHandle,
  PcmChunkEvent,
  StartMicCaptureOptions,
} from "./micCapture";

export { CaptionThrottler } from "./captionThrottle";
export type { CaptionPayload, CaptionThrottlerOptions } from "./captionThrottle";

export { emitMockCaptions, startTranscribeStream } from "./transcribeClient";
export type {
  MockTranscribeOptions,
  TranscribeStreamHandle,
  TranscribeStreamOptions,
} from "./transcribeClient";

export { useTranscribe } from "./useTranscribe";
export type { TranscribeController, UseTranscribeOptions } from "./useTranscribe";
