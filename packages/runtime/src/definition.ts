import { dashboard, type Dashboard } from "./dashboard";
import { z } from "zod";
import {
  columnType,
  columnTypes,
  restoreRows,
  type Collections,
  type Columns,
  type Row,
  type Scalar,
} from "./records";
import { display, expandWhen, expressionDepth } from "./generated";

const scalar = z.union([z.string().max(2000), z.number(), z.boolean()]);
const value = z.union([scalar, z.array(scalar).max(200)]);
const identifier = z
  .string()
  .regex(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/)
  .refine((k) => !(k in Object.prototype));
// $item and $index name the current repeat entry, but columns are always read as $item.column.
const key = identifier.refine((k) => !["item", "index"].includes(k));
const column = identifier.refine((k) => k !== "id");
const base = z.strictObject({
  dashboard: dashboard.optional(),
  name: z.string().trim().min(1).max(80),
  state: z.record(key, value),
  view: z.array(z.unknown()).min(1),
  schedules: z
    .array(
      z.strictObject({
        everySeconds: z.number().int().min(1).max(86400),
        actions: z.array(z.unknown()).min(1).max(12),
      }),
    )
    .max(8)
    .optional(),
  collections: z
    .record(
      key,
      z
        .record(column, z.enum(columnTypes))
        .refine((c) => Object.keys(c).length >= 1 && Object.keys(c).length <= 20),
    )
    .refine((c) => Object.keys(c).length <= 10)
    .optional(),
});
export type Value = Scalar | Scalar[] | Row[];
export type State = Record<string, Value>;
export type Expr = string | number | boolean | [string, ...Expr[]];
export type Fields = Record<string, Expr>;
export type Action = [string, string, (Expr | Fields)?];
export type View = [string, ...unknown[]];
export type Definition = {
  dashboard?: Dashboard;
  name: string;
  state: State;
  view: View[];
  schedules?: { everySeconds: number; actions: Action[] }[];
  collections?: Collections;
};
export type App = { definition: Definition; state: State; checked: Record<string, number[]> };

const operators = {
  add: 2,
  sub: 2,
  mul: 2,
  div: 2,
  eq: 2,
  gt: 2,
  lt: 2,
  gte: 2,
  lte: 2,
  and: 2,
  or: 2,
  contains: 2,
  concat: 2,
  at: 2,
  not: 1,
  len: 1,
  if: 3,
  number: 1,
  daysBetween: 2,
  now: 0,
  today: 0,
};
const recordActions = ["insert", "update", "delete"];

// Other strings starting with "$", such as "$" or "$200", are literal text.
const referencePattern = /^\$(?:item\.)?[a-zA-Z]\w*$/;
export function isReference(e: unknown): e is string {
  return typeof e === "string" && referencePattern.test(e);
}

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
  return parse(input, false);
}
/**
 * Parses model output, also accepting else branches and state references embedded in labels.
 * The result is canonical, so saved definitions reopen through parseDefinition unchanged.
 */
export function parseGeneratedDefinition(input: unknown): Definition {
  // Nested tuples pass through the schema by reference. Keep repairs local to this installation.
  return parse(structuredClone(input), true);
}
function parse(input: unknown, generated: boolean): Definition {
  const result = base.safeParse(input);
  if (!result.success)
    throw Error(
      "Expected a name, simple state fields and a non-empty view. " +
        result.error.issues[0].message,
    );
  const { state, view, collections = {} } = result.data;
  for (const list of Object.keys(collections)) {
    const initial = state[list];
    check(
      initial === undefined || (Array.isArray(initial) && !initial.length),
      "Collection must start as an empty list: " + list,
    );
    state[list] = [];
  }
  let budget = 400;
  const label = (e: unknown) => (generated ? display(e) : e);
  function field(k: unknown): Value {
    check(typeof k === "string" && Object.hasOwn(state, k), "Unknown state field: " + String(k));
    return state[k];
  }
  function columnsOf(list: unknown): Columns | undefined {
    return typeof list === "string" && Object.hasOwn(collections, list)
      ? collections[list]
      : undefined;
  }
  function collection(list: unknown): Columns {
    const columns = columnsOf(list);
    check(columns, "Unknown collection: " + String(list));
    return columns;
  }
  function itemColumn(e: string, repeat?: string) {
    const columns = columnsOf(repeat);
    check(columns, e + " needs a repeat over a collection");
    const name = e.slice("$item.".length);
    const type = name === "id" ? "string" : columnType(columns, name);
    check(type, "Unknown record column: " + e);
    return type;
  }
  function fields(arg: unknown, columns: Columns, repeat?: string) {
    check(typeof arg === "object" && arg !== null && !Array.isArray(arg), "Expected column values");
    for (const [column, e] of Object.entries(arg)) {
      check(columnType(columns, column), "Unknown column: " + column);
      expression(e, repeat);
    }
  }
  function expression(e: unknown, repeat?: string, depth = 0) {
    check(depth < expressionDepth && --budget >= 0, "Expression too complex");
    if (isReference(e) && e.startsWith("$item.")) {
      itemColumn(e, repeat);
    } else if (isReference(e)) {
      check(!(e === "$item" && columnsOf(repeat)), "Use $item.column for records");
      if (repeat && (e === "$item" || e === "$index")) return;
      field(e.slice(1));
    } else if (Array.isArray(e)) {
      const [op, ...args] = tuple(e);
      if (isReference(op) && !args.length) {
        expression(op, repeat, depth + 1);
        return;
      }
      if (op === "sum") {
        check(
          args.length === 2 && columnType(collection(args[0]), args[1]) === "number",
          "Sum needs a collection and a number column",
        );
        return;
      }
      check(
        Object.hasOwn(operators, op) && args.length === operators[op as keyof typeof operators],
        "Invalid expression: " + op,
      );
      const numericComparison = generated && ["lt", "lte", "gt", "gte"].includes(op);
      args.forEach((arg, index) => {
        if (numericComparison && typeof arg === "string" && typeof state[arg] === "number")
          e[index + 1] = "$" + arg;
        expression(e[index + 1], repeat, depth + 1);
      });
    } else check(scalar.safeParse(e).success, "Invalid literal");
  }
  function validateActions(actions: unknown[], repeat?: string): asserts actions is Action[] {
    for (const action of actions) {
      const [kind, k, arg, ...rest] = tuple(action);
      check(!rest.length, "Invalid action arguments");
      if (kind === "clear") {
        const target = field(k);
        check(arg === undefined, "Clear takes no value");
        if (generated && typeof target === "string") {
          // Use the existing text reset so conversational controls retain their safety checks.
          const reset = tuple(action);
          reset[0] = "set";
          reset[2] = "";
          continue;
        }
        check(Array.isArray(target), "Clear needs a list");
        continue;
      }
      if (recordActions.includes(kind)) {
        const columns = collection(k);
        if (kind === "delete") check(arg === undefined, "Delete takes no values");
        else fields(arg, columns, repeat);
        check(kind === "insert" || repeat === k, kind + " needs a repeat over " + k);
        continue;
      }
      const initial = field(k);
      check(!columnsOf(k), "Use insert, update or delete for " + k);
      check(kind === "toggle" ? arg === undefined : arg !== undefined, "Invalid action arguments");
      check(
        kind === "set" ||
          (["increment", "decrement"].includes(kind) && typeof initial === "number") ||
          (kind === "toggle" && typeof initial === "boolean") ||
          (["append", "remove"].includes(kind) && Array.isArray(initial)),
        "Invalid action: " + kind,
      );
      if (generated && kind === "set" && !Array.isArray(arg) && !isReference(arg)) {
        // A literal of another type would fail when pressed, after the app was installed.
        check(!Array.isArray(initial), "Use clear to empty " + k + " or append to add an item");
        check(typeof arg === typeof initial, `Expected a ${typeof initial} for ${k}`);
      }
      if (arg !== undefined) expression(arg, repeat);
    }
  }
  function nodes(children: unknown, repeat?: string, depth = 0): View[] {
    check(
      Array.isArray(children) && children.length && depth < 10,
      "Expected a non-empty list of views within depth limit",
    );
    const expanded = generated ? children.flatMap(expandWhen) : children;
    return expanded.map((child): View => {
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
          return [op, a, nodes(b, a as string, depth + 1)];
        case "when":
        case "tone":
          expression(a, repeat);
          return [op, a, nodes(b, repeat, depth + 1)];
        case "heading":
        case "text": {
          const content = label(b === undefined ? a : ["concat", a, b]);
          expression(content, repeat);
          return [op, content];
        }
        case "progress":
          expression(a, repeat);
          expression(b, repeat);
          break;
        case "chart": {
          const columns = collection(a);
          check(Array.isArray(b) && b.length === 2, "Chart needs a label and a number column");
          const [label, amount] = b;
          check(
            (label === "id" || columnType(columns, label)) &&
              columnType(columns, amount) === "number",
            "Chart needs a label and a number column",
          );
          return [op, a, [label, amount]];
        }
        case "input":
        case "date":
        case "time":
        case "checkbox": {
          const binding = Array.isArray(b) && b.length === 1 ? b[0] : b;
          if (op === "checkbox" && typeof binding === "string" && binding.startsWith("$item.")) {
            expression(a, repeat);
            check(itemColumn(binding, repeat) === "boolean", "Checkbox needs a boolean column");
            return [op, a, binding];
          }
          if (op === "checkbox" && repeat && binding === "$item") {
            expression(a, repeat);
            return [op, a, binding];
          }
          check(
            typeof a === "string" &&
              a.trim() &&
              typeof field(binding) === (op === "checkbox" ? "boolean" : "string"),
            "Invalid binding for " + op,
          );
          return [op, a, binding];
        }
        case "button": {
          const caption = label(a);
          expression(caption, repeat);
          check(
            Array.isArray(b) && b.length > 0 && b.length <= 12,
            "Button needs a list of actions",
          );
          const actions = Array.isArray(b[0]) ? [...b, ...extra] : [b, ...extra];
          check(actions.length <= 12, "Too many actions");
          validateActions(actions, repeat);
          return [op, caption, actions];
        }
        default:
          throw Error("Unknown component: " + op);
      }
      return node;
    });
  }
  const { schedules, ...definition } = result.data;
  const parsed: Definition = { ...definition, view: nodes(view) };
  if (schedules?.length)
    parsed.schedules = schedules.map(({ everySeconds, actions }) => {
      validateActions(actions);
      return { everySeconds, actions };
    });
  return parsed;
}

export function install(input: unknown, previous?: State, checked: App["checked"] = {}): App {
  const definition = parseDefinition(input);
  const state = { ...definition.state };
  const collections = definition.collections ?? {};
  for (const [k, v] of Object.entries(previous ?? {})) {
    if (Object.hasOwn(collections, k)) {
      state[k] = restoreRows(v, collections[k], k);
      continue;
    }
    check(
      Object.hasOwn(state, k) && typeof v === typeof state[k] && value.safeParse(v).success,
      "Cannot remove or change the type of " + k,
    );
    state[k] = v;
  }
  return { definition, state, checked };
}
