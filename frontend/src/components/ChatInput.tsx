
import { useEffect, useRef, useState } from "react";

type ChatInputProps = {
  onSend: (message: string) => void;
  disabled?: boolean;
};

type SpeechStatus = "idle" | "starting" | "speaking" | "failed";

function ChatInput({ onSend, disabled = false }: ChatInputProps) {
  const [message, setMessage] = useState("");
  const [speechStatus, setSpeechStatus] = useState<SpeechStatus>("idle");
  const currentSpeech = useRef<SpeechSynthesisUtterance | null>(null);
  const speech = typeof window.SpeechSynthesisUtterance === "function" ? window.speechSynthesis : undefined;

  useEffect(() => {
    return () => {
      if (currentSpeech.current) {
        currentSpeech.current = null;
        speech?.cancel();
      }
    };
  }, [speech]);

  function speak(text: string) {
    if (!speech || currentSpeech.current) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = navigator.language;
    currentSpeech.current = utterance;
    setSpeechStatus("starting");

    function finish(status: SpeechStatus) {
      if (currentSpeech.current !== utterance) return;
      currentSpeech.current = null;
      setSpeechStatus(status);
    }

    utterance.onstart = () => {
      if (currentSpeech.current === utterance) setSpeechStatus("speaking");
    };
    utterance.onend = () => finish("idle");
    utterance.onerror = () => finish("failed");
    try {
      speech.speak(utterance);
    } catch {
      finish("failed");
    }
  }

  function stopSpeaking() {
    currentSpeech.current = null;
    speech?.cancel();
    setSpeechStatus("idle");
  }

  function sendReply(readAloud: boolean) {
    const trimmedMessage = message.trim();
    if (!trimmedMessage || disabled || (readAloud && currentSpeech.current)) return;

    // Keep synthesis in the button event so browsers can play it on this device.
    onSend(trimmedMessage);
    if (readAloud) speak(trimmedMessage);
    setMessage("");
  }

  const isReading = speechStatus === "starting" || speechStatus === "speaking";
  const canSend = !disabled && Boolean(message.trim());

  return (
    <form className="reply-form" onSubmit={(event) => { event.preventDefault(); sendReply(false); }}>
      <input
        type="text"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        placeholder="Type a reply..."
        aria-label="Typed reply"
        maxLength={4000}
        disabled={disabled}
      />

      <div className="reply-actions">
        {speech && (isReading ? (
          <button className="secondary-button" type="button" onClick={stopSpeaking}>Stop speech</button>
        ) : (
          <button className="secondary-button" type="button" onClick={() => sendReply(true)} disabled={!canSend}>Speak &amp; send</button>
        ))}
        <button className="primary-button" type="submit" disabled={!canSend}>Send</button>
      </div>
      <p className="reply-speech-status" role="status">
        {speechStatus === "starting" && "Starting speech…"}
        {speechStatus === "speaking" && "Reading your reply aloud."}
        {speechStatus === "failed" && "Couldn’t read the reply aloud on this device."}
      </p>
    </form>
  );
}

export default ChatInput;
