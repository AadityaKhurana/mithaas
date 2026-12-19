import { expect, it, vi } from "vitest";
import { startTranscribeStream } from "./transcribeClient";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));

vi.mock("@aws-sdk/client-transcribe-streaming", () => ({
  TranscribeStreamingClient: class {
    send = send;
    destroy() {}
  },
  StartStreamTranscriptionCommand: class {
    constructor(public input: { AudioStream: AsyncIterable<unknown> }) {}
  },
}));

vi.mock("@aws-sdk/credential-providers", () => ({ fromCognitoIdentityPool: vi.fn() }));
vi.mock("../config", () => ({
  config: {
    mode: { transcribe: "real" },
    region: "ap-south-1",
    identityPoolId: "ap-south-1:fixture",
  },
}));

it("accepts microphone audio before Transcribe returns its response", async () => {
  const chunk = Uint8Array.of(1, 2, 3, 4);
  const onCaption = vi.fn();
  const onError = vi.fn();
  send.mockImplementation(async ({ input }: { input: { AudioStream: AsyncGenerator<unknown> } }) => {
    expect((await input.AudioStream.next()).value).toEqual({ AudioEvent: { AudioChunk: chunk } });
    return {
      TranscriptResultStream: [{
        TranscriptEvent: { Transcript: { Results: [{
          ResultId: "test-segment",
          Alternatives: [{ Transcript: "Pass the tea" }],
          IsPartial: false,
        }] } },
      }],
    };
  });

  const stream = startTranscribeStream({ onCaption, onError });
  stream.pushAudio(chunk, 0.25);
  await vi.waitFor(() => expect(onCaption).toHaveBeenCalledWith(expect.objectContaining({
    segmentId: "test-segment",
    text: "Pass the tea",
    rms: 0.25,
  })));
  expect(onError).not.toHaveBeenCalled();
  await stream.stop();
});
