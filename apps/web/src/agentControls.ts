import { openApp, render, run, type Action, type App, type Control } from "@forma/runtime";
import type { Entry } from "./library";
import { MAX_PRESSES } from "./livePresses";

export type InspectedControl =
  | { kind: "text" | "heading"; text: string }
  | { kind: "button"; id: string; label: string }
  | { kind: "button"; label: string; available: false }
  | { kind: "checkbox"; id: string; label: string; checked: boolean }
  | {
      kind: "input" | "date" | "time";
      id: string;
      label: string;
      value: string;
    }
  | { kind: "progress"; value: number; max: number }
  | { kind: "chart"; points: { label: string; value: number }[] }
  | { kind: "row" | "stack" | "grid" | "tone"; children: InspectedControl[] };

export type Inspection = {
  app: string;
  controls: InspectedControl[];
  truncated?: true;
};
export type ControlStep = { control: string; value: string; times: number };

export const MAX_STEPS = 20;
const MAX_NODES = 300;
const MAX_TEXT = 200;
const MAX_POINTS = 30;
const MAX_INPUT = 500;

export const controlInstructions = `To use the app's on-screen controls, return steps in order. Each step is {control, value, times}; control is an id from the inspected controls.
- button: value "", times = how many presses (e.g. +1 pressed 5 times adds 5). Prefer the fewest presses, such as +5 once over +1 five times.
- checkbox: value "true" to check or "false" to uncheck, times 1.
- input, date or time: value is the full new text (date YYYY-MM-DD, time HH:MM), times 1. To add an item, type into the input and then press its Add button.
Buttons marked available: false and controls without an id cannot be used. Steps run against the screen as it changes, so a control hidden by an earlier step fails the whole plan and nothing changes. If no controls fit the request, return no steps and explain the limit.`;

type Target = { control: Control; fingerprint: string };

/** A bounded, JSON-safe description of what the app shows now, without state or definitions. */
export function inspect(entry: Entry): Inspection {
  if (entry.deleted) throw Error(`${entry.name} has been deleted.`);
  const { app } = entry;
  let remaining = MAX_NODES;
  let truncated = false;
  function describe(controls: Control[]): InspectedControl[] {
    const result: InspectedControl[] = [];
    for (const control of controls) {
      if (--remaining < 0) {
        truncated = true;
        break;
      }
      const node = describeOne(app, control, describe);
      if (node) result.push(node);
    }
    return result;
  }
  const controls = describe(render(app));
  return {
    app: clip(entry.name),
    controls,
    ...(truncated ? { truncated: true } : {}),
  };
}

function describeOne(
  app: App,
  control: Control,
  describe: (controls: Control[]) => InspectedControl[],
): InspectedControl | null {
  const { kind, label = "" } = control;
  if (control.children) return { kind: kind as "row", children: describe(control.children) };
  if (control.chart)
    return {
      kind: "chart",
      points: control.chart
        .slice(0, MAX_POINTS)
        .map((p) => ({ label: clip(p.label), value: p.value })),
    };
  if (control.progress)
    return {
      kind: "progress",
      value: control.progress[0]!,
      max: control.progress[1]!,
    };
  if (kind === "text" || kind === "heading") return { kind, text: clip(label) };
  const id = idOf(app, control);
  if (kind === "button")
    return id ? { kind, id, label: clip(label) } : { kind, label: clip(label), available: false };
  if (!id) return null;
  if (kind === "checkbox") {
    const checked = control.field ? Boolean(app.state[control.field]) : Boolean(control.checked);
    return { kind, id, label: clip(label), checked };
  }
  if (kind === "input" || kind === "date" || kind === "time")
    return {
      kind,
      id,
      label: clip(label),
      value: clip(String(app.state[control.field!])),
    };
  return null;
}

/**
 * Presses, ticks and types into the app's displayed controls as touch would. Validates the whole
 * plan against the screen first, then finds each control on screen again before every press, so
 * a stale, ambiguous or unsafe plan throws and leaves the entry unchanged.
 */
export function act(entry: Entry, steps: ControlStep[]): Entry {
  if (entry.deleted) throw Error(`${entry.name} has been deleted.`);
  if (!Array.isArray(steps) || !steps.length) throw Error("No steps to perform.");
  if (steps.length > MAX_STEPS) throw Error(`A plan can have at most ${MAX_STEPS} steps.`);
  const shown = targets(entry.app);
  let presses = 0;
  for (const step of steps) {
    checkShape(step);
    const target = find(shown, step.control);
    checkValue(target.control, step);
    presses += step.times;
  }
  if (presses > MAX_PRESSES)
    throw Error(`That needs more than ${MAX_PRESSES} presses, so nothing changed.`);

  let app = entry.app;
  for (const step of steps)
    for (let i = 0; i < step.times; i++) {
      const target = targets(app).get(step.control);
      if (!target) throw Error(`Control ${step.control} is no longer shown, so nothing changed.`);
      app = apply(app, target.control, step.value);
    }
  return { ...entry, app };
}

function find(shown: Map<string, Target | null>, id: string): Target {
  const target = shown.get(id);
  if (target === null) throw Error(`Control ${id} is ambiguous, so nothing changed.`);
  if (!target) throw Error(`Control ${id} is not shown, so nothing changed.`);
  return target;
}

function checkShape(step: ControlStep) {
  if (
    typeof step !== "object" ||
    step === null ||
    typeof step.control !== "string" ||
    typeof step.value !== "string" ||
    !Number.isInteger(step.times) ||
    step.times < 1
  )
    throw Error("Each step needs a control id, a text value and a whole number of times.");
}

function checkValue(control: Control, { control: id, value, times }: ControlStep) {
  if (control.kind === "button") {
    if (value !== "") throw Error(`Button ${id} takes an empty value.`);
    return;
  }
  if (times !== 1) throw Error(`Control ${id} can only be used once per step.`);
  if (control.kind === "checkbox") {
    if (value !== "true" && value !== "false")
      throw Error(`Checkbox ${id} takes "true" or "false".`);
    return;
  }
  if (value.length > MAX_INPUT || /\p{Cc}/u.test(value))
    throw Error(`Input ${id} takes one line of at most ${MAX_INPUT} characters.`);
  if (control.kind === "date" && !validDate(value))
    throw Error(`Date ${id} takes a date as YYYY-MM-DD.`);
  if (control.kind === "time" && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value))
    throw Error(`Time ${id} takes a time as HH:MM.`);
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return new Date(value + "T00:00:00Z").toISOString().startsWith(value);
}

function apply(app: App, control: Control, value: string): App {
  if (control.kind === "button") return run(app, control.actions!, control.scope);
  if (control.kind === "checkbox") {
    const wanted = value === "true";
    if (!control.field)
      return control.checked === wanted ? app : run(app, control.actions!, control.scope);
    if (app.state[control.field] === wanted) return app;
    return openApp(app.definition, { ...app.state, [control.field]: wanted }, app.checked);
  }
  return openApp(app.definition, { ...app.state, [control.field!]: value }, app.checked);
}

// ---- Identity ----

/** Usable controls on screen by id. Null marks an id two different controls share. */
function targets(app: App): Map<string, Target | null> {
  const found = new Map<string, Target | null>();
  const visit = (controls: Control[]) => {
    for (const control of controls) {
      if (control.children) visit(control.children);
      const fingerprint = usable(app, control);
      if (!fingerprint) continue;
      const id = idFor(control.kind, fingerprint);
      const existing = found.get(id);
      if (existing === undefined) found.set(id, { control, fingerprint });
      else if (existing && existing.fingerprint !== fingerprint) found.set(id, null);
    }
  };
  visit(render(app));
  return found;
}

function idOf(app: App, control: Control): string | null {
  const fingerprint = usable(app, control);
  return fingerprint ? idFor(control.kind, fingerprint) : null;
}

/**
 * What a control does, independent of its label or position, so the id survives score changes
 * and new rows, or null when an agent may not use it.
 */
function usable(app: App, control: Control): string | null {
  const { kind, field, actions, scope } = control;
  if (field && ["input", "date", "time", "checkbox"].includes(kind)) return `${kind}|${field}`;
  if (!actions) return null;
  if (kind === "button" && !actions.every((a, i) => safe(app, a, actions.slice(0, i)))) return null;
  if (kind !== "button" && kind !== "checkbox") return null;
  let where = "";
  if (scope?.list) {
    const item = scope.item;
    where =
      typeof item === "object" && item !== null
        ? `${scope.list}#${item.id}`
        : `${scope.list}@${scope.index}=${JSON.stringify(item)}`;
  }
  return `${kind}|${JSON.stringify(actions)}|${where}`;
}

/** Adds, counts, toggles and timestamps are allowed; deletes, removals and resets are not. */
function safe(app: App, [op, key, arg]: Action, before: Action[]): boolean {
  switch (op) {
    case "increment":
    case "decrement":
    case "toggle":
    case "append":
    case "insert":
      return true;
    case "update":
      return Object.entries((arg ?? {}) as Record<string, unknown>).every(
        ([column, e]) =>
          stamp(e) || (Array.isArray(e) && e[0] === "not" && e[1] === `$item.${column}`),
      );
    case "set":
      // Clearing the draft an earlier action in this button just added.
      if (arg === "" && typeof app.state[key] === "string")
        return before.some((a) => JSON.stringify(a.slice(2)).includes(JSON.stringify("$" + key)));
      return stamp(arg);
    default:
      return false;
  }
}

function stamp(e: unknown): boolean {
  return Array.isArray(e) && e.length === 1 && (e[0] === "now" || e[0] === "today");
}

function idFor(kind: string, fingerprint: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < fingerprint.length; i++) {
    hash ^= fingerprint.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return kind[0] + (hash >>> 0).toString(36);
}

function clip(text: string): string {
  return text.length > MAX_TEXT ? text.slice(0, MAX_TEXT - 1) + "…" : text;
}
