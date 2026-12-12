import { useState, useRef } from "react";
import {
  ArrowUp,
  CodeXml,
  Plus,
  LoaderCircle,
  Layers,
  X,
  Cpu,
  Droplets,
  ListChecks,
  Trophy,
} from "lucide-react";
import { openApp, type App } from "@forma/runtime";
import { Preview } from "./Preview";
import { useProvider } from "./Provider";

const storage = "forma.prototype.v1";
function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(storage) ?? "null");
    return saved ? openApp(saved.definition, saved.state, saved.checked) : null;
  } catch {
    return null;
  }
}
const suggestions = [
  {
    icon: Droplets,
    title: "Water tracker",
    text: "Track my glasses of water with a daily goal of 8, a progress bar and add and reset buttons.",
  },
  {
    icon: Trophy,
    title: "Game night",
    text: "Keep score for two teams, Coral and Blue. Give each a +1 and a -1 button.",
  },
  {
    icon: ListChecks,
    title: "Packing list",
    text: "Make a packing list with a text field to add items and a remove button beside each item.",
  },
];
type Result = {
  definition?: unknown;
  raw: string;
  model: string;
  input: number;
  output: number;
  ms: number;
  error?: string;
};

export function Prototype() {
  const source = useProvider();
  const [app, setApp] = useState(restore);
  const [prompt, setPrompt] = useState("");
  const [result, setResult] = useState<Result>();
  const [busy, setBusy] = useState(false);
  const [inspect, setInspect] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  function update(next: () => App) {
    const value = next();
    localStorage.setItem(storage, JSON.stringify(value));
    setApp(value);
    setError("");
  }
  function interact(next: () => App) {
    try {
      update(next);
    } catch (e) {
      setError(String(e));
    }
  }
  async function submit() {
    if (!prompt.trim() || busy || !source.ready) return;
    setBusy(true);
    setResult(undefined);
    setError("");
    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: prompt.trim(),
          definition: app?.definition,
          ...source.request,
        }),
      });
      if (!response.headers.get("content-type")?.includes("application/json"))
        throw Error("Start Forma with pnpm dev for local generation.");
      const data: Result = await response.json();
      if (!response.ok) throw Error(data.error ?? "Generation failed. Try again.");
      setResult(data);
      update(() => openApp(data.definition ?? JSON.parse(data.raw), app?.state, app?.checked));
      setPrompt("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Generation failed. Try again.");
    } finally {
      setBusy(false);
    }
  }
  function reset() {
    if (app && !confirm("Delete this app and its saved data to start over?")) return;
    localStorage.removeItem(storage);
    setApp(null);
    setResult(undefined);
    setPrompt("");
    setError("");
  }
  return (
    <>
      <header>
        <h1>
          <Layers size={29} strokeWidth={2.5} />
          Forma
        </h1>
        <nav>
          {app && (
            <button disabled={busy} onClick={reset}>
              <Plus />
              New app
            </button>
          )}
          <button aria-expanded={inspect} onClick={() => setInspect(!inspect)}>
            <CodeXml />
            Inspector
          </button>
        </nav>
      </header>
      <main className={inspect ? "inspecting" : ""}>
        <div className="workspace">
          {app ? (
            <fieldset disabled={busy}>
              <Preview app={app} update={interact} />
            </fieldset>
          ) : (
            <div className="intro">
              <svg aria-hidden="true" viewBox="0 0 240 105" width="210">
                {Array.from({ length: 33 }, (_, i) => (
                  <ellipse
                    key={i}
                    cx={54 + i * 4.1}
                    cy={52 + 9 * Math.sin(i * 0.19)}
                    rx="22"
                    ry="40"
                    transform={`rotate(${i * 4.5 - 70} ${54 + i * 4.1} ${52 + 9 * Math.sin(i * 0.19)})`}
                    stroke={`hsl(${231 + i * 0.48} 85% ${49 + i * 0.78}%)`}
                    strokeWidth="1.65"
                    fill="none"
                  />
                ))}
              </svg>
              <h2>What would you like to build?</h2>
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <textarea
              ref={input}
              maxLength={2000}
              aria-label="Prompt"
              placeholder={app ? "Describe a change…" : "Describe your app…"}
              value={prompt}
              disabled={busy}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void submit();
                }
              }}
            />
            <div className="toolbar">
              <span className="source">
                <Cpu />
                {source.controls(busy)}
                <span role="status">
                  {busy ? "Generating…" : result ? (result.ms / 1000).toFixed(1) + "s" : null}
                </span>
              </span>
              <button
                disabled={!prompt.trim() || busy || !source.ready}
                aria-label={app ? "Apply changes" : "Build app"}
              >
                {busy ? <LoaderCircle className="animate-spin" /> : <ArrowUp />}
              </button>
            </div>
            {source.details(busy)}
          </form>
          {error && <p role="alert">{error}</p>}
          {!app && (
            <div className="ideas">
              {suggestions.map(({ icon: Icon, title, text }) => (
                <button
                  key={title}
                  disabled={busy}
                  onClick={() => {
                    setPrompt(text);
                    input.current?.focus();
                  }}
                >
                  <Icon />
                  {title}
                </button>
              ))}
            </div>
          )}
        </div>
        {inspect && (
          <aside>
            <div className="toolbar">
              <strong>Inspector</strong>
              <button aria-label="Close inspector" onClick={() => setInspect(false)}>
                <X />
              </button>
            </div>
            {result && (
              <p>
                {result.model} · {result.input} tokens in · {result.output} out · {result.ms} ms
              </p>
            )}
            {error && <p role="alert">{error}</p>}
            {app && (
              <>
                <h3>Live state</h3>
                <pre>{JSON.stringify(app.state, null, 2)}</pre>
                {Object.keys(app.checked).length > 0 && (
                  <>
                    <h3>Checked row indices</h3>
                    <pre>{JSON.stringify(app.checked, null, 2)}</pre>
                  </>
                )}
                <h3>Definition</h3>
                <pre>{JSON.stringify(app.definition, null, 2)}</pre>
              </>
            )}
            {result && (
              <>
                <h3>Model output</h3>
                <pre>{result.raw}</pre>
              </>
            )}
            {!app && !result && (
              <p>Build an app to inspect its definition, live state and generation time.</p>
            )}
          </aside>
        )}
      </main>
    </>
  );
}
