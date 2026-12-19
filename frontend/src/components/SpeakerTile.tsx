import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { TranscriptTurn } from "./transcript";

export default function SpeakerTile({ speaker, turns, columnCapacity, renderReport }: {
  speaker: string;
  turns: TranscriptTurn[];
  columnCapacity: number;
  renderReport: (turn: TranscriptTurn) => ReactNode;
}) {
  const captions = useRef<HTMLDivElement>(null);
  const latest = turns.at(-1);

  useLayoutEffect(() => {
    if (captions.current) captions.current.scrollTop = captions.current.scrollHeight;
  }, [latest, columnCapacity]);

  return (
    <section className="speaker-tile">
      <h3 title={speaker}>{speaker}</h3>
      <div className="speaker-tile-captions" ref={captions} tabIndex={0} role="region" aria-label={`Live captions for ${speaker}`}>
        {turns.map((turn) => (
          <div key={turn.id}>
            <p data-partial={turn.isPartial}>{turn.text}</p>
            {renderReport(turn)}
          </div>
        ))}
      </div>
    </section>
  );
}
