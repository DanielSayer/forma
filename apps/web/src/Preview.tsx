import { openApp, render, run, type App, type Control } from "@forma/runtime";

export function Preview({ app, update }: { app: App; update: (next: () => App) => void }) {
  function control(
    { kind, label, children, field, actions, scope, progress, checked }: Control,
    i: number,
  ) {
    if (children)
      return (
        <div className={kind} key={i}>
          {children.map(control)}
        </div>
      );
    if (actions && kind === "checkbox")
      return (
        <label key={i}>
          <input
            type="checkbox"
            checked={checked}
            onChange={() => update(() => run(app, actions, scope))}
          />
          {label}
        </label>
      );
    if (actions)
      return (
        <button key={i} onClick={() => update(() => run(app, actions, scope))}>
          {label}
        </button>
      );
    if (progress) return <progress key={i} value={progress[0]} max={progress[1]} />;
    if (field) {
      const change = (value: string | boolean) =>
        update(() => openApp(app.definition, { ...app.state, [field]: value }, app.checked));
      return kind === "checkbox" ? (
        <label key={i}>
          <input
            type="checkbox"
            checked={Boolean(app.state[field])}
            onChange={(e) => change(e.target.checked)}
          />
          {label}
        </label>
      ) : (
        <label key={i}>
          {label}
          <input value={String(app.state[field])} onChange={(e) => change(e.target.value)} />
        </label>
      );
    }
    return kind === "heading" ? <h3 key={i}>{label}</h3> : <p key={i}>{label}</p>;
  }
  const controls = render(app);
  let leading = controls;
  while (leading[0]?.kind === "stack" && leading[0].children) leading = leading[0].children;
  if (leading[0]?.kind === "heading" && leading[0].label === app.definition.name) leading.shift();
  return (
    <section className="preview stack">
      <h2>{app.definition.name}</h2>
      {controls.map(control)}
    </section>
  );
}
