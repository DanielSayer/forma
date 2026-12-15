import { ExternalLink } from "lucide-react";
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
  onProvider,
  children,
}: {
  busy: boolean;
  provider: Source;
  onProvider: (next: Source) => void;
  children: ReactNode;
}) {
  return (
    <div className="settings">
      <label>
        AI provider
        <select
          disabled={busy}
          value={provider}
          onChange={(e) => onProvider(e.target.value as Source)}
        >
          <option value="chatgpt">ChatGPT plan</option>
          <option value="openai">OpenAI API</option>
        </select>
      </label>
      {children}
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
