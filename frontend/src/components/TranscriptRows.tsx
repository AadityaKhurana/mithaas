import { useMemo } from "react";
import CaptionCard from "./CaptionCard";
import { groupTranscript, type TranscriptTurn } from "./transcript";

export default function TranscriptRows({
  turns, onReport, reported,
}: {
  turns: TranscriptTurn[];
  onReport?: (id: string) => void;
  reported?: string[];
}) {
  const rows = useMemo(() => groupTranscript(turns), [turns]);
  return (
    <div className="transcript-rows">
      {rows.map((row) => (
        <div className="transcript-row" key={row[0][0].id} data-overlap={row.length > 1} data-many-speakers={row.length > 2}>
          {row.map((column) => (
            <div className="transcript-column" key={column[0].id}>
              {column.map((turn) => (
                <div className="transcript-turn" key={turn.id}>
                  <CaptionCard speaker={turn.speaker} colour={turn.colour} text={turn.text} type={turn.type} isPartial={turn.isPartial} />
                  {onReport && turn.type === "spoken" && !turn.isPartial && (
                    <button
                      className="wrong-speaker-button"
                      onClick={() => onReport(turn.id)}
                      disabled={reported?.includes(turn.id)}
                    >
                      {reported?.includes(turn.id) ? "Reported" : "Wrong speaker?"}
                    </button>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
