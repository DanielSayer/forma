import { ArrowLeft, ArrowRight, ArrowUpRight, PinOff } from "lucide-react";
import type { App } from "@forma/runtime";
import { Button } from "./ui/button";
import { Preview } from "./Preview";
import type { Library, Widget } from "./library";
import type { Command } from "./commands";
import { pinnedWidgets, visibleEntries } from "./home-model";
import "./home.css";

type Size = Widget["size"];
const sizes: Size[] = ["small", "medium", "large"];

/** The desktop behind app windows: a clock and pinned widgets. */
export function Home({
  library,
  now,
  arranging,
  dispatch,
  update,
}: {
  library: Library;
  now: Date;
  arranging: boolean;
  dispatch: (command: Command) => void;
  update: (id: string, next: () => App) => void;
}) {
  const widgets = pinnedWidgets(library);
  const apps = visibleEntries(library).length;

  return (
    <div className="home" data-hero={widgets.length === 0}>
      <section className="home-clock" aria-label="Clock">
        <time dateTime={now.toISOString()}>
          <span className="home-time">
            {now.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
          </span>
          <span className="home-date">
            {now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
          </span>
        </time>
      </section>

      {widgets.length > 0 ? (
        <ol className="home-grid" aria-label="Widgets">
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
        apps > 0 && <p className="home-empty">Pin an app to keep it on Home.</p>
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
