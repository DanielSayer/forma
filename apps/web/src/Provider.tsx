import { ChevronDown, Cpu, Cloud, ExternalLink } from "lucide-react";
import { Panel } from "./Panel";
import { Button } from "./ui/button";
import { useEffect, useState } from "react";
import { apiUrl, providerNote, unreachable } from "./device";

type Choice = { id: string; name: string };
type Status = {
  retry?: boolean;
  pending?: boolean;
  account?: string;
  models?: Choice[];
  error?: string;
};
type Source = "ollama" | "openai" | "chatgpt";
async function post(path: string, session?: string) {
  const response = await fetch(apiUrl(path), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session }),
  });
  if (!response.ok) throw Error(unreachable);
  return response.json();
}
export function useProvider() {
  const [provider, setProvider] = useState<Source>(() =>
    localStorage.getItem("forma.session") && localStorage.getItem("forma.local") !== "true"
      ? "chatgpt"
      : "ollama",
  );
  const [session, setSession] = useState(() => localStorage.getItem("forma.session") ?? "");
  const [status, setStatus] = useState<Status>({});
  const [attempt, setAttempt] = useState(0);
  const retry = () => setAttempt((n) => n + 1);
  const [model, setModel] = useState("");
  useEffect(() => {
    if (!session) return;
    let closed = false;
    let timer: number;
    async function refresh() {
      try {
        const data: Status = await post("session", session);
        if (closed) return;
        setStatus(data);
        if (data.pending) timer = window.setTimeout(refresh, 1200);
        else
          setModel(
            data.models?.find((m) => m.id === localStorage.getItem("forma.model"))?.id ??
              data.models?.[0]?.id ??
              "",
          );
      } catch {
        if (!closed) setStatus({ error: "Could not check your ChatGPT session.", retry: true });
      }
    }
    void refresh();
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, [session, attempt]);
  useEffect(() => {
    function sync(e: StorageEvent) {
      if (e.key !== "forma.session" && e.key !== null) return;
      setSession(e.newValue ?? "");
      setStatus({});
      setModel("");
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  async function connect() {
    const tab = window.open("about:blank", "_blank");
    if (!tab) {
      setStatus({ error: "Allow pop-ups to sign in." });
      return;
    }
    tab.opener = null;
    setStatus({ pending: true });
    try {
      const data = await post("connect");
      localStorage.setItem("forma.session", data.session);
      setSession(data.session);
      tab.location.replace(data.url);
    } catch {
      tab.close();
      setStatus({ error: "Could not start ChatGPT sign-in. Check the local server." });
    }
  }
  async function disconnect() {
    try {
      const result = await post("disconnect", session);
      if (localStorage.getItem("forma.session") === session)
        localStorage.removeItem("forma.session");
      setSession("");
      setModel("");
      setStatus({ error: result.error });
    } catch {
      setStatus({
        ...status,
        error: "Could not disconnect. Retry or stop the development server.",
      });
    }
  }
  const ready = provider !== "chatgpt" || Boolean(status.account && model);
  const request =
    provider === "ollama"
      ? {}
      : provider === "openai"
        ? { provider }
        : { provider, session, model };
  function controls(busy: boolean) {
    const active = status.models?.find((m) => m.id === model);
    const title =
      provider === "ollama"
        ? "Local Ollama"
        : provider === "openai"
          ? "OpenAI API"
          : (active?.name ?? "ChatGPT plan");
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
            {provider === "ollama" ? <Cpu /> : <Cloud />}
            <span className="truncate">{title}</span>
            {provider === "chatgpt" && ready && <i aria-label="Connected" className="connected" />}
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
              onChange={(e) => {
                const next = e.target.value as Source;
                localStorage.setItem("forma.local", String(next !== "chatgpt"));
                setProvider(next);
              }}
            >
              <option value="ollama">Local Ollama</option>
              <option value="chatgpt">ChatGPT plan</option>
              <option value="openai">OpenAI API</option>
            </select>
          </label>
          <p>
            {provider === "ollama"
              ? "Prompts and app definitions stay on this device."
              : "Prompts and app definitions go to OpenAI. " +
                (provider === "openai"
                  ? "API usage is billed separately."
                  : "Requests use your ChatGPT plan.")}
            {providerNote}
          </p>
          {provider === "chatgpt" && (
            <>
              {status.error && <p role="alert">{status.error}</p>}
              {status.account ? (
                <>
                  <label>
                    ChatGPT model
                    <select
                      disabled={busy}
                      value={model}
                      onChange={(e) => {
                        setModel(e.target.value);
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
              ) : status.retry ? (
                <Button onClick={retry}>Retry connection</Button>
              ) : status.pending ? (
                <span>Waiting for ChatGPT…</span>
              ) : (
                <Button onClick={connect}>Continue with ChatGPT</Button>
              )}
              {session && (
                <Button variant="outline" disabled={busy} onClick={disconnect}>
                  {status.pending ? "Cancel" : "Disconnect"}
                </Button>
              )}
            </>
          )}
        </div>
      </Panel>
    );
  }
  return { controls, request, ready, provider, retry };
}
