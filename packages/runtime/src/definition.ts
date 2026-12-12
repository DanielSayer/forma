import { z } from "zod";

const scalar = z.union([z.string().max(2000), z.number(), z.boolean()]);
const value = z.union([scalar, z.array(scalar).max(200)]);
const key = z
  .string()
  .regex(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/)
  .refine((k) => !(k in Object.prototype) && !["item", "index"].includes(k));
const base = z.strictObject({
  name: z.string().trim().min(1).max(80),
  state: z.record(key, value),
  view: z.array(z.unknown()).min(1),
});
export type Value = z.infer<typeof value>;
export type State = Record<string, Value>;
export type Expr = string | number | boolean | [string, ...Expr[]];
export type Action = [string, string, Expr?];
export type View = [string, ...unknown[]];
export type Definition = { name: string; state: State; view: View[] };
export type App = { definition: Definition; state: State; checked: Record<string, number[]> };

const operators = {
  add: 2,
  sub: 2,
  mul: 2,
  div: 2,
  eq: 2,
  gt: 2,
  lt: 2,
  and: 2,
  or: 2,
  contains: 2,
  concat: 2,
  at: 2,
  not: 1,
  len: 1,
  if: 3,
};

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error(message);
}
function tuple(raw: unknown): View {
  check(
    Array.isArray(raw) && typeof raw[0] === "string",
    "Expected a tuple starting with a command",
  );
  return raw as View;
}
export function parseDefinition(input: unknown): Definition {
  const result = base.safeParse(input);
  if (!result.success)
    throw Error(
      "Expected a name, simple state fields and a non-empty view. " +
        result.error.issues[0].message,
    );
  const { state, view } = result.data;
  let budget = 400;
  function field(k: unknown): Value {
    check(typeof k === "string" && Object.hasOwn(state, k), "Unknown state field: " + String(k));
    return state[k];
  }
  function expression(e: unknown, repeat: boolean, depth = 0) {
    check(depth < 12 && --budget >= 0, "Expression too complex");
    if (typeof e === "string" && e.startsWith("$")) {
      if (repeat && (e === "$item" || e === "$index")) return;
      field(e.slice(1));
    } else if (Array.isArray(e)) {
      const [op, ...args] = tuple(e);
      check(
        Object.hasOwn(operators, op) && args.length === operators[op as keyof typeof operators],
        "Invalid expression: " + op,
      );
      args.forEach((a) => expression(a, repeat, depth + 1));
    } else check(scalar.safeParse(e).success, "Invalid literal");
  }
  function nodes(children: unknown, repeat = false, depth = 0): View[] {
    check(
      Array.isArray(children) && children.length && depth < 10,
      "Expected a non-empty list of views within depth limit",
    );
    return children.map((child): View => {
      check(--budget >= 0, "Too many components");
      const node = tuple(child);
      const [op, a, b, ...extra] = node;
      if (["row", "stack", "grid"].includes(op)) {
        const siblings =
          Array.isArray(a) && Array.isArray(a[0]) ? [...a, ...node.slice(2)] : node.slice(1);
        const contents = nodes(siblings, repeat, depth + 1);
        if (
          op === "row" &&
          repeat &&
          contents.some(
            ([kind, label, key]) => kind === "checkbox" && label === "$item" && key === "$item",
          )
        ) {
          return [op, contents.filter(([kind, label]) => kind !== "text" || label !== "$item")];
        }
        return [op, contents];
      }
      check(!extra.length || op === "button", "Too many arguments for " + op);
      switch (op) {
        case "repeat":
          check(!repeat && Array.isArray(field(a)), "Repeat needs a list and cannot nest");
          return [op, a, nodes(b, true, depth + 1)];
        case "when":
          expression(a, repeat);
          return [op, a, nodes(b, repeat, depth + 1)];
        case "heading":
        case "text":
          if (b !== undefined) {
            const joined = ["concat", a, b];
            expression(joined, repeat);
            return [op, joined];
          }
          expression(a, repeat);
          break;
        case "progress":
          expression(a, repeat);
          expression(b, repeat);
          break;
        case "input":
        case "checkbox": {
          const binding = Array.isArray(b) && b.length === 1 ? b[0] : b;
          if (op === "checkbox" && repeat && binding === "$item") {
            expression(a, repeat);
            return [op, a, binding];
          }
          check(
            typeof a === "string" &&
              a.trim() &&
              typeof field(binding) === (op === "input" ? "string" : "boolean"),
            "Invalid binding for " + op,
          );
          return [op, a, binding];
        }
        case "button": {
          expression(a, repeat);
          check(
            Array.isArray(b) && b.length > 0 && b.length <= 12,
            "Button needs a list of actions",
          );
          const actions = Array.isArray(b[0]) ? [...b, ...extra] : [b, ...extra];
          check(actions.length <= 12, "Too many actions");
          for (const action of actions) {
            const [kind, k, arg, ...rest] = tuple(action);
            const initial = field(k);
            check(
              !rest.length && (kind === "toggle" ? arg === undefined : arg !== undefined),
              "Invalid action arguments",
            );
            check(
              kind === "set" ||
                (kind === "increment" && typeof initial === "number") ||
                (kind === "toggle" && typeof initial === "boolean") ||
                (["append", "remove"].includes(kind) && Array.isArray(initial)),
              "Invalid action: " + kind,
            );
            if (arg !== undefined) expression(arg, repeat);
          }
          return [op, a, actions];
        }
        default:
          throw Error("Unknown component: " + op);
      }
      return node;
    });
  }
  return { ...result.data, view: nodes(view) };
}

export function install(input: unknown, previous?: State, checked: App["checked"] = {}): App {
  const definition = parseDefinition(input);
  const state = { ...definition.state };
  for (const [k, v] of Object.entries(previous ?? {})) {
    check(
      Object.hasOwn(state, k) && typeof v === typeof state[k] && value.safeParse(v).success,
      "Cannot remove or change the type of " + k,
    );
    state[k] = v;
  }
  return { definition, state, checked };
}
