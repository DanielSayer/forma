import { Button } from "./ui/button";
import { Inspector, type Result } from "./Inspector";
import { useState, useRef, useEffect, useEffectEvent } from "react";
import {
  Undo2,
  ArrowUp,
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
import { loadLibrary, saveLibrary, createApp, editApp, type Library } from "./library";
import { parseCommand, type Command } from "./commands";
import { requestsNewApp, respond } from "./requests";
import type { Context } from "./context";
import { applyCommand, showDue } from "./environment";
import { pinnedWidgets } from "./home-model";
import { Home } from "./Home";
import { LibraryView } from "./LibraryView";
import { parseGeneratedDefinition, type App } from "@forma/runtime";
import { useSchedules } from "./useSchedules";
import { Preview } from "./Preview";
import { useProvider } from "./Provider";
import { apiUrl, homeEvent, unreachable } from "./device";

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
export function Prototype() {
  const source = useProvider();
  const [library, setLibrary] = useState(loadLibrary);
  const [catalogue, setCatalogue] = useState(false);
  const [notice, setNotice] = useState("");
  const revision = library.entries.find((e) => e.id === library.active && !e.deleted);
  const app = revision?.app;
  const problem = library.problem;
  const empty = !library.entries.some((e) => !e.deleted);
  const [prompt, setPrompt] = useState("");
  const [result, setResult] = useState<Result>();
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState(false);
  const [error, setError] = useState("");
  // What "everyone else" leaves out. Kept in memory only, so a reload forgets it.
  const [context, setContext] = useState<Context | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  function commit(next: Library) {
    setLibrary(saveLibrary(library, next));
    setError("");
    setNotice("");
    if (next.active !== library.active) {
      setFocus(false);
      setCatalogue(false);
      setResult(undefined);
    }
  }
  function change(make: () => Library) {
    try {
      commit(make());
      return true;
    } catch (e) {
      setError(String(e));
      return false;
    }
  }
  function update(id: string, next: () => App) {
    change(() => ({
      ...library,
      entries: library.entries.map((e) => (e.id === id ? { ...e, app: next() } : e)),
    }));
  }
  function manage(make: () => Library) {
    setContext(null);
    return change(make);
  }
  function dispatch(command: Command) {
    setContext(null);
    if (!change(() => applyCommand(library, command))) return false;
    if (command.type === "home" || command.type === "open") {
      setCatalogue(false);
      setFocus(false);
    }
    if (command.type === "schedule") setNotice("Weekly schedule saved. Manage it on Home.");
    if (command.type === "undo") setResult(undefined);
    return true;
  }
  const paused = busy || Boolean(error) || Boolean(problem);
  const visible = revision
    ? [revision]
    : catalogue
      ? []
      : pinnedWidgets(library).map(({ entry }) => entry);
  const checkTime = useEffectEvent(() => {
    if (paused || document.hidden) return;
    const next = showDue(library, new Date());
    if (next !== library) change(() => next);
  });
  useEffect(() => {
    if (!library.reminders.length) return;
    const timer = setInterval(checkTime, 1000);
    return () => clearInterval(timer);
  }, [library.reminders.length]);
  const command = prompt.trim() ? parseCommand(prompt.trim(), library) : null;
  async function submit() {
    if (!prompt.trim() || busy) return;
    if (command) {
      if (dispatch(command)) {
        setPrompt("");
        if (command.type !== "schedule") setNotice("Done");
      }
      return;
    }
    setNotice("");
    const reply = respond(prompt.trim(), { library, context });
    if (reply) {
      setLibrary(reply.library);
      setContext(reply.context);
      setError(reply.error ?? "");
      if (reply.error) return;
      setNotice(reply.message ?? "");
      setPrompt("");
      return;
    }
    setContext(null);
    if (!source.ready) {
      setError("Connect a provider to create or edit an app.");
      return;
    }
    const target = requestsNewApp(prompt) ? undefined : revision;
    setBusy(true);
    setResult(undefined);
    setError("");
    try {
      const response = await fetch(apiUrl("generate"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: prompt.trim(),
          definition: target?.app.definition,
          ...source.request,
        }),
      }).catch(() => {
        throw Error(unreachable);
      });
      if (!response.headers.get("content-type")?.includes("application/json"))
        throw Error("Start Forma with pnpm dev for local generation.");
      const data: Result = await response.json();
      if (!response.ok) {
        if (source.provider === "chatgpt") source.retry();
        throw Error(data.error ?? "Generation failed. Try again.");
      }
      const definition = parseGeneratedDefinition(data.definition ?? JSON.parse(data.raw));
      commit(target ? editApp(library, target.id, definition) : createApp(library, definition));
      setResult(data);
      setPrompt("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Generation failed. Try again.");
    } finally {
      setBusy(false);
    }
  }
  function navigate(showLibrary: boolean) {
    setContext(null);
    if (library.active && !dispatch({ type: "home" })) return;
    setCatalogue(showLibrary);
    setFocus(false);
    setNotice("");
    setError("");
  }
  const goHome = useEffectEvent(() => {
    if (!busy && !problem) navigate(false);
  });
  useEffect(() => {
    window.addEventListener(homeEvent, goHome);
    return () => window.removeEventListener(homeEvent, goHome);
  }, []);
  return (
    <>
      {visible
        .filter((e) => e.app.definition.schedules?.length)
        .map((e) => (
          <AppTimer key={e.id} app={e.app} paused={paused} update={(next) => update(e.id, next)} />
        ))}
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
          {!problem && (
            <>
              <Button
                disabled={busy}
                variant={!app && !catalogue ? "secondary" : "ghost"}
                onClick={() => navigate(false)}
              >
                Home
              </Button>
              <Button
                disabled={busy}
                variant={catalogue ? "secondary" : "ghost"}
                onClick={() => navigate(true)}
              >
                Library
              </Button>
            </>
          )}
          {source.controls(busy)}
          <span className="divider" />
          <Inspector revision={revision} result={result} error={error} />
          {!problem && (app || catalogue || !empty) && (
            <Button
              className="new-app"
              disabled={busy}
              onClick={() => {
                navigate(false);
                setPrompt("");
                requestAnimationFrame(() => input.current?.focus());
              }}
              aria-label="New app"
            >
              <Plus />
              <span>New app</span>
            </Button>
          )}
        </nav>
      </header>
      <main
        className={focus ? "focused" : app ? "editing" : catalogue || !empty ? "desktop" : "start"}
      >
        <div className="workspace">
          {problem ? (
            <section role="alert">
              <p>{problem}</p>
              <Button onClick={() => setLibrary(loadLibrary())}>Retry</Button>
            </section>
          ) : app ? (
            <fieldset disabled={busy}>
              <Preview
                app={app}
                title={revision?.name}
                update={(next) => update(revision!.id, next)}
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
          ) : catalogue || !empty ? (
            <fieldset disabled={busy}>
              {catalogue ? (
                <LibraryView library={library} dispatch={dispatch} change={manage} />
              ) : (
                <Home library={library} dispatch={dispatch} update={update} />
              )}
            </fieldset>
          ) : (
            <div className="intro">
              <h2>What would you like me to do?</h2>
            </div>
          )}
          {!focus && revision && (
            <div className="flex gap-2 my-3">
              {library.widgets.some((w) => w.id === revision.id) ? (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => dispatch({ type: "unpin", id: revision.id })}
                >
                  Unpin
                </Button>
              ) : (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => dispatch({ type: "pin", id: revision.id })}
                >
                  Pin to Home
                </Button>
              )}
              {revision.previous && (
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => dispatch({ type: "undo", id: revision.id })}
                >
                  <Undo2 />
                  Undo edit
                </Button>
              )}
            </div>
          )}
          {notice && (
            <p className="notice" role="status">
              {notice}
            </p>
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
                placeholder={
                  app
                    ? "Ask a question, use this app or change it…"
                    : empty
                      ? "Describe your app…"
                      : "Create an app or ask Forma…"
                }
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
                disabled={!prompt.trim() || busy || (empty && !command && !source.ready)}
                aria-label={empty ? "Build app" : "Send request"}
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
          {visible.some((e) => e.app.definition.schedules?.length) && error ? (
            <Button variant="outline" onClick={() => setError("")}>
              Resume paused timers
            </Button>
          ) : null}
          {!app && !problem && empty && !catalogue && (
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

function AppTimer({
  app,
  paused,
  update,
}: {
  app: App;
  paused: boolean;
  update: (next: () => App) => void;
}) {
  useSchedules(app, paused, update);
  return null;
}
