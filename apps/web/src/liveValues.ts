import { render, type Action, type App, type Control } from "@forma/runtime";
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
  steps: Step[];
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

export function choice(names: string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names.at(-1)}` : names[0]!;
}

// ---- Discovery ----

/** A visible button whose only effect is adding a fixed whole number to one value. */
function stepOf(control: Control): { key: string; amount: number } | null {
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

/** Numbers the household can change by touch, named by their key and the text around them. */
export function exposed(app: App): Map<string, Value> {
  const found = new Map<string, Value>();
  const get = (key: string) => {
    let value = found.get(key);
    if (!value) {
      value = { key, label: "", names: [keyWords(key)], steps: [] };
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
        if (name) texts.push(name);
      }
    }
    // Only a group whose buttons all change one value may name it, so a label never names a neighbour.
    if (keys.size === 1) get([...keys][0]!).names.push(...texts);
    return { keys, texts };
  }
  visit(render(app));
  for (const value of found.values()) {
    const text = value.names.slice(1).find((n) => words(n).length);
    value.label = text ?? value.names[0]!.replace(/^\w/, (c) => c.toUpperCase());
  }
  return found;
}

/** Touchable values, with a lone one also named by its app, then other numbers in state. */
export function values(entry: Entry): Value[] {
  const touchable = exposed(entry.app);
  if (touchable.size === 1) [...touchable.values()][0]!.names.push(entry.name);
  const hidden = Object.entries(entry.app.state)
    .filter(([key, v]) => typeof v === "number" && !touchable.has(key))
    .map(([key]): Value => {
      const label = keyWords(key).replace(/^\w/, (c) => c.toUpperCase());
      return { key, label, names: [label], steps: [] };
    });
  return [...touchable.values(), ...hidden];
}
