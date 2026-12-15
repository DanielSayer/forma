import { render, type Action, type App, type Control, type View } from "@forma/runtime";
import type { Entry, Library } from "./library";

export type Step = {
  amount: number;
  actions: Action[];
  scope: Control["scope"];
};
export type Value = {
  key: string;
  label: string;
  names: string[];
  /** Buttons on screen now. */
  steps: Step[];
  /** The fixed steps the definition offers, shown or hidden, such as "1,5". */
  kind: string;
  readable: boolean;
};
export type Candidate = { entry: Entry; value: Value };

export const GENERIC_UNITS = new Set(["point", "points", "pt", "pts"]);

// ---- Names ----

const FILLER = new Set([
  "the",
  "my",
  "our",
  "score",
  "scores",
  "points",
  "total",
  "count",
  "tally",
]);

export function words(text: string): string[] {
  const all = text
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  const kept = all.filter((w) => !FILLER.has(w) && !GENERIC_UNITS.has(w));
  return kept.length ? kept : all;
}

export function same(a: string[], b: string[]): boolean {
  if (!a.length || a.length !== b.length) return false;
  const plural = (x: string, y: string) => x === y || [x + "s", x + "es"].includes(y);
  return a.every((w, i) =>
    i === a.length - 1 ? plural(w, b[i]!) || plural(b[i]!, w) : w === b[i],
  );
}

// ---- Targets ----

export function live(library: Library): Entry[] {
  return library.entries.filter((e) => !e.deleted);
}

export function appsNamed(name: string, library: Library): Entry[] {
  const query = words(name);
  return live(library).filter((e) => same(words(e.name), query));
}

/** Splits "sarah in game night" into a value phrase and the named app. */
export function qualify(
  target: string,
  library: Library,
): { phrase: string; entries: Entry[] | null } | { message: string } {
  const match = /^(.+) (?:in|on) (?:the )?(.+?)(?: app)?$/.exec(target);
  if (match) {
    const apps = appsNamed(match[2]!, library);
    if (apps.length === 1) return { phrase: match[1]!, entries: apps };
    if (apps.length > 1) return { message: `More than one app is called "${apps[0]!.name}".` };
  }
  return { phrase: target, entries: null };
}

/** The named apps, else the open app, else every app when asked from Home. */
export function inScope(named: Entry[] | null, library: Library): Entry[] {
  if (named) return named;
  const active = live(library).find((e) => e.id === library.active);
  return active ? [active] : live(library);
}

export function describe({ entry, value }: Candidate, library: Library): string {
  return entry.id === library.active ? value.label : `${value.label} in ${entry.name}`;
}

/** "1 point", "6 points", "1 glass": a number with its noun, for speech. */
export function counted(n: unknown, noun: string): string {
  const word = GENERIC_UNITS.has(noun) ? "points" : noun;
  if (n !== 1 && n !== -1) return `${n} ${word.endsWith("s") ? word : word + "s"}`;
  const one = /(?:ss|x|ch|sh)es$/.test(word) ? word.slice(0, -2) : word.replace(/s$/, "");
  return `${n} ${one}`;
}

export function choice(names: string[], joiner = "or"): string {
  return names.length > 1
    ? `${names.slice(0, -1).join(", ")} ${joiner} ${names.at(-1)}`
    : names[0]!;
}

// ---- Discovery ----

/** A visible button whose only effect is adding a fixed whole number to one value. */
function stepOf(
  control: Pick<Control, "kind" | "actions" | "scope">,
): { key: string; amount: number } | null {
  if (control.kind !== "button" || control.actions?.length !== 1 || control.scope?.list)
    return null;
  const [op, key, arg] = control.actions[0]!;
  if ((op !== "increment" && op !== "decrement") || !Number.isInteger(arg) || arg === 0)
    return null;
  return {
    key,
    amount: op === "increment" ? (arg as number) : -(arg as number),
  };
}

function keyWords(key: string): string {
  return key
    .replace(/([a-z])([A-Z0-9])/g, "$1 $2")
    .replace(/(\d)([a-zA-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .toLowerCase();
}

function textName(label: string): string {
  return label
    .replace(/[+-]?\d+(?:\.\d+)?/g, " ")
    .replace(/[:=+]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type Found = Value & { shown: boolean };

/**
 * Fixed whole-number steps the definition's buttons offer for each top-level number, including
 * buttons a condition currently hides. This says what kind of value a field is, never that it can
 * be changed now.
 */
function provenance(
  view: View[],
  found = new Map<string, { amounts: Set<number>; names: string[] }>(),
) {
  for (const [kind, a, b] of view) {
    if (kind === "row" || kind === "stack" || kind === "grid") provenance(a as View[], found);
    else if (kind === "when" || kind === "tone") provenance(b as View[], found);
    if (kind !== "button") continue;
    const step = stepOf({ kind, actions: b as Action[] });
    if (!step) continue;
    const entry = found.get(step.key) ?? { amounts: new Set(), names: [] };
    entry.amounts.add(step.amount);
    if (typeof a === "string") entry.names.push(textName(a));
    found.set(step.key, entry);
  }
  return found;
}

/** Visible numbers, named by their key and the text around them, with any buttons on screen. */
function scan(app: App): Map<string, Found> {
  const found = new Map<string, Found>();
  const kinds = provenance(app.definition.view);
  const get = (key: string) => {
    let value = found.get(key);
    if (!value) {
      const amounts = [...(kinds.get(key)?.amounts ?? [])].sort((a, b) => a - b);
      value = {
        key,
        label: "",
        names: [keyWords(key)],
        steps: [],
        kind: amounts.join(),
        readable: false,
        shown: false,
      };
      found.set(key, value);
    }
    return value;
  };
  function visit(controls: Control[]): { keys: Set<string>; texts: string[] } {
    const keys = new Set<string>();
    const texts: string[] = [];
    for (const control of controls) {
      if (control.children) {
        const inner = visit(control.children);
        inner.keys.forEach((k) => keys.add(k));
        texts.push(...inner.texts);
        continue;
      }
      const step = stepOf(control);
      if (step) {
        const value = get(step.key);
        value.steps.push({
          amount: step.amount,
          actions: control.actions!,
          scope: control.scope,
        });
        value.names.push(textName(control.label ?? ""));
        keys.add(step.key);
      } else if (control.kind === "text" || control.kind === "heading") {
        const name = textName(control.label ?? "");
        const shows = (control.shows ?? []).filter((k) => typeof app.state[k] === "number");
        for (const key of shows) {
          get(key).shown = true;
          keys.add(key);
        }
        // "Sarah: 6" names the only number it shows.
        if (shows.length === 1 && name) get(shows[0]!).names.push(name);
        if (name) texts.push(name);
      }
    }
    // Only a group whose numbers are all one value may name it, so a label never names a neighbour.
    if (keys.size === 1) get([...keys][0]!).names.push(...texts);
    return { keys, texts };
  }
  visit(render(app));
  for (const value of found.values()) {
    value.names.push(...(kinds.get(value.key)?.names ?? []));
    // A number on screen is readable if it can be changed by touch, now or by a hidden button.
    value.readable = value.steps.length > 0 || (value.shown && value.kind !== "");
    const text = value.names.slice(1).find((n) => words(n).length);
    value.label = text ?? value.names[0]!.replace(/^\w/, (c) => c.toUpperCase());
  }
  return found;
}

/** Numbers the household can change by touch right now. */
export function exposed(app: App): Map<string, Value> {
  return new Map([...scan(app)].filter(([, v]) => v.steps.length));
}

/** Numbers on screen that touch can change, now or once a hidden button returns. */
export function readable(app: App): Value[] {
  return [...scan(app).values()].filter((v) => v.readable);
}

/**
 * The players of an app: readable values whose definition offers the same buttons, so a goal or
 * round counter with different controls is left out. Empty when two sets are equally common.
 */
export function players(app: App): Value[] {
  const groups = new Map<string, Value[]>();
  for (const value of readable(app))
    groups.set(value.kind, [...(groups.get(value.kind) ?? []), value]);
  const sizes = [...groups.values()].map((g) => g.length).sort((a, b) => b - a);
  if (sizes[0] === sizes[1]) return [];
  return [...groups.values()].find((g) => g.length === sizes[0]) ?? [];
}

/** Readable values, with a lone touchable one also named by its app, then other numbers in state. */
export function values(entry: Entry): Value[] {
  const shown = readable(entry.app);
  const touchable = shown.filter((v) => v.steps.length);
  if (touchable.length === 1) touchable[0]!.names.push(entry.name);
  const known = new Set(shown.map((v) => v.key));
  const hidden = Object.entries(entry.app.state)
    .filter(([key, v]) => typeof v === "number" && !known.has(key))
    .map(([key]): Value => {
      const label = keyWords(key).replace(/^\w/, (c) => c.toUpperCase());
      return { key, label, names: [label], steps: [], kind: "", readable: false };
    });
  return [...shown, ...hidden];
}
