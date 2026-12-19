/**
 * AudioWorkletProcessor that downsamples mono microphone input to 16 kHz
 * signed 16-bit little-endian PCM in ~100 ms chunks (1600 samples = 3200 bytes)
 * and posts each chunk with its RMS energy. No audio is stored.
 *
 * Uses weighted box-filter averaging across render quantum boundaries so
 * 44.1 kHz (ratio 2.75625) and 48 kHz (ratio 3.0) downsample smoothly with
 * basic anti-aliasing and zero block-boundary clicks.
 */

const TARGET_SAMPLE_RATE = 16000;
const CHUNK_SAMPLES = 1600; // 100 ms at 16 kHz

class PcmWorkletProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._targetRate = TARGET_SAMPLE_RATE;
    this._ratio = sampleRate / this._targetRate;
    this._accSum = 0;
    this._accWeight = 0;
    this._chunk = new Int16Array(CHUNK_SAMPLES);
    this._chunkView = new DataView(this._chunk.buffer);
    this._chunkOffset = 0;
    this._sumSquares = 0;
    this._stopped = false;

    this.port.onmessage = (event) => {
      if (event.data && event.data.type === "stop") {
        this._stopped = true;
      }
    };
  }

  _emitChunk() {
    const rms = Math.sqrt(this._sumSquares / CHUNK_SAMPLES);
    const outBuffer = this._chunk.buffer;
    this.port.postMessage({ pcm: outBuffer, rms }, [outBuffer]);

    // Allocate a fresh buffer for the next chunk (never retains previous audio)
    this._chunk = new Int16Array(CHUNK_SAMPLES);
    this._chunkView = new DataView(this._chunk.buffer);
    this._chunkOffset = 0;
    this._sumSquares = 0;
  }

  _pushSample(sample) {
    const clamped = sample < -1 ? -1 : sample > 1 ? 1 : sample;
    this._sumSquares += clamped * clamped;
    const int16 =
      clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    this._chunkView.setInt16(this._chunkOffset * 2, int16, true);
    this._chunkOffset += 1;

    if (this._chunkOffset >= CHUNK_SAMPLES) {
      this._emitChunk();
    }
  }

  process(inputs) {
    if (this._stopped) {
      return false;
    }

    const input = inputs[0];
    if (!input || input.length === 0) {
      return true;
    }

    const channel = input[0];
    if (!channel || channel.length === 0) {
      return true;
    }

    const len = channel.length;

    if (this._ratio === 1) {
      for (let i = 0; i < len; i += 1) {
        this._pushSample(channel[i]);
      }
      return true;
    }

    // Continuous weighted box-filter downsampling across block boundaries.
    const ratio = this._ratio;
    for (let i = 0; i < len; i += 1) {
      const sample = channel[i];
      let remaining = 1;

      while (remaining > 0) {
        const needed = ratio - this._accWeight;
        if (remaining < needed) {
          this._accSum += sample * remaining;
          this._accWeight += remaining;
          remaining = 0;
        } else {
          this._accSum += sample * needed;
          this._pushSample(this._accSum / ratio);
          this._accSum = 0;
          this._accWeight = 0;
          remaining -= needed;
        }
      }
    }

    return true;
  }
}

registerProcessor("pcm-worklet-processor", PcmWorkletProcessor);
