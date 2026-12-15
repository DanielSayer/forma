import type { ReactNode, RefObject } from "react";
import { ArrowUp, LoaderCircle, X } from "lucide-react";
import { Button } from "./ui/button";

/** The pill at the top of the screen. Every request, action and question starts here. */
export function Assistant({
  input,
  prompt,
  placeholder,
  busy,
  canSend,
  sendLabel,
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
        <Button
          className="send"
          size="icon"
          type="submit"
          disabled={!canSend || busy}
          aria-label={sendLabel}
        >
          {busy ? <LoaderCircle className="animate-spin" /> : <ArrowUp />}
        </Button>
      </form>
      {children && <div className="assistant-replies">{children}</div>}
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
