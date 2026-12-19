import type { CSSProperties } from "react";

type CaptionCardProps = {
  speaker: string;
  colour?: string;
  text: string;
  type: "spoken" | "typed";
  isPartial?: boolean;
};

export default function CaptionCard({ speaker, colour, text, type, isPartial = false }: CaptionCardProps) {
  const accent = colour && /^#[\da-f]{6}$/i.test(colour)
    ? { "--speaker-accent": colour } as CSSProperties
    : undefined;

  return (
    <article className="caption-card" data-kind={type} data-partial={isPartial} style={accent}>
      <header className="caption-card-header">
        <span className="speaker-dot" aria-hidden="true" />
        <strong>{speaker}</strong>
        {type === "typed" && <span className="caption-badge">Typed reply</span>}
        {isPartial && <span className="caption-badge">In progress</span>}
      </header>
      <p>{text}</p>
    </article>
  );
}
