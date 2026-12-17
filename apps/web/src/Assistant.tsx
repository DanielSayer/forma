import type { ReactNode, RefObject } from "react";
import { ArrowUp, LoaderCircle, Mic, Square, X } from "lucide-react";
import type { useVoice } from "./useVoice";
import { Button } from "./ui/button";

/** The pill at the top of the screen. Every request, action and question starts here. */
export function Assistant({
  input,
  prompt,
  placeholder,
  busy,
  canSend,
  sendLabel,
  voice,
  onListen,
  onPrompt,
  onSubmit,
  children,
}: {
  input: RefObject<HTMLTextAreaElement | null>;
  prompt: string;
  placeholder: string;
  busy: boolean;
  canSend: boolean;
  sendLabel: string;
  voice: ReturnType<typeof useVoice>;
  onListen: () => void;
  onPrompt: (text: string) => void;
  onSubmit: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="os-assistant">
      <form
        className="assistant-pill glass"
        data-busy={busy}
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <span className="orb" aria-hidden="true" />
        <textarea
          rows={1}
          ref={input}
          maxLength={2000}
          aria-label="Prompt"
          placeholder={placeholder}
          value={prompt}
          disabled={busy}
          onChange={(e) => onPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              onSubmit();
            }
          }}
        />
        {voice.available && !busy && (
          <Button
            className="voice-button"
            size="icon"
            type="button"
            aria-label={voice.status ? "Cancel voice command" : "Start voice command"}
            aria-pressed={Boolean(voice.status)}
            onClick={voice.status ? voice.cancel : onListen}
          >
            {voice.status ? <Square fill="currentColor" /> : <Mic />}
          </Button>
        )}
        {(!voice.available || canSend || busy) && (
          <Button
            className="send"
            size="icon"
            type="submit"
            disabled={!canSend || busy}
            aria-label={sendLabel}
          >
            {busy ? <LoaderCircle className="animate-spin" /> : <ArrowUp />}
          </Button>
        )}
      </form>
      <div className="assistant-replies">
        {voice.status && (
          <Bubble>
            <div className="voice-status">
              <p role="status">{voice.status}</p>
              {voice.level !== undefined && (
                <span
                  className="voice-meter"
                  role="meter"
                  aria-label="Microphone level"
                  aria-valuemin={0}
                  aria-valuemax={5}
                  aria-valuenow={voice.level}
                >
                  {[1, 2, 3, 4, 5].map((step) => (
                    <span
                      key={step}
                      data-active={step <= (voice.level ?? 0)}
                      style={{ height: 3 + step * 3 }}
                    />
                  ))}
                </span>
              )}
            </div>
            {voice.preview && <p>{voice.preview}</p>}
          </Bubble>
        )}
        {voice.error && (
          <Bubble tone="error" onDismiss={voice.cancel}>
            <p role="alert">{voice.error}</p>
          </Bubble>
        )}
        {children}
      </div>
    </div>
  );
}

/** A reply under the pill, like a notification from the assistant. */
export function Bubble({
  children,
  tone = "info",
  onDismiss,
}: {
  children: ReactNode;
  tone?: "info" | "error";
  onDismiss?: () => void;
}) {
  return (
    <div className="bubble glass" data-tone={tone}>
      <span className="orb small" aria-hidden="true" />
      <div className="bubble-body">{children}</div>
      {onDismiss && (
        <button type="button" className="bubble-close" aria-label="Dismiss" onClick={onDismiss}>
          <X />
        </button>
      )}
    </div>
  );
}
