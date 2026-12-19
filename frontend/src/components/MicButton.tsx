type MicButtonProps = {
  mode: "open" | "push-to-talk";
  isRecording: boolean;
  disabled?: boolean;
  onToggle: () => void;
  onPressStart: () => void;
  onPressEnd: () => void;
};

export default function MicButton({
  mode, isRecording, disabled = false, onToggle, onPressStart, onPressEnd,
}: MicButtonProps) {
  const pushToTalk = mode === "push-to-talk";
  return (
    <button
      type="button"
      className="mic-button"
      data-mode={mode}
      data-recording={isRecording}
      disabled={disabled}
      aria-pressed={pushToTalk ? undefined : isRecording}
      onClick={pushToTalk ? undefined : onToggle}
      onPointerDown={pushToTalk ? (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        onPressStart();
      } : undefined}
      onPointerUp={pushToTalk ? onPressEnd : undefined}
      onPointerCancel={pushToTalk ? onPressEnd : undefined}
      onLostPointerCapture={pushToTalk ? onPressEnd : undefined}
      onBlur={pushToTalk ? onPressEnd : undefined}
      onContextMenu={pushToTalk ? (event) => event.preventDefault() : undefined}
      onKeyDown={pushToTalk ? (event) => {
        if (event.key === " " || event.key === "Enter") {
          event.preventDefault();
          if (!event.repeat) onPressStart();
        }
      } : undefined}
      onKeyUp={pushToTalk ? (event) => {
        if (event.key === " " || event.key === "Enter") {
          event.preventDefault();
          onPressEnd();
        }
      } : undefined}
    >
      <span className="mic-symbol" aria-hidden="true" />
      {pushToTalk
        ? (isRecording ? "Release to stop" : "Hold to speak")
        : (isRecording ? "Stop microphone" : "Start microphone")}
    </button>
  );
}
