import { Button } from "./ui/button";
import { Panel } from "./Panel";
import { useState, useRef } from "react";
import {
  Undo2,
  ArrowUp,
  CodeXml,
  Plus,
  LoaderCircle,
  Droplets,
  ListChecks,
  Trophy,
  Sparkles,
  ArrowUpRight,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { edit, restore, save, undo, type Revision } from "./revisions";
import { type App } from "@forma/runtime";
import { useSchedules } from "./useSchedules";
import { Preview } from "./Preview";
import { useProvider } from "./Provider";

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
  const [revision, setRevision] = useState(restore);
  const { app, previous, problem } = revision;
  const [prompt, setPrompt] = useState("");
  const [result, setResult] = useState<Result>();
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  function commit(value: Revision) {
    setRevision(save(revision, value));
    setError("");
  }
  function interact(next: () => App) {
    try {
      commit({ ...revision, app: next() });
    } catch (e) {
      setError(String(e));
    }
  }
  useSchedules(app, busy || Boolean(error), interact);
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
      if (!response.ok) {
        if (source.provider === "chatgpt") source.retry();
        throw Error(data.error ?? "Generation failed. Try again.");
      }
      setResult(data);
      commit(edit(revision, data.definition ?? JSON.parse(data.raw)));
      setPrompt("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Generation failed. Try again.");
    } finally {
      setBusy(false);
    }
  }
  function reset() {
    if ((app || problem) && !confirm("Delete this app and its saved data to start over?")) return;
    try {
      commit({ app: null, version: 0 });
    } catch (e) {
      setError(String(e));
      return;
    }
    setFocus(false);
    setResult(undefined);
    setPrompt("");
    setError("");
  }
  return (
    <>
      <header>
        <h1>
          <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
            <path fill="#5346e8" d="M2 11Q2 2 11 2H31Q31 11 22 11Z" />
            <path fill="#7765fc" d="M2 21Q2 13 10 13H23Q23 21 15 21Z" />
            <path fill="#988cff" d="M2 31V23H12Q12 31 2 31Z" />
          </svg>
          Forma
        </h1>
        <nav>
          {source.controls(busy)}
          <span className="divider" />
          <Panel
            title="Inspector"
            trigger={
              <Button variant="ghost" aria-label="Inspector">
                <CodeXml />
                <span className="nav-label">Inspector</span>
              </Button>
            }
          >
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
                <h3>Definition ? revision {revision.version}</h3>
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
          </Panel>
          {app && (
            <Button className="new-app" disabled={busy} onClick={reset} aria-label="New app">
              <Plus />
              <span>New app</span>
            </Button>
          )}
        </nav>
      </header>
      <main className={focus ? "focused" : app ? "editing" : "start"}>
        <div className="workspace">
          {problem ? (
            <section role="alert">
              <p>{problem}</p>
              <Button onClick={() => setRevision(restore())}>Retry</Button>
              <Button variant="outline" onClick={reset}>
                Start over
              </Button>
            </section>
          ) : app ? (
            <fieldset disabled={busy}>
              <Preview
                app={app}
                update={interact}
                expand={
                  <Button
                    variant="outline"
                    className="expand"
                    size="icon"
                    aria-label={focus ? "Exit focus mode" : "Focus on app"}
                    onClick={() => setFocus(!focus)}
                  >
                    {focus ? <Minimize2 /> : <Maximize2 />}
                  </Button>
                }
              />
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
          {!focus && previous && (
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                try {
                  commit(undo(revision));
                  setResult(undefined);
                } catch (e) {
                  setError(String(e));
                }
              }}
            >
              <Undo2 />
              Undo edit
            </Button>
          )}
          {!focus && !problem && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              <Sparkles className="spark" aria-hidden="true" />
              <textarea
                rows={app ? 1 : 2}
                ref={input}
                maxLength={2000}
                aria-label="Prompt"
                placeholder={app ? "Ask Forma to make a change…" : "Describe your app…"}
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
              <span role="status" className="timing">
                {busy ? "Generating…" : result ? (result.ms / 1000).toFixed(1) + "s" : null}
              </span>
              <Button
                className="send"
                size="icon-lg"
                type="submit"
                disabled={!prompt.trim() || busy || !source.ready}
                aria-label={app ? "Apply changes" : "Build app"}
              >
                {busy ? <LoaderCircle className="animate-spin" /> : <ArrowUp />}
              </Button>
            </form>
          )}
          {!focus && !source.ready && (
            <p className="notice">Open AI settings to connect your ChatGPT plan.</p>
          )}
          {!focus && source.provider === "openai" && (
            <p className="notice">OpenAI API usage is billed separately.</p>
          )}
          {error && <p role="alert">{error}</p>}
          {app?.definition.schedules?.length && error ? (
            <Button variant="outline" onClick={() => setError("")}>
              Resume paused timers
            </Button>
          ) : null}
          {!app && !problem && (
            <div className="ideas">
              {suggestions.map(({ icon: Icon, title, text }) => (
                <Button
                  variant="outline"
                  className="idea"
                  key={title}
                  disabled={busy}
                  onClick={() => {
                    setPrompt(text);
                    input.current?.focus();
                  }}
                >
                  <Icon />
                  {title}
                  <ArrowUpRight />
                </Button>
              ))}
            </div>
          )}
        </div>
      </main>
    </>
  );
}
