
type CaptionCardProps = {
    speaker: string;
    colour?: string;
    text: string;
    type: "spoken" | "typed";
    isPartial?: boolean;
  };
  
  function CaptionCard({
    speaker,
    colour = "#333333",
    text,
    type,
    isPartial = false,
  }: CaptionCardProps) {
    return (
      <div
        className="caption-card"
        style={{
          borderLeft: `5px solid ${colour}`,
          opacity: isPartial ? 0.65 : 1,
        }}
      >
        <div className="caption-card-header">
          <strong style={{ color: colour }}>{speaker}</strong>
  
          {type === "typed" && (
            <span className="caption-badge typed-badge">
              Typed reply
            </span>
          )}
  
          {isPartial && (
            <span className="caption-badge live-badge">
              Live
            </span>
          )}
        </div>
  
        <p>{text}</p>
      </div>
    );
  }
  
  export default CaptionCard;
  
  