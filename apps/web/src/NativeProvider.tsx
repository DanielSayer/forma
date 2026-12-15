import { useEffect, useState } from "react";
import { Button } from "./ui/button";
import { apiModel } from "../server/apiModel";
import { decideOnDevice, failure, formaAI, generateOnDevice, type DeviceStatus } from "./nativeAI";
import { PlanAccount, ProviderSettings, pickModel, type Source } from "./ProviderSettings";

const choice = "forma.device-provider";
const apiModelKey = "forma.api-model";
const shared = " Anyone using this tablet can create and edit apps with it until you remove it.";

function ApiModelField({ value, save }: { value: string; save: (id: string) => void }) {
  const [draft, setDraft] = useState(value);
  const id = draft.trim();
  const valid = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(id) && !id.startsWith("sk-");
  return (
    <>
      <label>
        API model ID
        <input
          value={draft}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setDraft(e.target.value)}
          aria-invalid={!valid}
        />
      </label>
      {!valid && <p role="alert">Enter a model ID such as {apiModel}.</p>}
      {draft !== value ? (
        <Button
          disabled={!valid}
          onClick={() => {
            save(id);
            setDraft(id);
          }}
        >
          Save model
        </Button>
      ) : (
        value !== apiModel && (
          <Button
            variant="outline"
            onClick={() => {
              save(apiModel);
              setDraft(apiModel);
            }}
          >
            Reset to {apiModel}
          </Button>
        )
      )}
    </>
  );
}

/** AI settings in the Android app, where the tablet itself calls OpenAI. */
export function useNativeProvider() {
  const [provider, setProvider] = useState<Source>(() =>
    localStorage.getItem(choice) === "openai" ? "openai" : "chatgpt",
  );
  const [status, setStatus] = useState<DeviceStatus>();
  const [model, setModel] = useState("");
  const [apiId, setApiId] = useState(() => localStorage.getItem(apiModelKey) || apiModel);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const refresh = () => setAttempt((n) => n + 1);
  const plan = status?.chatgpt ?? {};

  useEffect(() => {
    let closed = false;
    let timer: number;
    async function check() {
      try {
        const next = await formaAI.status();
        if (closed) return;
        setStatus(next);
        setModel(pickModel(next.chatgpt.models));
        if (next.chatgpt.pending) timer = window.setTimeout(check, 1200);
      } catch (e) {
        if (!closed) setError(failure(e, "Could not read AI settings on this tablet."));
      }
    }
    void check();
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, [attempt]);
  useEffect(() => {
    // Sign-in finishes in the browser, so look again when Forma comes back to the front.
    const show = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", show);
    return () => document.removeEventListener("visibilitychange", show);
  }, []);

  async function act(task: () => Promise<unknown>, fallback: string) {
    setWorking(true);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(failure(e, fallback));
    } finally {
      setWorking(false);
      refresh();
    }
  }
  const connect = () =>
    act(() => formaAI.connectChatGPT(), "Could not start ChatGPT sign-in. Try again.");
  const disconnect = () =>
    act(async () => {
      const result = await formaAI.disconnectChatGPT();
      if (result.error) throw Error(result.error);
    }, "Could not disconnect. Try again.");
  const enterKey = () => act(() => formaAI.enterApiKey(), "Could not save the key. Try again.");
  const removeKey = () => act(() => formaAI.removeApiKey(), "Could not remove the key. Try again.");

  const ready = provider === "openai" ? Boolean(status?.apiKey) : Boolean(plan.account && model);
  const selected = provider === "openai" ? apiId : model;
  async function generate(prompt: string, definition?: unknown) {
    try {
      return await generateOnDevice(formaAI, { provider, model: selected, prompt, definition });
    } finally {
      refresh();
    }
  }
  async function decide(input: unknown) {
    try {
      return await decideOnDevice(formaAI, { provider, model: selected, input });
    } finally {
      refresh();
    }
  }

  function settings(busy: boolean) {
    const disabled = busy || working;
    return (
      <ProviderSettings
        busy={busy}
        provider={provider}
        onProvider={(next) => {
          localStorage.setItem(choice, next);
          setProvider(next);
          setError("");
        }}
      >
        <p>
          Your requests, recent conversation turns, app names, selected app controls and values, and
          app definitions go straight from this tablet to OpenAI.{" "}
          {provider === "openai"
            ? "Usage is billed to your API key's OpenAI account, separately from ChatGPT." + shared
            : "Requests use your ChatGPT plan's limits." + shared}
        </p>
        {provider === "openai" && (
          <ApiModelField
            value={apiId}
            save={(id) => {
              if (id === apiModel) localStorage.removeItem(apiModelKey);
              else localStorage.setItem(apiModelKey, id);
              setApiId(id);
            }}
          />
        )}
        {(error || (provider === "chatgpt" && plan.error)) && (
          <p role="alert">{error || plan.error}</p>
        )}
        {provider === "openai" ? (
          status?.apiKey ? (
            <>
              <span>
                <i className="connected" /> API key saved on this tablet
              </span>
              <Button variant="outline" disabled={disabled} onClick={enterKey}>
                Replace API key
              </Button>
              <Button variant="outline" disabled={disabled} onClick={removeKey}>
                Remove API key
              </Button>
            </>
          ) : (
            <Button disabled={disabled || !status} onClick={enterKey}>
              Add API key
            </Button>
          )
        ) : plan.account ? (
          <>
            <PlanAccount status={plan} model={model} busy={disabled} onModel={setModel} />
            <Button variant="outline" disabled={disabled} onClick={disconnect}>
              Disconnect
            </Button>
          </>
        ) : plan.pending ? (
          <>
            <span>Finish signing in in the browser, then return to Forma.</span>
            <Button variant="outline" disabled={disabled} onClick={disconnect}>
              Cancel
            </Button>
          </>
        ) : plan.retry ? (
          <Button onClick={refresh}>Retry connection</Button>
        ) : (
          <Button disabled={disabled || !status} onClick={connect}>
            Continue with ChatGPT
          </Button>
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
    setup: provider === "openai" ? enterKey : connect,
    waiting: working || Boolean(provider === "chatgpt" && plan.pending),
    problem: error || (provider === "chatgpt" ? plan.error : undefined),
  };
}
