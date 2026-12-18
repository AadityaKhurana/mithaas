import { useCallback, useEffect, useRef, useState } from "react";
import type { RoomMode } from "../../../shared/types.ts";
import { config } from "../config";
import { startMicCapture, type MicCaptureHandle } from "./micCapture";
import {
  startTranscribeStream,
  type CaptionPayload,
  type TranscribeStreamHandle,
} from "./transcribeClient";

/** 100 ms of 16 kHz 16-bit mono silence. Keeps Transcribe warm (it closes after ~15 s of no audio). */
const SILENCE_CHUNK = new Uint8Array(3200);

export interface UseTranscribeOptions {
  /** Room mode from the server. "open": toggle(); "push-to-talk": pressStart()/pressEnd(). */
  mode: RoomMode;
  onCaption: (caption: CaptionPayload) => void;
}

export interface TranscribeController {
  /** True while the mic and Transcribe stream are running. */
  active: boolean;
  /** True while audio is actually being sent (always equals `active` in open mode). */
  talking: boolean;
  /** Latest chunk loudness, 0..1. */
  rms: number;
  error: string | null;
  /** Open mode: tap to start or stop. MUST be called from a user tap. */
  toggle: () => Promise<void>;
  /** Push-to-talk: call from pointerdown / touchstart. MUST be a user gesture. */
  pressStart: () => Promise<void>;
  /** Push-to-talk: call from pointerup / pointerleave / pointercancel / touchend / touchcancel. */
  pressEnd: () => void;
  stop: () => Promise<void>;
}

/**
 * Mic -> Transcribe pipeline as a hook.
 * - Mic and stream stop on unmount, pagehide, tab hidden, or call to stop() (e.g. roomClosed).
 * - Push-to-talk keeps the stream warm but sends silence unless the button is held,
 *   so no ambient audio leaves the phone between presses.
 * - Never logs caption text; audio is never stored.
 */
export function useTranscribe(options: UseTranscribeOptions): TranscribeController {
  const [active, setActive] = useState(false);
  const [talking, setTalking] = useState(false);
  const [rms, setRms] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const modeRef = useRef(options.mode);
  const onCaptionRef = useRef(options.onCaption);
  modeRef.current = options.mode;
  onCaptionRef.current = options.onCaption;

  const micRef = useRef<MicCaptureHandle | null>(null);
  const streamRef = useRef<TranscribeStreamHandle | null>(null);
  const heldRef = useRef(false);
  /** Bumped on every start/stop so stale async starts clean up after themselves. */
  const sessionRef = useRef(0);

  const stop = useCallback(async () => {
    sessionRef.current += 1;
    heldRef.current = false;
    const mic = micRef.current;
    const stream = streamRef.current;
    micRef.current = null;
    streamRef.current = null;
    setActive(false);
    setTalking(false);
    setRms(0);
    await mic?.stop();
    await stream?.stop();
  }, []);

  const start = useCallback(async () => {
    if (micRef.current) {
      return;
    }
    setError(null);
    const session = ++sessionRef.current;
    try {
      // Mic first, synchronously inside the tap, so iOS Safari keeps the user gesture.
      const mic = await startMicCapture({
        onChunk: ({ pcm, rms: level }) => {
          if (sessionRef.current !== session) {
            return;
          }
          const send = modeRef.current === "open" || heldRef.current;
          setRms(send ? level : 0);
          streamRef.current?.pushAudio(send ? pcm : SILENCE_CHUNK, send ? level : 0);
        },
      });
      if (sessionRef.current !== session) {
        await mic.stop();
        return;
      }
      micRef.current = mic;
      setActive(true);

      if (config.mode.transcribe !== "real") {
        setError("Transcribe is not configured (VITE_IDENTITY_POOL_ID / VITE_REGION missing).");
        return;
      }
      const stream = await startTranscribeStream({
        onCaption: (caption) => onCaptionRef.current(caption),
        onError: (err) => setError(`Transcribe error: ${err.message}`),
        onClose: () => {
          if (sessionRef.current === session) {
            void stop();
          }
        },
      });
      if (sessionRef.current !== session) {
        await stream.stop();
        return;
      }
      streamRef.current = stream;
    } catch (err) {
      if (sessionRef.current === session) {
        await stop();
        setError(describeStartError(err));
      }
    }
  }, [stop]);

  const toggle = useCallback(async () => {
    if (micRef.current) {
      await stop();
    } else {
      await start();
    }
  }, [start, stop]);

  const pressStart = useCallback(async () => {
    heldRef.current = true;
    setTalking(true);
    if (!micRef.current) {
      await start();
      // Released while the mic was still starting: stay warm but silent.
      if (!heldRef.current) {
        setTalking(false);
      }
    }
  }, [start]);

  const pressEnd = useCallback(() => {
    heldRef.current = false;
    setTalking(false);
  }, []);

  // Open mode always sends; leaving push-to-talk clears any held state.
  useEffect(() => {
    if (options.mode === "open") {
      heldRef.current = false;
    }
  }, [options.mode]);

  useEffect(() => {
    const onHide = () => {
      void stop();
    };
    const onVisibility = () => {
      if (document.hidden) {
        onHide();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onHide);
      void stop();
    };
  }, [stop]);

  return {
    active,
    talking: options.mode === "open" ? active : active && talking,
    rms,
    error,
    toggle,
    pressStart,
    pressEnd,
    stop,
  };
}

function describeStartError(err: unknown): string {
  if (err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "SecurityError")) {
    return "Microphone blocked. Allow microphone access in your browser settings (HTTPS is required).";
  }
  if (err instanceof DOMException && err.name === "NotFoundError") {
    return "No microphone found on this device.";
  }
  const message = err instanceof Error ? err.message : String(err);
  if (/credential|identity|cognito|NotAuthorized/i.test(message)) {
    return `Could not get AWS credentials: ${message}`;
  }
  return message;
}
