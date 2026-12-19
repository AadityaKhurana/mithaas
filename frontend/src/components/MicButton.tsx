
type MicButtonProps = {
    mode: "open" | "push-to-talk";
    isRecording: boolean;
    disabled?: boolean;
    onToggle: () => void;
    onPressStart: () => void;
    onPressEnd: () => void;
  };
  
  function MicButton({
    mode,
    isRecording,
    disabled = false,
    onToggle,
    onPressStart,
    onPressEnd,
  }: MicButtonProps) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={mode === "open" ? onToggle : undefined}
        onPointerDown={
          mode === "push-to-talk" ? onPressStart : undefined
        }
        onPointerUp={
          mode === "push-to-talk" ? onPressEnd : undefined
        }
        onPointerLeave={
          mode === "push-to-talk" ? onPressEnd : undefined
        }
        onPointerCancel={
          mode === "push-to-talk" ? onPressEnd : undefined
        }
      >
        {isRecording
          ? "Stop microphone"
          : mode === "push-to-talk"
            ? "Hold to speak"
            : "Start microphone"}
      </button>
    );
  }
  
  export default MicButton;
  