import { Dashboard } from "./Dashboard";
import { checkmarks } from "./checkmarks";
import { openApp, render, run, type App, type Control } from "@forma/runtime";
import { Check, Plus } from "lucide-react";
import { Button } from "./ui/button";
import type { ReactNode } from "react";

export function Preview({
  app,
  update,
  expand,
  compact = false,
  title = app.definition.name,
}: {
  app: App;
  update: (next: () => App) => void;
  expand?: ReactNode;
  compact?: boolean;
  title?: string;
}) {
  function control(
    { kind, label, children, field, actions, scope, progress, checked, chart }: Control,
    i: number,
  ) {
    if (chart) {
      const scale = Math.max(...chart.map((point) => Math.abs(point.value))) || 1;
      const signed = chart.some((point) => point.value < 0);
      return (
        <ul className="bars" key={i} aria-label="Bar chart">
          {chart.map(({ label, value }, index) => {
            const width = (Math.abs(value) / scale) * (signed ? 50 : 100);
            return (
              <li key={index}>
                <span>{label}</span>
                <strong>{value}</strong>
                <div aria-hidden="true">
                  <div
                    style={{
                      width: width + "%",
                      marginLeft: (signed ? 50 - (value < 0 ? width : 0) : 0) + "%",
                    }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      );
    }
    if (children) {
      const button = children.find((c) => c.kind === "button");
      if (
        kind === "row" &&
        button?.actions &&
        children.filter((c) => c.kind === "button").length === 1 &&
        children.some((c) => c.kind === "input") &&
        children.every((c) => c.kind === "input" || c.kind === "button")
      ) {
        return (
          <form
            className="row entry"
            key={i}
            onSubmit={(e) => {
              e.preventDefault();
              update(() => run(app, button.actions!, button.scope));
            }}
          >
            {children.map((child, index) =>
              child === button ? (
                <Button key={index} type="submit">
                  {button.actions?.some(([op]) => op === "append") && <Plus />}
                  {button.label}
                </Button>
              ) : (
                control(child, index)
              ),
            )}
          </form>
        );
      }
      return (
        <div className={kind} key={i}>
          {children.map(control)}
        </div>
      );
    }
    if (actions && kind === "checkbox")
      return (
        <label className="check" key={i}>
          <input
            type="checkbox"
            checked={checked}
            onChange={() => update(() => run(app, actions, scope))}
          />
          <Check aria-hidden="true" />
          <span>{label}</span>
        </label>
      );
    if (actions)
      return (
        <Button key={i} onClick={() => update(() => run(app, actions, scope))}>
          {label}
        </Button>
      );
    if (progress) return <progress key={i} value={progress[0]} max={progress[1]} />;
    if (field) {
      const change = (value: string | boolean) =>
        update(() => openApp(app.definition, { ...app.state, [field]: value }, app.checked));
      return kind === "checkbox" ? (
        <label className="check" key={i}>
          <input
            type="checkbox"
            checked={Boolean(app.state[field])}
            onChange={(e) => change(e.target.checked)}
          />
          <Check aria-hidden="true" />
          <span>{label}</span>
        </label>
      ) : (
        <label className="entry-field" key={i}>
          <span className="field-label">{label}</span>
          <input
            type={kind === "input" ? "text" : kind}
            value={String(app.state[field])}
            onChange={(e) => change(e.target.value)}
          />
        </label>
      );
    }
    return kind === "heading" ? <h3 key={i}>{label}</h3> : <p key={i}>{label}</p>;
  }
  const controls = render(app);
  let leading = controls;
  while (leading[0]?.kind === "stack" && leading[0].children) leading = leading[0].children;
  if (leading[0]?.kind === "heading" && leading[0].label === app.definition.name) leading.shift();
  const selections = checkmarks(controls);
  const total = selections.length;
  const checked = selections.filter((c) => c.checked).length;
  return (
    <section className={compact ? "preview compact" : "preview"}>
      <div className="app-header">
        {compact ? <h3>{title}</h3> : <h2>{title}</h2>}
        {total > 0 && (
          <div className="summary">
            <progress aria-label="Completion" max={total} value={checked} />
            <span>
              {checked} of {total} completed
            </span>
          </div>
        )}
        {expand}
      </div>
      <div className="stack contents-area">
        {app.definition.dashboard && (
          <Dashboard
            key={JSON.stringify(app.definition.dashboard)}
            bindings={app.definition.dashboard}
          />
        )}
        {controls.map(control)}
      </div>
    </section>
  );
}
