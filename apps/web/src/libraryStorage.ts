import { z } from "zod";
import { openApp, type Definition } from "@forma/runtime";

import type { Entry, Library } from "./library";
import { noteTouched } from "./libraryTouched";

const legacyKey = "forma.prototype.v1";
export const libraryKey = "forma.library.v1";
export const historyLimit = 5;

const definition = z.custom<Definition>((value) => typeof value === "object" && value !== null);
const storedEntry = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  version: z.number().int().min(0),
  previous: definition.optional(),
  history: z
    .array(z.strictObject({ version: z.number().int().min(0), definition }))
    .max(historyLimit),
  deleted: z.boolean(),
  touched: z.array(z.string()).optional(),
  definition,
  state: z.record(z.string(), z.unknown()),
  checked: z.record(z.string(), z.array(z.number())),
});
const stored = z.strictObject({
  format: z.literal(1),
  entries: z.array(storedEntry),
  widgets: z.array(z.strictObject({ id: z.string(), size: z.enum(["small", "medium", "large"]) })),
  reminders: z.array(
    z.strictObject({
      id: z.string(),
      day: z.number().int().min(0).max(6),
      minute: z.number().int().min(0).max(1439),
      last: z.string().optional(),
    }),
  ),
  active: z.string().nullable(),
});

const unreadable =
  "Forma couldn’t open your saved apps. Your data is still stored. Retry before starting over.";

function parse(raw: string): Library {
  const saved = stored.parse(JSON.parse(raw));
  const entries = saved.entries.map(({ definition, state, checked, ...entry }): Entry => ({
    ...entry,
    app: openApp(definition, state as Definition["state"], checked),
  }));
  const ids = new Set(entries.map((entry) => entry.id));
  if (ids.size !== entries.length) throw Error("Duplicate app id");
  if (saved.active !== null && !ids.has(saved.active)) throw Error("Unknown active app");
  return { ...saved, entries, snapshot: raw };
}

function serialize({ entries, widgets, reminders, active }: Library): string {
  return JSON.stringify({
    format: 1,
    entries: entries.map(({ app, ...entry }) => ({ ...entry, ...app })),
    widgets,
    reminders,
    active,
  });
}

function migrate(raw: string): Library {
  const saved = JSON.parse(raw);
  if (saved.format !== undefined && saved.format !== 1) throw Error("Unsupported save format");
  const app = openApp(saved.definition, saved.state, saved.checked);
  const version: number = saved.version ?? 1;
  const previous: Definition | undefined = saved.previous;
  const entry: Entry = {
    id: "legacy",
    name: app.definition.name,
    app,
    version,
    previous,
    history: previous ? [{ version: version - 1, definition: previous }] : [],
    deleted: false,
  };
  // No snapshot: the library key stays empty until the first save, so the legacy key is never touched.
  return { legacySnapshot: raw, entries: [entry], widgets: [], reminders: [], active: entry.id };
}

const empty = (): Library => ({ entries: [], widgets: [], reminders: [], active: null });

export function loadLibrary(): Library {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(libraryKey);
    if (raw !== null) return parse(raw);
    const legacy = localStorage.getItem(legacyKey);
    return legacy === null ? empty() : migrate(legacy);
  } catch {
    return { ...empty(), snapshot: raw ?? undefined, problem: unreadable };
  }
}

export function saveLibrary(current: Library, changed: Library): Library {
  if (current.problem) throw Error("Saved apps are unreadable. Retry loading before saving.");
  const before = localStorage.getItem(libraryKey);
  if (
    before !== (current.snapshot ?? null) ||
    (before === null && localStorage.getItem(legacyKey) !== (current.legacySnapshot ?? null))
  )
    throw Error("Your apps changed in another tab. Reload to see the latest data.");
  const next = noteTouched(current, changed);
  const snapshot = serialize(next);
  stored.parse(JSON.parse(snapshot));
  if (next.active !== null && !next.entries.some((e) => e.id === next.active && !e.deleted))
    throw Error("Unknown active app");
  try {
    localStorage.setItem(libraryKey, snapshot);
    if (localStorage.getItem(libraryKey) !== snapshot) throw Error("Save did not persist");
  } catch {
    // setItem is atomic. A compensating write could overwrite another tab.
    throw Error("Forma couldn’t save your apps. Free up browser storage and try again.");
  }
  return { ...next, snapshot, legacySnapshot: undefined, problem: undefined };
}
