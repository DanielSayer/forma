import {
  install,
  isReference,
  type App,
  type State,
  type Value,
  type Expr,
  type Action,
  type View,
  type Fields,
} from "./definition";
import { daysBetween, localDate } from "./dates";
import { blankRow, cell, maxRows, newId, type Row, type Scalar } from "./records";
type Scope = { item?: Scalar | Row; index?: number; list?: string };
function number(x: unknown) {
  if (typeof x !== "number" || !Number.isFinite(x)) throw Error("Expected a finite number");
  return x;
}
function toNumber(x: Value) {
  if (typeof x === "string" && x.trim()) return number(Number(x));
  return number(x);
}
function evaluate(expr: Expr, state: State, scope: Scope): Value {
  if (!Array.isArray(expr)) {
    if (isReference(expr) && expr.startsWith("$item."))
      return (scope.item as Row)[expr.slice("$item.".length)];
    if (isReference(expr)) {
      const key = expr.slice(1);
      return key === "item" ? (scope.item as Scalar) : key === "index" ? scope.index! : state[key];
    }
    return expr;
  }
  const [op, ...args] = expr;
  if (isReference(op) && !args.length) return evaluate(op, state, scope);
  if (op === "now") return new Date().toISOString();
  if (op === "today") return localDate(new Date());
  if (op === "sum")
    return (state[args[0] as string] as Row[]).reduce(
      (total, row) => total + number(row[args[1] as string]),
      0,
    );
  const read = (i: number) => evaluate(args[i], state, scope);
  const a = read(0);
  if (op === "if") return read(a ? 1 : 2);
  if (op === "not") return !a;
  if (op === "len" && (Array.isArray(a) || typeof a === "string")) return a.length;
  if (op === "len") throw Error("Expected text or list");
  if (op === "number") return toNumber(a);
  const b = read(1);
  switch (op) {
    case "add":
      return number(a) + number(b);
    case "sub":
      return number(a) - number(b);
    case "mul":
      return number(a) * number(b);
    case "div":
      return number(number(a) / number(b));
    case "eq":
      return a === b;
    case "gt":
      return number(a) > number(b);
    case "lt":
      return number(a) < number(b);
    case "gte":
      return number(a) >= number(b);
    case "lte":
      return number(a) <= number(b);
    case "and":
      return Boolean(a && b);
    case "or":
      return Boolean(a || b);
    case "concat":
      return String(a) + String(b);
    case "contains":
      return Array.isArray(a) && (a as Scalar[]).includes(b as Scalar);
    case "daysBetween":
      return daysBetween(a, b);
    case "at": {
      const item = Array.isArray(a) ? a[number(b)] : undefined;
      if (Array.isArray(a) && typeof item !== "object") return item ?? "";
      break;
    }
  }
  throw Error("Invalid expression");
}
export type Control = {
  kind: string;
  label?: string;
  children?: Control[];
  actions?: Action[];
  scope?: Scope;
  field?: string;
  checked?: boolean;
  progress?: number[];
  chart?: { label: string; value: number }[];
  /** State fields whose own value appears in this text, ignoring fields used only in conditions. */
  shows?: string[];
};
export function render({ definition, state, checked }: App) {
  let remaining = 1000;
  function walk(nodes: View[], scope: Scope = {}): Control[] {
    const result: Control[] = [];
    const read = (e: unknown) => evaluate(e as Expr, state, scope);
    function shown(e: unknown): string[] {
      if (typeof e === "string" && /^\$[a-zA-Z]\w*$/.test(e))
        return ["$item", "$index"].includes(e) ? [] : [e.slice(1)];
      if (!Array.isArray(e)) return [];
      const [op, a, b, c] = e;
      if (op === "concat") return [...shown(a), ...shown(b)];
      if (op === "if") return shown(read(a) ? b : c);
      return e.length === 1 ? shown(op) : [];
    }
    for (const [kind, a, b] of nodes) {
      if (--remaining < 0) throw Error("Too many visible controls");
      switch (kind) {
        case "when":
          if (read(a)) result.push(...walk(b as View[], scope));
          break;
        case "tone":
          if (read(a)) result.push({ kind, children: walk(b as View[], scope) });
          else result.push(...walk(b as View[], scope));
          break;
        case "chart":
          result.push({ kind, chart: chart(state[a as string] as Row[], b as [string, string]) });
          break;
        case "repeat":
          (state[a as string] as (Scalar | Row)[]).forEach((item, index) =>
            result.push(...walk(b as View[], { item, index, list: a as string })),
          );
          break;
        case "row":
        case "grid":
        case "stack":
          result.push({ kind, children: walk(a as View[], scope) });
          break;
        case "button":
          result.push({ kind, label: String(read(a)), actions: b as Action[], scope });
          break;
        case "input":
        case "date":
        case "time":
        case "checkbox":
          if (typeof b === "string" && b.startsWith("$item.") && scope.list) {
            result.push({
              kind,
              label: String(read(a)),
              scope,
              actions: [["update", scope.list, { [b.slice("$item.".length)]: ["not", b] }]],
              checked: Boolean(read(b)),
            });
            break;
          }
          if (b === "$item" && scope.list && scope.index !== undefined) {
            result.push({
              kind,
              label: String(read(a)),
              scope,
              actions: [["toggle", "$item"]],
              checked: checked[scope.list]?.includes(scope.index) ?? false,
            });
            break;
          }
          result.push({ kind, label: a as string, field: b as string });
          break;
        case "progress":
          result.push({ kind, progress: [number(read(a)), number(read(b))] });
          break;
        default: {
          const shows = shown(a);
          result.push({ kind, label: String(read(a)), ...(shows.length ? { shows } : {}) });
        }
      }
    }
    return result;
  }
  return walk(definition.view);
}

/** Sums values sharing a label so repeated categories or dates form one point. */
function chart(rows: Row[], [labelColumn, valueColumn]: [string, string]) {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const label = String(row[labelColumn]);
    totals.set(label, (totals.get(label) ?? 0) + number(row[valueColumn]));
  }
  return [...totals].map(([label, value]) => ({ label, value }));
}

function editRows(app: App, state: State, op: string, list: string, arg: unknown, scope: Scope) {
  const collections = app.definition.collections ?? {};
  if (!Object.hasOwn(collections, list)) throw Error("Unknown collection");
  const columns = collections[list];
  const rows = state[list] as Row[];
  const values = (row: Row) => {
    const next = { ...row };
    for (const [column, expr] of Object.entries((arg ?? {}) as Fields))
      next[column] = cell(evaluate(expr, state, scope), columns[column], column);
    return next;
  };
  if (op === "insert") {
    if (rows.length >= maxRows) throw Error("Too many records");
    return [...rows, values(blankRow(newId(rows), columns))];
  }
  const id = scope.list === list ? (scope.item as Row | undefined)?.id : undefined;
  const index = rows.findIndex((row) => row.id === id);
  if (index < 0) throw Error("Record no longer exists");
  if (op === "delete") return rows.filter((_, i) => i !== index);
  return rows.map((row, i) => (i === index ? values(row) : row));
}

// Later actions in a sequence should see the record as earlier ones left it.
function current(state: State, scope: Scope): Scope {
  const rows = scope.list ? state[scope.list] : undefined;
  const item = scope.item;
  if (!Array.isArray(rows) || typeof item !== "object") return scope;
  const row = (rows as Row[]).find((r) => typeof r === "object" && r.id === item.id);
  return row ? { ...scope, item: row } : scope;
}

export function openApp(input: unknown, previous?: State, checked?: App["checked"]) {
  const app = install(input, previous, checked);
  render(app);
  return app;
}
export function run(app: App, actions: Action[], scope: Scope = {}): App {
  const state = { ...app.state };
  const checked = { ...app.checked };
  for (const [op, key, expr] of actions) {
    const before = state[key];
    if (["insert", "update", "delete"].includes(op)) {
      state[key] = editRows(app, state, op, key, expr, current(state, scope));
      continue;
    }
    const arg = expr === undefined ? false : evaluate(expr as Expr, state, current(state, scope));
    switch (op) {
      case "set":
        if (Array.isArray(before)) delete checked[key];
        state[key] = arg;
        break;
      case "clear":
        delete checked[key];
        state[key] = [];
        break;
      case "toggle":
        if (key === "$item") {
          const { list, index } = scope;
          if (!list || index === undefined) throw Error("Missing row");
          const selected = checked[list] ?? [];
          checked[list] = selected.includes(index)
            ? selected.filter((i) => i !== index)
            : [...selected, index];
          break;
        }
        state[key] = !before;
        break;
      case "increment":
      case "decrement":
        state[key] = number(before) + (op === "increment" ? number(arg) : -number(arg));
        break;
      case "append":
        if (!Array.isArray(before) || Array.isArray(arg)) throw Error("Expected a single item");
        state[key] = [...(before as Scalar[]), arg];
        break;
      case "remove":
        if (
          !Array.isArray(before) ||
          !Number.isInteger(arg) ||
          number(arg) < 0 ||
          number(arg) >= before.length
        )
          throw Error("Invalid list index");
        state[key] = (before as Scalar[]).filter((_, i) => i !== arg);
        const removed = number(arg);
        if (checked[key])
          checked[key] = checked[key]
            .filter((i) => i !== removed)
            .map((i) => (i > removed ? i - 1 : i));
        break;
      default:
        throw Error("Unknown action");
    }
  }
  return openApp(app.definition, state, checked);
}
