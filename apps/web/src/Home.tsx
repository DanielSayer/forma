import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, Bell, Check, Pin, PinOff, X } from "lucide-react";
import type { App } from "@forma/runtime";
import { Button } from "./ui/button";
import { Preview } from "./Preview";
import type { Library, Widget } from "./library";
import type { Command } from "./commands";
import { initials, pinnedWidgets, upcomingReminders, visibleEntries } from "./home-model";
import "./home.css";

type Size = Widget["size"];
const sizes: Size[] = ["small", "medium", "large"];

export function Home({
  library,
  dispatch,
  update,
}: {
  library: Library;
  dispatch: (command: Command) => void;
  update: (id: string, next: () => App) => void;
}) {
  const now = useNow();
  const [arranging, setArranging] = useState(false);
  const widgets = pinnedWidgets(library);
  const entries = visibleEntries(library);
  const pinned = new Set(widgets.map(({ entry }) => entry.id));
  const reminders = upcomingReminders(library, now);

  return (
    <div className="home">
      <section className="home-clock" aria-label="Clock">
        <time dateTime={now.toISOString()}>
          <span className="home-time">
            {now.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
          </span>
          <span className="home-date">
            {now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
          </span>
        </time>
        {entries.length > 0 && (
          <Button
            variant={arranging ? "default" : "outline"}
            className="home-arrange"
            aria-pressed={arranging}
            onClick={() => setArranging(!arranging)}
          >
            {arranging ? <Check /> : <Pin />}
            {arranging ? "Done" : "Edit Home"}
          </Button>
        )}
      </section>

      <section className="home-section home-widgets" aria-labelledby="home-widgets">
        <h2 id="home-widgets">Widgets</h2>
        {widgets.length ? (
          <ol className="home-grid">
            {widgets.map(({ widget, entry }, index) => (
              <li
                key={entry.id}
                className="home-widget"
                data-size={widget.size}
                aria-label={entry.name + " widget"}
              >
                <Preview
                  compact
                  app={entry.app}
                  title={entry.name}
                  update={(next) => update(entry.id, next)}
                  expand={
                    <Button
                      variant="ghost"
                      size="icon-lg"
                      aria-label={"Expand " + entry.name}
                      onClick={() => dispatch({ type: "open", id: entry.id })}
                    >
                      <ArrowUpRight />
                    </Button>
                  }
                />
                {arranging && (
                  <WidgetControls
                    id={entry.id}
                    name={entry.name}
                    size={widget.size}
                    first={index === 0}
                    last={index === widgets.length - 1}
                    dispatch={dispatch}
                  />
                )}
              </li>
            ))}
          </ol>
        ) : (
          <p className="home-empty">
            {entries.length
              ? "Choose Edit Home to pin an app here."
              : "Apps you build appear here."}
          </p>
        )}
      </section>

      {entries.length > 0 && (
        <section className="home-section home-apps" aria-labelledby="home-apps">
          <h2 id="home-apps">Apps</h2>
          <ul className="home-launcher">
            {entries.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  className="home-launch"
                  aria-label={"Open " + entry.name}
                  onClick={() => dispatch({ type: "open", id: entry.id })}
                >
                  <span className="home-icon" aria-hidden="true">
                    {initials(entry.name)}
                  </span>
                  <span className="home-label">{entry.name}</span>
                </button>
                {arranging && (
                  <Button
                    variant="outline"
                    className="home-pin"
                    aria-pressed={pinned.has(entry.id)}
                    aria-label={
                      (pinned.has(entry.id) ? "Remove " : "Pin ") +
                      entry.name +
                      (pinned.has(entry.id) ? " from Home" : " to Home")
                    }
                    onClick={() =>
                      dispatch({ type: pinned.has(entry.id) ? "unpin" : "pin", id: entry.id })
                    }
                  >
                    {pinned.has(entry.id) ? <PinOff /> : <Pin />}
                    {pinned.has(entry.id) ? "Unpin" : "Pin"}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {reminders.length > 0 && (
        <section className="home-section home-upcoming" aria-labelledby="home-reminders">
          <h2 id="home-reminders">Reminders</h2>
          <ul className="home-reminders">
            {reminders.map(({ reminder, name, when }) => (
              <li key={reminder.id + ":" + reminder.day + ":" + reminder.minute}>
                <Bell aria-hidden="true" />
                <span className="home-reminder-text">
                  <strong>{name}</strong>
                  <span>{when}</span>
                </span>
                <Button
                  variant="ghost"
                  size="icon-lg"
                  aria-label={`Cancel ${name} reminder, ${when}`}
                  onClick={() => dispatch({ type: "cancel", id: reminder.id })}
                >
                  <X />
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function WidgetControls({
  id,
  name,
  size,
  first,
  last,
  dispatch,
}: {
  id: string;
  name: string;
  size: Size;
  first: boolean;
  last: boolean;
  dispatch: (command: Command) => void;
}) {
  return (
    <div className="home-controls" role="toolbar" aria-label={name + " widget options"}>
      <div className="home-sizes" role="group" aria-label={name + " size"}>
        {sizes.map((option) => (
          <button
            type="button"
            key={option}
            aria-pressed={option === size}
            aria-label={`${option[0].toUpperCase()}${option.slice(1)} ${name} widget`}
            onClick={() => dispatch({ type: "resize", id, size: option })}
          >
            {option[0].toUpperCase()}
          </button>
        ))}
      </div>
      <Button
        variant="ghost"
        size="icon-lg"
        disabled={first}
        aria-label={"Move " + name + " earlier"}
        onClick={() => dispatch({ type: "move", id, to: "left" })}
      >
        <ArrowLeft />
      </Button>
      <Button
        variant="ghost"
        size="icon-lg"
        disabled={last}
        aria-label={"Move " + name + " later"}
        onClick={() => dispatch({ type: "move", id, to: "right" })}
      >
        <ArrowRight />
      </Button>
      <Button
        variant="ghost"
        size="icon-lg"
        aria-label={"Unpin " + name}
        onClick={() => dispatch({ type: "unpin", id })}
      >
        <PinOff />
      </Button>
    </div>
  );
}

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    // Align ticks to the second so the minute changes on time.
    let timer = 0;
    const tick = () => {
      setNow(new Date());
      timer = window.setTimeout(tick, 1000 - (Date.now() % 1000));
    };
    timer = window.setTimeout(tick, 1000 - (Date.now() % 1000));
    return () => window.clearTimeout(timer);
  }, []);
  return now;
}
