import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const WORKLET_PATH = path.resolve(__dirname, "../../public/pcm-worklet.js");

function runWorklet(inputRate: number) {
  const source = fs.readFileSync(WORKLET_PATH, "utf8");
  let ProcessorClass: (new () => {
    port: { onmessage: ((ev: { data: unknown }) => void) | null };
    process: (inputs: Float32Array[][]) => boolean;
  }) | undefined;

  const chunks: Array<{ pcm: ArrayBuffer; rms: number }> = [];

  class AudioWorkletProcessor {
    port = {
      onmessage: null as ((ev: { data: unknown }) => void) | null,
      postMessage: (msg: { pcm: ArrayBuffer; rms: number }) => chunks.push(msg),
    };
  }

  vm.runInNewContext(source, {
    sampleRate: inputRate,
    AudioWorkletProcessor,
    registerProcessor: (_name: string, cls: typeof ProcessorClass) => {
      ProcessorClass = cls;
    },
  });

  const proc = new ProcessorClass!();
  const blockSize = 128;
  for (let offset = 0; offset < inputRate; offset += blockSize) {
    const len = Math.min(blockSize, inputRate - offset);
    const block = new Float32Array(len);
    for (let i = 0; i < len; i += 1) {
      block[i] = 0.5 * Math.sin((2 * Math.PI * 440 * (offset + i)) / inputRate);
    }
    expect(proc.process([[block]])).toBe(true);
  }

  return { proc, chunks };
}

describe("pcm-worklet.js downsampling", () => {
  it.each([16000, 44100, 48000])(
    "produces 800-sample (1600 B) Int16 LE chunks at %i Hz",
    (rate) => {
      const { proc, chunks } = runWorklet(rate);
      expect(chunks.length).toBeGreaterThanOrEqual(19);
      expect(chunks.length).toBeLessThanOrEqual(20);

      for (const ch of chunks) {
        expect(ch.pcm.byteLength).toBe(1600);
        expect(ch.rms).toBeGreaterThan(0.3);
        expect(ch.rms).toBeLessThan(0.4);
      }

      proc.port.onmessage?.({ data: { type: "stop" } });
      expect(proc.process([[new Float32Array(128)]])).toBe(false);
    }
  );
});
