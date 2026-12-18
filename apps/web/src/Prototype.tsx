import {
  useState,
  useRef,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  Check,
  Droplets,
  LayoutGrid,
  ListChecks,
  LoaderCircle,
  Pencil,
  Settings2,
  Trophy,
} from "lucide-react";
import type { App } from "@forma/runtime";
import { Button } from "./ui/button";
import { Inspector, type Result } from "./Inspector";
import { loadLibrary, saveLibrary, type Library } from "./library";
import { parseCommand, type Command } from "./commands";
import { respond, respondToVoice } from "./requests";
import { generateTool, runAgent, type Outcome, type Turn } from "./agent";
import { connections, sources } from "./connectors";
import { sourcePlan } from "./sourcePlan";
import { useVoice } from "./useVoice";
import type { Context } from "./context";
import { applyCommand, showDue } from "./environment";
import { pinnedWidgets, visibleEntries } from "./home-model";
import { Home } from "./Home";
import { AppDrawer } from "./AppDrawer";
import { AppWindow } from "./AppWindow";
import { Assistant, Bubble } from "./Assistant";
import { Notifications } from "./Notifications";
import { Settings, useDeveloperMode } from "./Settings";
import { StatusBar, useNow } from "./StatusBar";
import { useSchedules } from "./useSchedules";
import { useProvider } from "./Provider";
import { homeEvent } from "./device";
import * as layout from "./windows";
import "./desktop.css";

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
  const now = useNow();
  const [developer, setDeveloper] = useDeveloperMode();
  const [library, setLibrary] = useState(loadLibrary);
  const [frames, setFrames] = useState(layout.loadFrames);
  const [area, setArea] = useState<layout.Area>(() => ({
    w: window.innerWidth,
    h: window.innerHeight - 150,
  }));
  const [drawer, setDrawer] = useState(false);
  const [arranging, setArranging] = useState(false);
  const [notice, setNotice] = useState("");
  const [connectionVersion, setConnectionVersion] = useState(0);
  useEffect(() => {
    const url = new URL(location.href);
    for (const connection of connections) {
      const result = url.searchParams.get(connection.id);
      if (!result) continue;
      setNotice(
        connection.name +
          (result === "connected" ? " connected." : " could not connect. Try again in Settings."),
      );
      url.searchParams.delete(connection.id);
      historyReplace(url);
    }
    function historyReplace(url: URL) {
      window.history.replaceState(window.history.state, "", url);
    }
    function reset() {
      sources.clear();
      setNotice("");
      setConnectionVersion((v) => v + 1);
    }
    function storage(event: StorageEvent) {
      if (event.key === "forma.sourceChange") reset();
    }
    window.addEventListener("storage", storage);
    window.addEventListener("forma.sourceChange", reset);
    return () => {
      window.removeEventListener("storage", storage);
      window.removeEventListener("forma.sourceChange", reset);
    };
  }, []);
  const [prompt, setPrompt] = useState("");
  const [result, setResult] = useState<Result & { id: string }>();
  const [busy, setBusy] = useState(false);
  // A request waiting for AI sign-in. It runs by itself once the provider is ready.
  const [pending, setPending] = useState<{ text: string; spoken: boolean }>();
  const [error, setError] = useState("");
  // What "everyone else" leaves out. Kept in memory only, so a reload forgets it.
  const [context, setContext] = useState<Context | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const problem = library.problem;
  const live = visibleEntries(library);
  const empty = !live.length;
  const revision = live.find((e) => e.id === library.active);
  // Rendered in library order with stacking from `frames`. Reordering DOM nodes on every raise
  // would replay the opening animation.
  const windows = live.flatMap((entry) => {
    const layer = frames.findIndex((f) => f.id === entry.id);
    return layer < 0 ? [] : [{ frame: frames[layer], entry, layer }];
  });

  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) return;
    const observer = new ResizeObserver(([e]) =>
      setArea({ w: e.contentRect.width, h: e.contentRect.height }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const ids = new Set(live.map((e) => e.id));
    setFrames((current) => layout.sync(current, ids, library.active, area));
    // Only the library decides which windows exist. Resizing must not reopen anything.
  }, [library]);
  useEffect(() => layout.saveFrames(frames), [frames]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 8000);
    return () => clearTimeout(timer);
  }, [notice]);

  function commit(next: Library) {
    setLibrary(saveLibrary(library, next));
    setError("");
    setNotice("");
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
    if (command.type === "home") setFrames([]);
    if (command.type === "home" || command.type === "open") {
      setDrawer(false);
      setArranging(false);
    }
    if (command.type === "schedule") setNotice("Weekly schedule saved. Find it under the bell.");
    if (command.type === "undo") setResult(undefined);
    return true;
  }
  function focus(id: string | null) {
    if (library.active === id) return;
    setContext(null);
    change(() => ({ ...library, active: id }));
  }
  function closeWindow(id: string) {
    const rest = layout.close(frames, id);
    setFrames(rest);
    if (library.active === id) focus(rest.at(-1)?.id ?? null);
  }

  const paused = busy || Boolean(error) || Boolean(problem);
  const running = new Map(
    [...windows.map((w) => w.entry), ...pinnedWidgets(library).map((w) => w.entry)].map((e) => [
      e.id,
      e,
    ]),
  );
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

  const history = useRef<Turn[]>([]);
  const [confirmation, setConfirmation] = useState<NonNullable<Outcome["edit"]>>();
  useEffect(() => {
    history.current = [];
    setConfirmation(undefined);
  }, [source.provider, source.ready]);
  useEffect(() => {
    setPending(undefined);
    setConfirmation(undefined);
  }, [library.active]);

  const voice = useVoice(library.active, (text) => void submit(text, true));
  function listen() {
    setPending(undefined);
    setConfirmation(undefined);
    setNotice("");
    setError("");
    void voice.start();
  }

  async function submit(text = prompt, spoken = false, edit?: Outcome["edit"]) {
    const request = text.trim();
    if (!request || busy) return;
    if (!spoken) voice.cancel();
    setPending(undefined);
    setConfirmation(undefined);
    setNotice("");
    setError("");

    if (!navigator.onLine) {
      const command = !spoken && parseCommand(request, library);
      if (command) {
        if (dispatch(command)) {
          setPrompt("");
          if (command.type !== "schedule") setNotice("Done");
        }
        return;
      }
      const reply = spoken
        ? respondToVoice(request, { library, context })
        : respond(request, { library, context });
      if (reply) {
        setLibrary(reply.library);
        setContext(reply.context);
        setError(reply.error ?? "");
        if (!reply.error) setNotice((spoken && reply.speech) || reply.message || "");
        if (spoken && reply.speech) void voice.speak(reply.speech);
        if (!spoken && !reply.error) setPrompt("");
        return;
      }
      setContext(null);
      setError("Connect to the internet to ask Forma.");
      return;
    }

    setContext(null);
    if (!source.ready) {
      setPending({ text: request, spoken });
      if (spoken) void voice.speak("Connect your AI provider on screen to continue.");
      return;
    }
    setBusy(true);
    try {
      let outcome: Outcome;
      if (edit) {
        const entry = library.entries.find((e) => e.id === edit.id && !e.deleted);
        if (!entry) throw Error("That app is no longer available.");
        outcome = edit.plan
          ? await sourcePlan(edit.plan, library)
          : await generateTool(source, library, edit.instruction, entry);
      } else {
        outcome = await runAgent(source, library, request, history.current, spoken);
      }
      if (outcome.library) commit(outcome.library);
      if (outcome.home) setFrames([]);
      if (outcome.generated) setResult({ ...outcome.generated, id: outcome.id! });
      if (outcome.edit) setConfirmation(outcome.edit);
      else {
        history.current = [
          ...history.current.slice(-5),
          {
            request,
            reply: outcome.bindings ? "Displayed source readings." : outcome.message,
            bindings: outcome.bindings,
            id: outcome.id,
            time: Date.now(),
          },
        ];
        setNotice(outcome.message);
      }
      if (spoken) void voice.speak(outcome.private ? "The result is on screen." : outcome.message);
      else setPrompt("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "I couldn't complete that request.");
    } finally {
      setBusy(false);
    }
  }
  function newApp() {
    setDrawer(false);
    focus(null);
    setPrompt("");
    requestAnimationFrame(() => input.current?.focus());
  }
  const goHome = useEffectEvent(() => {
    if (busy || problem) return;
    voice.cancel();
    if (drawer) return setDrawer(false);
    setArranging(false);
    setNotice("");
    setError("");
    dispatch({ type: "home" });
  });
  useEffect(() => {
    window.addEventListener(homeEvent, goHome);
    return () => window.removeEventListener(homeEvent, goHome);
  }, []);

  const resume = useEffectEvent(() => {
    if (pending && source.ready && !busy) void submit(pending.text, pending.spoken);
  });
  useEffect(() => resume(), [pending, source.ready]);

  const placeholder = revision
    ? `Ask Forma anything · ${revision.name} open`
    : empty
      ? "What would you like me to do?"
      : "Ask Forma or describe a new app…";
  const widgetCount = pinnedWidgets(library).length;

  return (
    <div className="os" data-drawer={drawer}>
      {[...running.values()]
        .filter((e) => e.app.definition.schedules?.length)
        .map((e) => (
          <AppTimer key={e.id} app={e.app} paused={paused} update={(next) => update(e.id, next)} />
        ))}
      <div className="os-top">
        <Notifications library={library} now={now} dispatch={dispatch} />
        {!problem && (
          <Assistant
            voice={voice}
            onListen={listen}
            input={input}
            prompt={prompt}
            placeholder={placeholder}
            busy={busy}
            canSend={Boolean(prompt.trim())}
            sendLabel={empty ? "Build app" : "Send request"}
            onPrompt={(value) => {
              setPending(undefined);
              setPrompt(value);
            }}
            onSubmit={() => void submit()}
          >
            {busy && (
              <Bubble>
                <p role="status" className="thinking">
                  Thinking…
                </p>
              </Bubble>
            )}
            {pending && !busy && (
              <Bubble onDismiss={() => setPending(undefined)}>
                <Setup source={source} />
              </Bubble>
            )}
            {confirmation && (
              <Bubble onDismiss={() => setConfirmation(undefined)}>
                <p>
                  Update {live.find((e) => e.id === confirmation.id)?.name}?{" "}
                  {confirmation.instruction}
                </p>
                <Button
                  size="sm"
                  onClick={() => void submit(confirmation.instruction, true, confirmation)}
                >
                  Update app
                </Button>
              </Bubble>
            )}
            {notice && (
              <Bubble onDismiss={() => setNotice("")}>
                <p className="notice" role="status">
                  {notice}
                </p>
              </Bubble>
            )}
            {error && (
              <Bubble tone="error" onDismiss={() => setError("")}>
                <p role="alert">{error}</p>
                {[...running.values()].some((e) => e.app.definition.schedules?.length) && (
                  <Button variant="outline" size="sm" onClick={() => setError("")}>
                    Resume paused timers
                  </Button>
                )}
              </Bubble>
            )}
            {empty && !busy && !pending && !notice && !error && !voice.status && !voice.error && (
              <div className="ideas">
                {suggestions.map(({ icon: Icon, title, text }) => (
                  <button
                    type="button"
                    className="idea glass"
                    key={title}
                    onClick={() => {
                      setPrompt(text);
                      input.current?.focus();
                    }}
                  >
                    <Icon aria-hidden="true" />
                    {title}
                  </button>
                ))}
              </div>
            )}
          </Assistant>
        )}
      </div>

      <main
        className="os-stage"
        ref={stage}
        onPointerDown={(e) => {
          const target = e.target as Element;
          if (!target.closest(".os-window, .home-widget, button, input, a")) focus(null);
        }}
      >
        {problem ? (
          <section role="alert" className="os-problem glass">
            <p>{problem}</p>
            <Button onClick={() => setLibrary(loadLibrary())}>Retry</Button>
          </section>
        ) : (
          <>
            <fieldset disabled={busy} className="os-desktop">
              <Home
                key={connectionVersion}
                library={library}
                now={now}
                arranging={arranging}
                dispatch={dispatch}
                update={update}
              />
            </fieldset>
            {windows.map(({ frame, entry, layer }) => (
              <AppWindow
                key={entry.id + ":" + connectionVersion}
                entry={entry}
                frame={frame}
                layer={layer + 10}
                area={area}
                focused={entry.id === library.active}
                busy={busy}
                pinned={library.widgets.some((w) => w.id === entry.id)}
                inspector={
                  developer && (
                    <Inspector
                      revision={entry}
                      result={result?.id === entry.id ? result : undefined}
                    />
                  )
                }
                update={(next) => update(entry.id, next)}
                onFocus={() => focus(entry.id)}
                onMove={(x, y) => setFrames(layout.move(frames, entry.id, x, y, area))}
                onMax={() => setFrames(layout.toggleMax(frames, entry.id))}
                onClose={() => closeWindow(entry.id)}
                onPin={() =>
                  dispatch({
                    type: library.widgets.some((w) => w.id === entry.id) ? "unpin" : "pin",
                    id: entry.id,
                  })
                }
                onUndo={() => dispatch({ type: "undo", id: entry.id })}
              />
            ))}
          </>
        )}
      </main>

      <div
        className="os-bottom"
        onPointerDown={problem ? undefined : swipeUp(() => setDrawer(true))}
      >
        <div className="os-dock-left">
          {widgetCount > 0 && !problem && (
            <Button
              variant="ghost"
              className="glass dock-button"
              aria-pressed={arranging}
              onClick={() => setArranging(!arranging)}
            >
              {arranging ? <Check /> : <Pencil />}
              {arranging ? "Done" : "Edit Home"}
            </Button>
          )}
        </div>
        {!problem && (
          <button
            type="button"
            className="os-apps glass"
            aria-expanded={drawer}
            onClick={() => setDrawer(true)}
          >
            <LayoutGrid aria-hidden="true" />
            Apps
          </button>
        )}
        <StatusBar
          now={now}
          settings={
            <Settings
              trigger={
                <button type="button" className="status-gear" aria-label="Settings">
                  <Settings2 />
                </button>
              }
              provider={source.settings(busy)}
              developer={developer}
              onDeveloper={setDeveloper}
            />
          }
        />
      </div>

      {drawer && (
        <AppDrawer
          library={library}
          developer={developer}
          dispatch={dispatch}
          change={manage}
          onClose={() => setDrawer(false)}
          onNewApp={newApp}
        />
      )}
    </div>
  );
}

/** Opens the drawer when a press on the dock moves upwards, like the Android app drawer. */
function swipeUp(open: () => void) {
  return (e: ReactPointerEvent) => {
    const start = e.clientY;
    function move(m: PointerEvent) {
      if (start - m.clientY < 40) return;
      open();
      end();
    }
    function end() {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };
}

/** Asks for the one step needed before AI can answer, instead of sending people to Settings. */
function Setup({ source }: { source: ReturnType<typeof useProvider> }) {
  const chatgpt = source.provider === "chatgpt";
  return (
    <>
      <p>
        {source.waiting && chatgpt
          ? "Finish signing in to ChatGPT. Your request will run when you're back."
          : chatgpt
            ? "Sign in with ChatGPT to ask Forma. Your request will run as soon as you're connected."
            : "Add an OpenAI API key to ask Forma. Your request will run once it's saved."}
      </p>
      {source.problem && <p role="alert">{source.problem}</p>}
      <Button disabled={source.waiting} onClick={() => void source.setup()}>
        {source.waiting ? (
          <LoaderCircle className="animate-spin" />
        ) : chatgpt ? (
          "Continue with ChatGPT"
        ) : (
          "Add API key"
        )}
      </Button>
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
