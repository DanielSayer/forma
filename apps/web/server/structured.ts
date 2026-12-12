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
      "and",
      "or",
      "contains",
      "concat",
      "at",
      "not",
      "len",
      "if",
    ]),
    get args() {
      return z.array(expression);
    },
  }),
]);
const key = z.string();
const action = z.union([
  z.strictObject({ toggle: key }),
  z.strictObject({
    action: z.enum(["set", "increment", "append", "remove"]),
    target: key,
    value: expression,
  }),
]);
type Node =
  | { layout: string; children: Node[] }
  | { repeat: string; children: Node[] }
  | { when: Expression; children: Node[] }
  | { display: string; value: Expression }
  | { progress: Expression; max: Expression }
  | { button: Expression; actions: z.infer<typeof action>[] }
  | { control: string; label: string; field: string };
const node: z.ZodType<Node> = z.union([
  z.strictObject({
    layout: z.enum(["row", "stack", "grid"]),
    get children() {
      return z.array(node);
    },
  }),
  z.strictObject({
    repeat: key,
    get children() {
      return z.array(node);
    },
  }),
  z.strictObject({
    when: expression,
    get children() {
      return z.array(node);
    },
  }),
  z.strictObject({ display: z.enum(["text", "heading"]), value: expression }),
  z.strictObject({ progress: expression, max: expression }),
  z.strictObject({ button: expression, actions: z.array(action) }),
  z.strictObject({ control: z.enum(["input", "checkbox"]), label: z.string(), field: key }),
]);
const schema = z.strictObject({
  name: z.string(),
  state: z.array(z.strictObject({ key, value: z.union([scalar, z.array(scalar)]) })),
  view: z.array(node),
});
export const format = zodTextFormat(schema, "forma_app");
export const directions = `Compose a working app using only the schema. Return a complete definition. Use concise labels and no sample data unless requested. The title is automatic.
State keys are unique simple identifiers starting with a letter, excluding item and index. Every referenced key must exist. Use literal keys for field, repeat, target and toggle. Values starting with $ read state, e.g. "$count". All other strings are literals. Use concat for dynamic text. Expressions take two arguments except not and len (one), if (condition, then, else).
Use nonempty children and actions. Input binds text. Checkbox binds a boolean. Repeat iterates a flat list with $item and zero-based $index, no nested repeats. Only inside repeat, a checkbox can have label and field "$item" to track per-row selection. Remove by index. Actions run sequentially. Read input before clearing it.
For edits the existing definition uses compact runtime tuples [operation,...arguments] and a state map. Translate it into the response schema. Preserve all existing keys and types. The runtime retains live values independently of defaults.`;

function expr(value: Expression): unknown {
  return typeof value === "object" ? [value.op, ...value.args.map(expr)] : value;
}
function compile(n: Node): unknown[] {
  if ("layout" in n) return [n.layout, n.children.map(compile)];
  if ("repeat" in n) return ["repeat", n.repeat, n.children.map(compile)];
  if ("when" in n) return ["when", expr(n.when), n.children.map(compile)];
  if ("display" in n) return [n.display, expr(n.value)];
  if ("control" in n) return [n.control, n.label, n.field];
  if ("progress" in n) return ["progress", expr(n.progress), expr(n.max)];
  return [
    "button",
    expr(n.button),
    n.actions.map((a) =>
      "toggle" in a ? ["toggle", a.toggle] : [a.action, a.target, expr(a.value)],
    ),
  ];
}

export function decode(raw: string) {
  const { name, state, view } = schema.parse(JSON.parse(raw));
  const fields = Object.fromEntries(state.map((s) => [s.key, s.value]));
  if (Object.keys(fields).length !== state.length) throw Error("Duplicate state key");
  return { name, state: fields, view: view.map(compile) };
}
