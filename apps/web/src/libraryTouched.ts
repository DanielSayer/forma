import type { Entry, Library } from "./library";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function changedFields(before: Entry, after: Entry): string[] {
  const keys = new Set([...Object.keys(after.app.state), ...Object.keys(after.app.checked)]);
  return [...keys].filter(
    (key) =>
      !same(before.app.state[key], after.app.state[key]) ||
      !same(before.app.checked[key] ?? [], after.app.checked[key] ?? []),
  );
}

/**
 * Records which state fields the household changed so a later edit can tell an untouched
 * setting from data that happens to equal its default. Only changes between saves of the
 * same version count; edits, undo and rollback bump the version and change values themselves.
 */
export function noteTouched(current: Library, next: Library): Library {
  const entries = next.entries.map((entry) => {
    const before = current.entries.find((e) => e.id === entry.id);
    if (!before || !entry.touched || before.version !== entry.version) return entry;
    const added = changedFields(before, entry).filter((key) => !entry.touched!.includes(key));
    return added.length ? { ...entry, touched: [...entry.touched, ...added] } : entry;
  });
  return { ...next, entries };
}
