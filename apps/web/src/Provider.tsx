import { useEffect, useState } from "react";

type Choice = { id: string; name: string };
type Status = { pending?: boolean; account?: string; models?: Choice[]; error?: string };
type Source = "ollama" | "openai" | "chatgpt";
async function post(path: string, session?: string) {
  const response = await fetch("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session }),
  });
  if (!response.ok) throw Error("Cannot reach Forma. Start the development server and try again.");
  return response.json();
}
export function useProvider() {
  const [provider, setProvider] = useState<Source>("ollama");
  const [session, setSession] = useState(() => sessionStorage.getItem("forma.session") ?? "");
  const [status, setStatus] = useState<Status>({});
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
        else setModel(data.models?.[0]?.id ?? "");
      } catch {
        if (!closed) setStatus({ error: "Could not check your ChatGPT session." });
      }
    }
    void refresh();
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, [session]);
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
      sessionStorage.setItem("forma.session", data.session);
      setSession(data.session);
      tab.location.replace(data.url);
    } catch {
      tab.close();
      setStatus({ error: "Could not start ChatGPT sign-in. Check the local server." });
    }
  }
  async function disconnect() {
    try {
      await post("disconnect", session);
      sessionStorage.removeItem("forma.session");
      setSession("");
      setModel("");
      setStatus({});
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
    return (
      <select
        aria-label="AI provider"
        disabled={busy}
        value={provider}
        onChange={(e) => setProvider(e.target.value as Source)}
      >
        <option value="ollama">Local Ollama</option>
        <option value="chatgpt">ChatGPT plan</option>
        <option value="openai">OpenAI API</option>
      </select>
    );
  }
  function details(busy: boolean) {
    if (provider === "ollama") return null;
    return (
      <div className="provider">
        <p>
          Prompts and app definitions go to OpenAI.{" "}
          {provider === "openai"
            ? "API usage is billed separately."
            : "Requests use your ChatGPT plan."}
        </p>
        {provider === "chatgpt" && (
          <>
            {status.error && <p role="alert">{status.error}</p>}
            {status.account ? (
              <>
                <span>{status.account}</span>
                <select
                  aria-label="ChatGPT model"
                  disabled={busy}
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                >
                  {status.models?.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <a href="https://chatgpt.com/#settings/Usage" target="_blank" rel="noreferrer">
                  Manage usage
                </a>
              </>
            ) : status.pending ? (
              <span>Waiting for ChatGPT…</span>
            ) : (
              <button type="button" onClick={connect}>
                Continue with ChatGPT
              </button>
            )}
            {session && (
              <button type="button" disabled={busy} onClick={disconnect}>
                {status.pending ? "Cancel" : "Disconnect"}
              </button>
            )}
          </>
        )}
      </div>
    );
  }
  return { controls, details, request, ready, provider };
}
