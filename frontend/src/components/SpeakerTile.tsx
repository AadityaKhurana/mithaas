import { useLayoutEffect, useRef } from "react";
import type { TranscriptTurn } from "./transcript";

export default function SpeakerTile({ speaker, turns }: {
  speaker: string;
  turns: TranscriptTurn[];
}) {
  const captions = useRef<HTMLDivElement>(null);
  const latest = turns.at(-1);

  useLayoutEffect(() => {
    if (captions.current) captions.current.scrollTop = captions.current.scrollHeight;
  }, [latest]);

  return (
    <section className="speaker-tile">
      <h3>{speaker}</h3>
      <div className="speaker-tile-captions" ref={captions} tabIndex={0} role="region" aria-label={`Live captions for ${speaker}`}>
        {turns.map((turn) => <p key={turn.id} data-partial={turn.isPartial}>{turn.text}</p>)}
      </div>
    </section>
  );
}
