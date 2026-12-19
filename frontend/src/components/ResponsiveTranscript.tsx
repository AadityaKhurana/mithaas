import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import SpeakerTile from "./SpeakerTile";
import TranscriptRows from "./TranscriptRows";
import type { TranscriptTurn } from "./transcript";
import { useSpeakerGrid } from "./useSpeakerGrid";

type ResponsiveTranscriptProps = {
  turns: TranscriptTurn[];
  feedClassName: string;
  labelledBy: string;
  empty: ReactNode;
  largeText?: boolean;
  pauseOnScroll?: boolean;
  historyLimit?: number;
  onReport?: (id: string) => void;
  reported?: string[];
};

export default function ResponsiveTranscript({
  turns, feedClassName, labelledBy, empty, largeText, pauseOnScroll, historyLimit, onReport, reported,
}: ResponsiveTranscriptProps) {
  const feedRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const revealRef = useRef<HTMLDivElement>(null);
  const [columnCapacity, setColumnCapacity] = useState(1);
  const [autoScroll, setAutoScroll] = useState(true);
  const { grid, isOpen } = useSpeakerGrid(turns, columnCapacity);
  const history = isOpen && grid ? grid.history : turns;

  useLayoutEffect(() => {
    const feed = feedRef.current;
    const measure = measureRef.current;
    if (!feed || !measure) return;

    function updateCapacity() {
      if (!feed || !measure) return;
      const style = getComputedStyle(feed);
      const width = feed.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const minimum = measure.getBoundingClientRect().width;
      const gap = parseFloat(style.columnGap);
      if (minimum > 0) setColumnCapacity(Math.max(1, Math.floor((width + gap) / (minimum + gap))));
    }

    updateCapacity();
    const observer = new ResizeObserver(updateCapacity);
    observer.observe(feed);
    observer.observe(measure);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const reveal = revealRef.current;
    if (!reveal) return;
    if (!isOpen && reveal.contains(document.activeElement)) feedRef.current?.focus({ preventScroll: true });
    reveal.inert = !isOpen;
  }, [isOpen]);

  useLayoutEffect(() => {
    const feed = feedRef.current;
    if (autoScroll && feed) feed.scrollTop = feed.scrollHeight;
  }, [history, autoScroll, columnCapacity, largeText]);

  function handleScroll() {
    const feed = feedRef.current;
    if (feed) setAutoScroll(feed.scrollHeight - feed.scrollTop - feed.clientHeight < 30);
  }

  function renderReport(turn: TranscriptTurn) {
    if (!onReport || turn.type !== "spoken" || turn.isPartial) return null;
    const isReported = reported?.includes(turn.id);
    return (
      <button className="wrong-speaker-button" onClick={() => onReport(turn.id)} disabled={isReported}>
        {isReported ? "Reported" : "Wrong speaker?"}
      </button>
    );
  }

  return (
    <div className="transcript-display" data-large-text={largeText}>
      <span className="transcript-column-measure" ref={measureRef} aria-hidden="true" />
      <div className="speaker-grid-reveal" ref={revealRef} data-open={isOpen}>
        <div className="speaker-grid-reveal-content">
          {grid && (
            <div className="speaker-grid" role="group" aria-label="Live speakers">
              {grid.tiles.map((tile, index) => tile ? (
                <SpeakerTile key={`speaker-${tile.id}`} speaker={tile.speaker} turns={tile.turns} columnCapacity={columnCapacity} renderReport={renderReport} />
              ) : (
                <div key={`slot-${index}`} aria-hidden="true" />
              ))}
            </div>
          )}
        </div>
      </div>
      <div
        className={feedClassName}
        ref={feedRef}
        onScroll={pauseOnScroll ? handleScroll : undefined}
        tabIndex={0}
        role="log"
        aria-labelledby={labelledBy}
        aria-relevant="additions"
      >
        {turns.length === 0 ? empty : (
          <TranscriptRows
            turns={historyLimit === undefined ? history : history.slice(-historyLimit)}
            columnCapacity={columnCapacity}
            renderReport={renderReport}
          />
        )}
      </div>
      {!autoScroll && (
        <div className="transcript-footer">
          <span>Live scrolling paused</span>
          <button className="secondary-button" onClick={() => setAutoScroll(true)}>Jump to latest <span aria-hidden="true">↓</span></button>
        </div>
      )}
    </div>
  );
}
