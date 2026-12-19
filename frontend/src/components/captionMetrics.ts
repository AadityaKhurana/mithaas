import type { MetricName } from "../../../shared/types";
import type { TranscriptTurn } from "./transcript";

const DUPLICATE_WINDOW_MS = 2000;
const MAX_DELAY_MS = 6 * 60 * 60 * 1000;

export function createCaptionMetrics(publish: (name: MetricName, value: number) => void) {
  const seen = new Map<string, "partial" | "final">();
  let recentFinals: { text: string; speaker: string; receivedAt: number }[] = [];

  function publishDelay(name: "PartialDelayMs" | "CaptionDelayMs", receivedAt: number, audioTime?: number) {
    if (audioTime === undefined) return;
    const delay = receivedAt - audioTime;
    if (delay >= 0 && delay <= MAX_DELAY_MS) publish(name, delay);
  }

  return (turn: TranscriptTurn, receivedAt: number) => {
    if (turn.type !== "spoken" || seen.get(turn.id) === "final") return;

    if (turn.isPartial) {
      if (seen.has(turn.id)) return;
      seen.set(turn.id, "partial");
      publishDelay("PartialDelayMs", receivedAt, turn.startMs);
      return;
    }

    seen.set(turn.id, "final");
    publishDelay("CaptionDelayMs", receivedAt, turn.endMs);

    const speaker = turn.speakerId ?? turn.speaker;
    const text = turn.text.normalize("NFKC").toLowerCase().replace(/[\p{P}\s]+/gu, " ").trim();
    recentFinals = recentFinals.filter((caption) => receivedAt - caption.receivedAt <= DUPLICATE_WINDOW_MS);
    const duplicate = !!text && recentFinals.some((caption) => caption.text === text && caption.speaker !== speaker);
    if (text) recentFinals.push({ text, speaker, receivedAt });
    publish("DuplicateCaption", Number(duplicate));
  };
}
