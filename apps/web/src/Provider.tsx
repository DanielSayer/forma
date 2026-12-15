import { Button } from "./ui/button";
import { useEffect, useState } from "react";
import { apiUrl, onDevice, unreachable } from "./device";
import { decideOnServer, generateOnServer } from "./generation";
import { useNativeProvider } from "./NativeProvider";
import {
  PlanAccount,
  ProviderSettings,
  pickModel,
  type PlanStatus as Status,
  type Source,
} from "./ProviderSettings";

async function post(path: string, session?: string) {
  const response = await fetch(apiUrl(path), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session }),
  });
  if (!response.ok) throw Error(unreachable);
  return response.json();
}
/** AI settings in the browser, where the local development server calls OpenAI. */
function useServerProvider() {
  // `forma.local` records a choice other than ChatGPT, so a saved session stays unused if chosen.
  const [provider, setProvider] = useState<Source>(() =>
    localStorage.getItem("forma.session") && localStorage.getItem("forma.local") !== "true"
      ? "chatgpt"
      : "openai",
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
        else setModel(pickModel(data.models));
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
  const request = provider === "openai" ? { provider } : { provider, session, model };
  async function generate(prompt: string, definition?: unknown) {
    try {
      return await generateOnServer({ prompt, definition, ...request });
    } catch (e) {
      if (provider === "chatgpt") retry();
      throw e;
    }
  }
  async function decide(input: unknown) {
    try {
      return await decideOnServer({ input, ...request });
    } catch (e) {
      if (provider === "chatgpt") retry();
      throw e;
    }
  }
  function settings(busy: boolean) {
    return (
      <ProviderSettings
        busy={busy}
        provider={provider}
        onProvider={(next) => {
          localStorage.setItem("forma.local", String(next !== "chatgpt"));
          setProvider(next);
        }}
      >
        <p>
          {"Your requests, recent conversation turns, app names, selected app controls and values, and app definitions go to OpenAI. " +
            (provider === "openai"
              ? "API usage is billed separately."
              : "Requests use your ChatGPT plan.")}
        </p>
        {provider === "chatgpt" && (
          <>
            {status.error && <p role="alert">{status.error}</p>}
            {status.account ? (
              <PlanAccount status={status} model={model} busy={busy} onModel={setModel} />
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
      </ProviderSettings>
    );
  }
  return {
    settings,
    ready,
    provider,
    generate,
    decide,
    setup: connect,
    waiting: Boolean(status.pending),
    problem: status.error,
  };
}

/** The Android app calls OpenAI natively; the browser uses the development server. */
export const useProvider = onDevice ? useNativeProvider : useServerProvider;
