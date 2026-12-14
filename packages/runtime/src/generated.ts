export const expressionDepth = 12;

// A preceding word character or "$" means the "$" belongs to other text, such as "US$Sarah".
const reference = /(?<![\w$])\$(item\.[a-zA-Z]\w*|[a-zA-Z]\w*)/g;

function interpolate(text: string): unknown {
  const parts: string[] = [];
  let last = 0;
  for (const match of text.matchAll(reference)) {
    if (parts.length >= expressionDepth) throw Error("Expression too complex");
    if (match.index > last) parts.push(text.slice(last, match.index));
    parts.push(match[0]);
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  if (parts.length <= 1) return text;
  return parts.slice(1).reduce<unknown>((joined, part) => ["concat", joined, part], parts[0]);
}

/** Interpolates the string literals whose value is displayed, leaving conditions untouched. */
export function display(e: unknown, depth = 0): unknown {
  if (depth >= expressionDepth) throw Error("Expression too complex");
  if (typeof e === "string") return interpolate(e);
  if (!Array.isArray(e)) return e;
  const [op, a, b, c] = e;
  if (op === "concat" && e.length === 3) return [op, display(a, depth + 1), display(b, depth + 1)];
  if (op === "if" && e.length === 4) return [op, a, display(b, depth + 1), display(c, depth + 1)];
  return e;
}

export function expandWhen(child: unknown): unknown[] {
  if (!Array.isArray(child) || child[0] !== "when") return [child];
  const [, condition, then, otherwise] = child;
  if (child.length === 3 && Array.isArray(then) && typeof then[0] === "string")
    return [["when", condition, [then]]];
  if (child.length !== 4) return [child];
  return [
    ["when", condition, then],
    ["when", ["not", condition], otherwise],
  ];
}
