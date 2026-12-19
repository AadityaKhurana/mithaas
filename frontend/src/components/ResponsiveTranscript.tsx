import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import SpeakerTile from "./SpeakerTile";
import TranscriptRows from "./TranscriptRows";
import { getLiveSpeakerGrid, type TranscriptTurn } from "./transcript";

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
  const [columnCapacity, setColumnCapacity] = useState(1);
  const [clock, refreshSpeakerActivity] = useState(0);
  const [autoScroll, setAutoScroll] = useState(true);
  const liveGrid = useMemo(
    () => getLiveSpeakerGrid(turns, performance.now(), columnCapacity),
    [turns, columnCapacity, clock],
  );
  const history = liveGrid?.history ?? turns;
  const gridExpiry = liveGrid?.expiresAt;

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

  useEffect(() => {
    if (gridExpiry === undefined) return;
    const timeout = window.setTimeout(
      () => refreshSpeakerActivity((value) => value + 1),
      Math.ceil(gridExpiry - performance.now()),
    );
    return () => window.clearTimeout(timeout);
  }, [gridExpiry]);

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
      {liveGrid && (
        <div className="speaker-grid" role="group" aria-label="Live speakers">
          {liveGrid.tiles.map(({ speaker, current, turns }) => (
            <SpeakerTile key={speaker} speaker={current.speaker} turns={turns} columnCapacity={columnCapacity} renderReport={renderReport} />
          ))}
        </div>
      )}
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
