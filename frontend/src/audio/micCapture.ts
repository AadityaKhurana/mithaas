import { config } from "../config";

export interface PcmChunkEvent {
  /** Signed 16-bit little-endian PCM at 16 kHz (~100 ms = 3200 bytes). */
  pcm: Uint8Array;
  /** Root-mean-square energy of the chunk in [0, 1]. */
  rms: number;
}

export interface MicCaptureHandle {
  stop: () => Promise<void>;
  readonly sampleRate: number;
}

export interface StartMicCaptureOptions {
  onChunk: (event: PcmChunkEvent) => void;
  workletUrl?: string;
}

interface WorkletMessage {
  pcm: ArrayBuffer;
  rms: number;
}

/**
 * Starts capturing microphone audio as 16 kHz, 16-bit LE PCM (~100 ms chunks).
 * MUST only be called directly from a user interaction (tap/click).
 * Creates and resumes AudioContext BEFORE awaiting getUserMedia so iOS Safari
 * keeps the user-gesture activation active.
 * Never stores audio on disk or in browser storage.
 */
export async function startMicCapture(
  options: StartMicCaptureOptions
): Promise<MicCaptureHandle> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Microphone capture is not supported in this browser.");
  }

  // Create and resume AudioContext synchronously inside the user tap
  // before awaiting getUserMedia (required for reliable iOS Safari playback/capture).
  const audioContext = new AudioContext({ sampleRate: 16000 });
  const resumePromise =
    audioContext.state === "suspended" ? audioContext.resume() : Promise.resolve();

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    });
    await resumePromise;
  } catch (err) {
    await audioContext.close().catch(() => {});
    throw err;
  }

  const workletUrl =
    options.workletUrl ?? `${config.baseUrl}pcm-worklet.js`;

  try {
    await audioContext.audioWorklet.addModule(workletUrl);
  } catch (err) {
    stream.getTracks().forEach((track) => track.stop());
    await audioContext.close().catch(() => {});
    throw err;
  }

  const source = audioContext.createMediaStreamSource(stream);
  const workletNode = new AudioWorkletNode(audioContext, "pcm-worklet-processor", {
    numberOfInputs: 1,
    numberOfOutputs: 0,
    channelCount: 1,
  });

  let stopped = false;

  workletNode.port.onmessage = (event: MessageEvent<WorkletMessage>) => {
    if (stopped) {
      return;
    }
    const { pcm, rms } = event.data;
    options.onChunk({
      pcm: new Uint8Array(pcm),
      rms,
    });
  };

  source.connect(workletNode);

  return {
    sampleRate: audioContext.sampleRate,
    async stop() {
      if (stopped) {
        return;
      }
      stopped = true;
      workletNode.port.postMessage({ type: "stop" });
      workletNode.port.onmessage = null;
      source.disconnect();
      workletNode.disconnect();
      stream.getTracks().forEach((track) => track.stop());
      await audioContext.close().catch(() => {});
    },
  };
}
