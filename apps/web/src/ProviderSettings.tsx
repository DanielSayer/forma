import {
  Check,
  ChevronDown,
  ExternalLink,
  KeyRound,
  MessageCircle,
  ShieldCheck,
} from "lucide-react";
import type { ReactNode } from "react";

export type Source = "openai" | "chatgpt";
export type Choice = { id: string; name: string };
export type PlanStatus = {
  retry?: boolean;
  pending?: boolean;
  account?: string;
  models?: Choice[];
  error?: string;
};

/** The saved model if the plan still offers it, otherwise the plan's first model. */
export function pickModel(models: Choice[] | undefined) {
  return (
    models?.find((m) => m.id === localStorage.getItem("forma.model"))?.id ?? models?.[0]?.id ?? ""
  );
}

/** Provider choice and account details, shown in Settings. */
export function ProviderSettings({
  busy,
  provider,
  connected,
  onProvider,
  children,
}: {
  busy: boolean;
  provider: Source;
  connected?: boolean;
  onProvider: (next: Source) => void;
  children: ReactNode;
}) {
  return (
    <div className="settings">
      <div className="provider-heading">
        <h3 id="provider-title">AI provider</h3>
        {connected !== undefined && (
          <span data-connected={connected}>{connected ? "Connected" : "Not connected"}</span>
        )}
      </div>
      <div role="radiogroup" aria-labelledby="provider-title" className="provider-options">
        {(["chatgpt", "openai"] as const).map((id) => {
          const chat = id === "chatgpt";
          const Icon = chat ? MessageCircle : KeyRound;
          const title = chat ? "ChatGPT plan" : "OpenAI API";
          return (
            <label key={id} className="provider-option" data-provider={id}>
              <input
                type="radio"
                name="provider"
                aria-label={title}
                disabled={busy}
                checked={id === provider}
                onChange={() => onProvider(id)}
              />
              <span className="provider-icon">
                <Icon aria-hidden="true" />
              </span>
              <span>
                {title}
                <small>
                  {chat ? "Use your ChatGPT subscription" : "Pay per use with an API key"}
                </small>
              </span>
              <span className="provider-mark">
                {id === provider && <Check strokeWidth={3} aria-hidden="true" />}
              </span>
            </label>
          );
        })}
      </div>
      <div className="connection">{children}</div>
      <details className="privacy">
        <summary>
          <ShieldCheck aria-hidden="true" /> Privacy and access <ChevronDown aria-hidden="true" />
        </summary>
        <p>
          Forma sends your requests, recent conversation and app names to OpenAI. It also sends
          controls and values from apps it inspects, and definitions for edits.
        </p>
        <p>
          Anyone using this device can use the connected account.{" "}
          {provider === "openai"
            ? "API usage is billed separately from ChatGPT."
            : "Requests count towards your plan limits."}
        </p>
      </details>
    </div>
  );
}

export function PlanAccount({
  status,
  model,
  busy,
  onModel,
}: {
  status: PlanStatus;
  model: string;
  busy: boolean;
  onModel: (id: string) => void;
}) {
  return (
    <>
      <label>
        ChatGPT model
        <select
          disabled={busy}
          value={model}
          onChange={(e) => {
            onModel(e.target.value);
            localStorage.setItem("forma.model", e.target.value);
          }}
        >
          {status.models?.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      <div className="account">
        <span>
          <i className="connected" /> {status.account}
        </span>
        <a href="https://chatgpt.com/#settings/Usage" target="_blank" rel="noreferrer">
          Manage usage <ExternalLink size={14} />
        </a>
      </div>
    </>
  );
}
