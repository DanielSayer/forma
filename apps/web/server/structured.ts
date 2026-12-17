import { z } from "zod";
import { zodTextFormat } from "openai/helpers/zod";

const scalar = z.union([z.string(), z.boolean(), z.number()]);
type Expression = z.infer<typeof scalar> | { op: string; args: Expression[] };
const expression: z.ZodType<Expression> = z.union([
  scalar,
  z.strictObject({
    op: z.enum([
      "add",
      "sub",
      "mul",
      "div",
      "eq",
      "gt",
      "lt",
      "gte",
      "lte",
      "and",
      "or",
      "contains",
      "concat",
      "at",
      "not",
      "len",
      "if",
      "sum",
      "number",
      "now",
      "today",
      "daysBetween",
    ]),
    get args() {
      return z.array(expression);
    },
  }),
]);
const key = z.string();
const values = z.array(z.strictObject({ column: z.string(), value: expression }));
const action = z.union([
  z.strictObject({ toggle: key }),
  z.strictObject({ clear: key }),
  z.strictObject({
    action: z.enum(["set", "increment", "decrement", "append", "remove"]),
    target: key,
    value: expression,
  }),
  z.strictObject({ record: z.enum(["insert", "update"]), list: key, values }),
  z.strictObject({ delete: key }),
]);
type Action = z.infer<typeof action>;
type Node =
  | { layout: string; children: Node[] }
  | { repeat: string; children: Node[] }
  | { when: Expression; children: Node[] }
  | { tone: Expression; children: Node[] }
  | { display: string; value: Expression }
  | { progress: Expression; max: Expression }
  | { button: Expression; actions: Action[] }
  | { control: string; label: string; field: string }
  | { chart: string; label: string; value: string };
const children = () => z.array(node);
const node: z.ZodType<Node> = z.union([
  z.strictObject({
    layout: z.enum(["row", "stack", "grid"]),
    get children() {
      return children();
    },
  }),
  z.strictObject({
    repeat: key,
    get children() {
      return children();
    },
  }),
  z.strictObject({
    when: expression,
    get children() {
      return children();
    },
  }),
  z.strictObject({
    tone: expression,
    get children() {
      return children();
    },
  }),
  z.strictObject({ display: z.enum(["text", "heading"]), value: expression }),
  z.strictObject({ progress: expression, max: expression }),
  z.strictObject({ button: expression, actions: z.array(action) }),
  z.strictObject({
    control: z.enum(["input", "checkbox", "date", "time"]),
    label: z.string(),
    field: key,
  }),
  z.strictObject({ chart: key, label: z.string(), value: z.string() }),
]);
const collection = z.strictObject({
  key,
  columns: z.array(
    z.strictObject({ name: z.string(), type: z.enum(["string", "number", "boolean"]) }),
  ),
});
const schedule = z.strictObject({
  everySeconds: z.number().int().min(1).max(86400),
  actions: z.array(action),
});
// Strict structured outputs require every property, so the requested schema always carries
// collections and schedules while decoding still accepts earlier responses without them.
const schema = z.strictObject({
  name: z.string(),
  state: z.array(z.strictObject({ key, value: z.union([scalar, z.array(scalar)]) })),
  collections: z.array(collection),
  schedules: z.array(schedule),
  view: z.array(node),
});
const response = schema.extend({
  collections: schema.shape.collections.optional(),
  schedules: schema.shape.schedules.optional(),
});
export const format = zodTextFormat(schema, "forma_app");
export const directions = `Compose a working app using only the schema. Return a complete definition. Use concise labels and no sample data unless requested. The title is automatic.
Use only the inputs the user needs. Derive results from existing values instead of asking the user to enter them. For a one-tap update, save the computed result before resetting its sources. Use today or now for automatic timestamps. Never require an extra date just to log something now.
State keys are unique simple identifiers starting with a letter, excluding item and index. Every referenced key must exist. Use literal keys for field, repeat, target, toggle, list, delete and chart. A dollar sign followed by a field name reads state, e.g. "$count". A lone "$" and prices like "$20" are literal text. All other strings are literals. Use concat for dynamic text. Expressions take two arguments except not, len and number (one), if (condition, then, else), now and today (none). sum takes a literal collection key and number column, e.g. sum("expenses","amount") without $. number converts text. now is an ISO timestamp, today is local YYYY-MM-DD and daysBetween(start,end) counts whole days between dates.
gt, lt, gte (at least) and lte (at most) compare numbers. Use gte or lte for inclusive thresholds such as reaching a goal. concat joins exactly two values; nest it for more parts. Show changing counts and totals as text with concat and give progress numeric value and max expressions. when shows its children only while its condition holds; for an alternative add a second when with the opposite condition. if only chooses between two values inside an expression. When reaching a limit should stop further changes, put the controls that change it inside a when with the opposite condition.
Use nonempty children and actions. Input binds text even for numeric entry. Convert with number on save. Guard number and daysBetween against blank inputs using if or when. Checkbox binds a boolean. Date and time controls bind text fields holding YYYY-MM-DD or HH:MM. Repeat iterates a flat list with $item and zero-based $index, no nested repeats. Inside a collection repeat, bind a checkbox field to "$item.booleanColumn" to edit it. To add checkmarks to an existing scalar list, keep its repeat and append actions. Inside the repeat use {"control":"checkbox","label":"$item","field":"$item"}. Never replace a live list with a new empty collection. Remove by index. For simple lists use append, repeat and len, retaining duplicates. Use {"clear":"key"} to empty a list, collection or text field. Never set a list to text. Actions run sequentially. Read input before clearing it.
For structured records such as entries, logs or history, declare a collection with typed columns. Its key becomes a list starting empty; do not also declare it in state. Each record gets an automatic text id, so never add an id column. Repeating a collection exposes "$item.column" and "$item.id". insert adds a record with a value for every column; record history by inserting. update changes the given columns and delete removes the record, both only inside a repeat of that collection where they target the current record. Charts plot a collection with a text label column and a number value column. Tone emphasises its children when the condition is true and shows them plainly otherwise.
For several screens use a text state field such as screen, when blocks comparing it and buttons that set it. Schedules repeat at intervals of everySeconds (1 to 86400 whole seconds) while the app is visible; use them for timers and periodic updates, and leave schedules empty otherwise. A timer requested to run by itself must be active immediately. Stop at its bound and show completion.
For edits the existing definition uses compact runtime tuples [operation,...arguments], a state map, a collections map of key to column types and schedules. Translate it into the response schema. Preserve all existing keys, collections, columns and types. Keep live data separate from configuration. Change the default of an untouched setting when asked to revise it. Preserve unrelated defaults. Never rely on resetting user-entered data by changing a default.`;

function expr(value: Expression): unknown {
  return typeof value === "object" ? [value.op, ...value.args.map(expr)] : value;
}
function unique<T>(entries: [string, T][], what: string) {
  const result = Object.fromEntries(entries);
  if (Object.keys(result).length !== entries.length) throw Error("Duplicate " + what);
  return result;
}
function act(a: Action): unknown[] {
  if ("clear" in a) return ["clear", a.clear];
  if ("toggle" in a) return ["toggle", a.toggle];
  if ("delete" in a) return ["delete", a.delete];
  if ("record" in a)
    return [
      a.record,
      a.list,
      unique(
        a.values.map((v) => [v.column, expr(v.value)]),
        "column value",
      ),
    ];
  return [a.action, a.target, expr(a.value)];
}
function compile(n: Node): unknown[] {
  if ("layout" in n) return [n.layout, n.children.map(compile)];
  if ("repeat" in n) return ["repeat", n.repeat, n.children.map(compile)];
  if ("when" in n) return ["when", expr(n.when), n.children.map(compile)];
  if ("tone" in n) return ["tone", expr(n.tone), n.children.map(compile)];
  if ("display" in n) return [n.display, expr(n.value)];
  if ("control" in n) return [n.control, n.label, n.field];
  if ("chart" in n) return ["chart", n.chart, [n.label, n.value]];
  if ("progress" in n) return ["progress", expr(n.progress), expr(n.max)];
  return ["button", expr(n.button), n.actions.map(act)];
}

export function decode(raw: string) {
  const { name, state, view, collections = [], schedules = [] } = response.parse(JSON.parse(raw));
  const fields = unique(
    state.map((s) => [s.key, s.value]),
    "state key",
  );
  const tables = unique(
    collections.map((c): [string, Record<string, string>] => {
      if (c.columns.some((col) => col.name === "id")) throw Error("Reserved column: id");
      const existing = fields[c.key];
      if (existing !== undefined && !(Array.isArray(existing) && !existing.length))
        throw Error("Collection conflicts with state: " + c.key);
      fields[c.key] = [];
      return [
        c.key,
        unique(
          c.columns.map((col) => [col.name, col.type]),
          "column",
        ),
      ];
    }),
    "collection",
  );
  return {
    name,
    state: fields,
    ...(collections.length ? { collections: tables } : {}),
    view: view.map(compile),
    ...(schedules.length
      ? { schedules: schedules.map((s) => ({ ...s, actions: s.actions.map(act) })) }
      : {}),
  };
}
