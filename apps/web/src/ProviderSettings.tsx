import { ChevronDown, Cloud, ExternalLink } from "lucide-react";
import type { ReactNode } from "react";
import { Panel } from "./Panel";
import { Button } from "./ui/button";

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

export function ProviderSettings({
  busy,
  provider,
  title,
  connected,
  onProvider,
  children,
}: {
  busy: boolean;
  provider: Source;
  title: string;
  connected: boolean;
  onProvider: (next: Source) => void;
  children: ReactNode;
}) {
  return (
    <Panel
      title="AI settings"
      trigger={
        <Button
          variant="ghost"
          disabled={busy}
          className="source"
          aria-label={"AI settings, " + title}
        >
          <Cloud />
          <span className="truncate">{title}</span>
          {connected && <i aria-label="Connected" className="connected" />}
          <ChevronDown className="size-3.5" />
        </Button>
      }
    >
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
    </Panel>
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
