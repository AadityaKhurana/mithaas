import { useMemo, type ReactNode } from "react";
import CaptionCard from "./CaptionCard";
import { groupTranscript, type TranscriptTurn } from "./transcript";

export default function TranscriptRows({
  turns, columnCapacity, renderReport,
}: {
  turns: TranscriptTurn[];
  columnCapacity: number;
  renderReport: (turn: TranscriptTurn) => ReactNode;
}) {
  const rows = useMemo(() => groupTranscript(turns), [turns]);
  return (
    <div className="transcript-rows">
      {rows.map((row) => (
        <div
          className="transcript-row"
          key={row[0][0].id}
          data-overlap={row.length > 1}
          style={{ gridTemplateColumns: `repeat(${Math.min(row.length, columnCapacity)}, minmax(0, 1fr))` }}
        >
          {row.map((column) => (
            <div className="transcript-column" key={column[0].id}>
              {column.map((turn) => (
                <div className="transcript-turn" key={turn.id}>
                  <CaptionCard speaker={turn.speaker} colour={turn.colour} text={turn.text} type={turn.type} isPartial={turn.isPartial} />
                  {renderReport(turn)}
                </div>
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
