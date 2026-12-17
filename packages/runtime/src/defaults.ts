export type Shape = { state: Record<string, unknown>; collections?: Record<string, unknown> };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Applies defaults that a revised definition changed to fields nobody has touched.
 * A touched field keeps its value even when it matches the old default, so a counter
 * that returned to zero is never mistaken for an untouched setting. A value that
 * differs from the old default is always kept, whatever the touched list says.
 */
export function reviseDefaults<S extends Record<string, unknown>>(
  before: Shape,
  after: Shape,
  state: S,
  touched: Iterable<string>,
): S {
  const kept = new Set(touched);
  const lists = { ...before.collections, ...after.collections };
  const next: Record<string, unknown> = { ...state };
  for (const [key, value] of Object.entries(after.state)) {
    if (kept.has(key) || Object.hasOwn(lists, key) || !Object.hasOwn(before.state, key)) continue;
    const old = before.state[key];
    if (same(old, value) || !same(state[key], old) || typeof old !== typeof value) continue;
    next[key] = value;
  }
  return next as S;
}
