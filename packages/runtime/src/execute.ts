import {
  install,
  type App,
  type State,
  type Value,
  type Expr,
  type Action,
  type View,
} from "./definition";
type Scope = { item?: Value; index?: number; list?: string };
function number(x: Value) {
  if (typeof x !== "number" || !Number.isFinite(x)) throw Error("Expected a finite number");
  return x;
}
function evaluate(expr: Expr, state: State, scope: Scope): Value {
  if (!Array.isArray(expr)) {
    if (typeof expr === "string" && expr.startsWith("$")) {
      const key = expr.slice(1);
      return key === "item" ? scope.item! : key === "index" ? scope.index! : state[key];
    }
    return expr;
  }
  const [op, ...args] = expr;
  const read = (i: number) => evaluate(args[i], state, scope);
  const a = read(0);
  if (op === "if") return read(a ? 1 : 2);
  if (op === "not") return !a;
  if (op === "len" && (Array.isArray(a) || typeof a === "string")) return a.length;
  if (op === "len") throw Error("Expected text or list");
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
    case "and":
      return Boolean(a && b);
    case "or":
      return Boolean(a || b);
    case "concat":
      return String(a) + String(b);
    case "contains":
      return Array.isArray(a) && !Array.isArray(b) && a.includes(b);
    case "at":
      if (Array.isArray(a)) return a[number(b)] ?? "";
      break;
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
};
export function render({ definition, state, checked }: App) {
  let remaining = 1000;
  function walk(nodes: View[], scope: Scope = {}): Control[] {
    const result: Control[] = [];
    const read = (e: unknown) => evaluate(e as Expr, state, scope);
    for (const [kind, a, b] of nodes) {
      if (--remaining < 0) throw Error("Too many visible controls");
      switch (kind) {
        case "when":
          if (read(a)) result.push(...walk(b as View[], scope));
          break;
        case "repeat":
          (state[a as string] as Value[]).forEach((item, index) =>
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
        case "checkbox":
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
        default:
          result.push({ kind, label: String(read(a)) });
      }
    }
    return result;
  }
  return walk(definition.view);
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
    const arg = expr === undefined ? false : evaluate(expr, state, scope);
    switch (op) {
      case "set":
        if (Array.isArray(before)) delete checked[key];
        state[key] = arg;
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
        state[key] = number(before) + number(arg);
        break;
      case "append":
        if (!Array.isArray(before) || Array.isArray(arg)) throw Error("Expected a single item");
        state[key] = [...before, arg];
        break;
      case "remove":
        if (
          !Array.isArray(before) ||
          !Number.isInteger(arg) ||
          number(arg) < 0 ||
          number(arg) >= before.length
        )
          throw Error("Invalid list index");
        state[key] = before.filter((_, i) => i !== arg);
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
