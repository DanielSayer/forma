import { openApp, render, run, type App, type Control } from "@forma/runtime";
import { Check, Plus } from "lucide-react";
import { Button } from "./ui/button";
import { Landscape } from "./Landscape";
import type { ReactNode } from "react";

export function Preview({
  app,
  update,
  expand,
}: {
  app: App;
  update: (next: () => App) => void;
  expand: ReactNode;
}) {
  function control(
    { kind, label, children, field, actions, scope, progress, checked }: Control,
    i: number,
  ) {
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
          <span className="sr-only">{label}</span>
          <input
            placeholder={label}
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
    <section className="preview">
      <div className="cover">
        <Landscape />
        <h2>{app.definition.name}</h2>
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
      <div className="stack contents-area">{controls.map(control)}</div>
    </section>
  );
}
function checkmarks(nodes: Control[]): Control[] {
  return nodes.flatMap((node) =>
    node.children
      ? checkmarks(node.children)
      : node.kind === "checkbox" && node.scope?.list
        ? [node]
        : [],
  );
}
