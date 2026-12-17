import type { State, Step } from "./types.ts";

// Structural copies of the runtime types so a runtime loaded from another revision fits.
export type Control = {
  kind: string;
  label?: string;
  children?: Control[];
  actions?: unknown[];
  scope?: unknown;
  field?: string;
  checked?: boolean;
  progress?: number[];
  chart?: { label: string; value: number }[];
};
export type App = {
  definition: {
    name: string;
    state: State;
    view: unknown[];
    schedules?: { everySeconds: number; actions: unknown[] }[];
  };
  state: State;
  checked: Record<string, number[]>;
};
export type Runtime = {
  openEditedApp?(before: App, input: unknown): App;
  reviseDefaults?: typeof import("../../packages/runtime/src/defaults.ts").reviseDefaults;
  openApp(input: unknown, previous?: State, checked?: App["checked"]): App;
  render(app: App): Control[];
  run(app: App, actions: never[], scope?: never): App;
};

const pattern = (source: string) => new RegExp(source, "im");

function flatten(controls: Control[]): Control[] {
  return controls.flatMap((c) => [c, ...flatten(c.children ?? [])]);
}

function describe(app: App, c: Control): string {
  if (c.children)
    return c.children.map((child) => describe(app, child)).join(c.kind === "row" ? " " : "\n");
  if (c.chart) return c.chart.map((p) => "chart:" + p.label + "=" + p.value).join("\n");
  if (c.progress) return `progress:${c.progress[0]}/${c.progress[1]}`;
  if (c.kind !== "checkbox") return c.label ?? "";
  const ticked = c.actions ? c.checked : c.field && app.state[c.field];
  return `${c.label} [${ticked ? "x" : " "}]`;
}

// Visible text: the title, then one line per control, with row members on one line.
export function screen(app: App, controls: Control[]): string {
  return [app.definition.name, ...controls.map((c) => describe(app, c))].join("\n");
}

// Adjacent headings can divide a single stack into independent sets of controls.
function areas(controls: Control[]): Control[] {
  const containers = flatten(controls).filter((c) => c.children);
  const sections: Control[] = [];
  for (const siblings of [controls, ...containers.map((c) => c.children!)]) {
    const starts = siblings.flatMap((c, i) => (c.kind === "heading" ? [i] : []));
    if (starts.length < 2) continue;
    starts.forEach((start, i) => {
      sections.push({ kind: "stack", children: siblings.slice(start, starts[i + 1]) });
    });
  }
  return [...sections, ...containers];
}

// Picks matching targets from the smallest container whose text matches `within`.
function locate(
  app: App,
  controls: Control[],
  match: (c: Control) => boolean,
  within?: string,
): Control[] {
  if (!within) return flatten(controls).filter(match);
  const area = pattern(within);
  const groups = areas(controls)
    .filter((c) => c.children && area.test(describe(app, c)))
    .map((c) => flatten(c.children!).filter(match))
    .filter((found) => found.length)
    .sort((a, b) => a.length - b.length);
  return groups[0] ?? [];
}

function region(app: App, controls: Control[], within: string): string | undefined {
  const area = pattern(within);
  const labelled = flatten(controls).filter(
    (c) => c.kind === "text" && area.test(c.label ?? "") && /\d/.test(c.label ?? ""),
  );
  if (labelled.length === 1) return labelled[0].label;
  const [smallest] = areas(controls)
    .filter((c) => c.children && flatten(c.children).length >= 2 && area.test(describe(app, c)))
    .sort((a, b) => flatten(a.children!).length - flatten(b.children!).length);
  return smallest && describe(app, smallest);
}

export type Outcome = { ok: true; app: App } | { ok: false; step: number; reason: string };

export function drive(rt: Runtime, start: App, steps: Step[]): Outcome {
  let app = start;
  for (const [index, step] of steps.entries()) {
    try {
      const failure = perform(step);
      if (failure) return { ok: false, step: index, reason: failure };
    } catch (e) {
      return { ok: false, step: index, reason: "Runtime error: " + (e as Error).message };
    }
  }
  return { ok: true, app };

  function perform(step: Step): string | undefined {
    const controls = rt.render(app);
    if ("seconds" in step) {
      for (let tick = 1; tick <= step.seconds; tick++) {
        const actions = app.definition.schedules
          ?.filter((s) => tick % s.everySeconds === 0)
          .flatMap((s) => s.actions);
        if (actions?.length) app = rt.run(app, actions as never[]);
      }
      return;
    }
    if ("change" in step) {
      const number = pattern(step.change);
      const before = Number(number.exec(screen(start, rt.render(start)))?.[1]);
      const after = Number(number.exec(screen(app, controls))?.[1]);
      return after - before === step.by
        ? undefined
        : `Expected /${step.change}/ to change by ${step.by}, got ${before} to ${after}`;
    }
    if ("see" in step) {
      if (step.orHighlight) {
        const highlights = flatten(controls).filter((c) => c.kind === "tone");
        if (highlights.length === 1 && pattern(step.orHighlight).test(describe(app, highlights[0])))
          return;
      }
      const text = step.in ? region(app, controls, step.in) : screen(app, controls);
      if (text === undefined) return `No area /${step.in}/`;
      return pattern(step.see).test(text) ? undefined : `Expected /${step.see}/ in:\n${text}`;
    }
    if ("notSee" in step) {
      const text = screen(app, controls);
      return pattern(step.notSee).test(text)
        ? `Unexpected /${step.notSee}/ in:\n${text}`
        : undefined;
    }
    if ("count" in step) {
      const label = pattern(step.count);
      const found = flatten(controls)
        .filter((c) => !step.kind || c.kind === step.kind)
        .flatMap((c) => (c.kind === "text" ? (c.label?.split(/\r?\n/) ?? []) : [c.label ?? ""]))
        .filter((line) => label.test(line)).length;
      return found === step.n ? undefined : `Expected ${step.n} /${step.count}/, found ${found}`;
    }
    if ("click" in step) {
      const label = pattern(step.click);
      for (let i = 0; i < (step.times ?? 1); i++) {
        const target = locate(
          app,
          i === 0 ? controls : rt.render(app),
          (c) => c.kind === "button" && label.test(c.label ?? ""),
          step.in,
        )[step.nth ?? 0];
        if (!target) {
          if (step.ifVisible) return;
          return `No button /${step.click}/${step.in ? " in /" + step.in + "/" : ""}`;
        }
        app = rt.run(app, target.actions as never[], target.scope as never);
      }
      return;
    }
    if ("toggle" in step) {
      const label = pattern(step.toggle);
      const boxes = locate(app, controls, (c) => c.kind === "checkbox", step.in);
      const direct = boxes.filter((c) => label.test(c.label ?? ""));
      const adjacent = () =>
        flatten(controls).flatMap((row) => {
          if (row.kind !== "row" || !row.children || !label.test(describe(app, row))) return [];
          const matches = flatten(row.children).filter((c) => boxes.includes(c));
          return matches.length === 1 ? matches : [];
        });
      const target = (direct.length ? direct : adjacent())[step.nth ?? 0];
      if (!target) return `No checkbox /${step.toggle}/`;
      if (target.actions) app = rt.run(app, target.actions as never[], target.scope as never);
      else
        app = rt.openApp(
          app.definition,
          { ...app.state, [target.field!]: !app.state[target.field!] },
          app.checked,
        );
      return;
    }
    const label = pattern(step.type);
    const [target] = locate(
      app,
      controls,
      (c) => ["input", "date", "time"].includes(c.kind) && label.test(c.label ?? ""),
      step.in,
    );
    if (!target) return `No input /${step.type}/`;
    app = rt.openApp(app.definition, { ...app.state, [target.field!]: step.text }, app.checked);
  }
}
