import type { App, Definition, View, Action, Fields } from "./definition";
import { openApp } from "./execute";

function* nodes(view: View[]): Generator<View> {
  for (const node of view) {
    yield node;
    const [kind, a, b] = node;
    if (["row", "grid", "stack"].includes(kind)) yield* nodes(a as View[]);
    if (["when", "tone", "repeat"].includes(kind)) yield* nodes(b as View[]);
  }
}
function actions(view: View[]) {
  return [...nodes(view)].flatMap(([kind, , steps]) =>
    kind === "button" ? (steps as Action[]) : [],
  );
}

const incompatible = "This edit would hide an existing list. Ask to keep its items and controls.";

// A string list and its checkmarks already store a text/boolean pair. Rebind an
// equivalent generated collection to that list so even changes after the edit survive undo.
function bindChecklist(before: Definition, next: Definition, list: string, table: string) {
  const columns = next.collections![table];
  const text = Object.keys(columns).find((k) => columns[k] === "string");
  const flag = Object.keys(columns).find((k) => columns[k] === "boolean");
  if (!text || !flag || Object.keys(columns).length !== 2) throw Error(incompatible);
  const sources = actions(before.view)
    .filter(([op, key]) => op === "append" && key === list)
    .map((a) => a[2]);
  const oldInput = sources[0];
  if (
    typeof oldInput !== "string" ||
    !oldInput.startsWith("$") ||
    typeof before.state[oldInput.slice(1)] !== "string" ||
    sources.some((v) => v !== oldInput)
  )
    throw Error(incompatible);
  let inserts = 0;
  let boxes = 0;
  for (const step of actions(next.view)) {
    const [op, key, value] = step;
    if (key !== table) continue;
    if (op === "insert") {
      const row = value as Fields;
      if (row[text] !== oldInput || row[flag] !== false) throw Error(incompatible);
      step.splice(0, step.length, "append", list, oldInput);
      inserts++;
    } else if (op === "delete") step.splice(0, step.length, "remove", list, "$index");
    else throw Error(incompatible);
  }
  for (const node of nodes(next.view)) {
    if (node[0] !== "repeat" || node[1] !== table) continue;
    node[1] = list;
    for (const child of nodes(node[2] as View[])) {
      if (child[0] === "checkbox" && child[1] === "$item." + text && child[2] === "$item." + flag) {
        child[1] = child[2] = "$item";
        boxes++;
      }
    }
  }
  if (!boxes || !inserts) throw Error(incompatible);
  next.state[list] = before.state[list];
  delete next.collections![table];
  delete next.state[table];
}

export function openEditedApp(before: App, input: unknown): App {
  const next = openApp(input, before.state, before.checked);
  const repeated = (definition: Definition) =>
    new Set(
      [...nodes(definition.view)].filter((n) => n[0] === "repeat").map((n) => n[1] as string),
    );
  const current = repeated(next.definition);
  const added = [...current].filter(
    (k) => next.definition.collections?.[k] && !Object.hasOwn(before.state, k),
  );
  if (!added.length) return next;
  const missing = [...repeated(before.definition)].filter(
    (k) => !current.has(k) && Array.isArray(before.state[k]) && before.state[k].length,
  );
  if (!missing.length) return next;
  const [list] = missing;
  if (
    missing.length !== 1 ||
    added.length !== 1 ||
    before.definition.collections?.[list] ||
    !(before.state[list] as unknown[]).every((v) => typeof v === "string")
  )
    throw Error(incompatible);
  const definition = structuredClone(next.definition);
  bindChecklist(before.definition, definition, list, added[0]);
  // Revalidate after removing the temporary table. Reject remaining record references.
  return openApp(definition, before.state, before.checked);
}
