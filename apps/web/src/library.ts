import { openApp, reviseDefaults, type App, type Definition } from "@forma/runtime";
import { edit, undo, type Revision } from "./revisions";
import { historyLimit } from "./libraryStorage";

export { loadLibrary, saveLibrary } from "./libraryStorage";

export type Entry = {
  id: string;
  name: string;
  app: App;
  version: number;
  previous?: Definition;
  history: { version: number; definition: Definition }[];
  deleted: boolean;
  // State fields the household has changed. Absent for apps saved before tracking began.
  touched?: string[];
};
export type Widget = { id: string; size: "small" | "medium" | "large" };
export type Reminder = { id: string; day: number; minute: number; last?: string };
export type Library = {
  entries: Entry[];
  widgets: Widget[];
  reminders: Reminder[];
  active: string | null;
  snapshot?: string;
  legacySnapshot?: string;
  problem?: string;
};

function find(lib: Library, id: string): Entry {
  const entry = lib.entries.find((e) => e.id === id);
  if (!entry) throw Error("App not found");
  return entry;
}

function live(lib: Library, id: string): Entry {
  const entry = find(lib, id);
  if (entry.deleted) throw Error("Restore this app before changing it");
  return entry;
}

function replace(lib: Library, entry: Entry): Library {
  return { ...lib, entries: lib.entries.map((e) => (e.id === entry.id ? entry : e)) };
}

// Without a touched list every field counts as touched, so no live value is replaced.
function settle(entry: Entry, after: App): App {
  if (!entry.touched) return after;
  const state = reviseDefaults(entry.app.definition, after.definition, after.state, entry.touched);
  return openApp(after.definition, state, after.checked);
}

function revise(entry: Entry, next: Revision): Entry {
  const history = [
    ...entry.history,
    { version: entry.version, definition: entry.app.definition },
  ].slice(-historyLimit);
  const name = entry.name === entry.app.definition.name ? next.app!.definition.name : entry.name;
  return {
    ...entry,
    name,
    app: settle(entry, next.app!),
    version: next.version,
    previous: next.previous,
    history,
  };
}

export function createApp(lib: Library, definition: unknown): Library {
  const app = openApp(definition);
  const entry: Entry = {
    id: crypto.randomUUID(),
    name: app.definition.name,
    app,
    version: 1,
    history: [],
    deleted: false,
    touched: [],
  };
  return { ...lib, entries: [...lib.entries, entry], active: entry.id };
}

export function editApp(lib: Library, id: string, definition: unknown): Library {
  const entry = live(lib, id);
  return replace(lib, revise(entry, edit(entry, definition)));
}

export function undoApp(lib: Library, id: string): Library {
  const entry = live(lib, id);
  return replace(lib, revise(entry, undo(entry)));
}

export function rollback(lib: Library, id: string, version: number): Library {
  const entry = live(lib, id);
  const target = entry.history.find((h) => h.version === version);
  if (!target) throw Error("That version is no longer available");
  const restored = undo({ ...entry, previous: target.definition });
  return replace(lib, revise(entry, { ...restored, previous: entry.app.definition }));
}

export function renameApp(lib: Library, id: string, name: string): Library {
  const trimmed = name.trim();
  if (!trimmed) throw Error("Name cannot be empty");
  return replace(lib, { ...live(lib, id), name: trimmed });
}

export function duplicateApp(lib: Library, id: string): Library {
  const { name, app, touched } = live(lib, id);
  const copy: Entry = {
    id: crypto.randomUUID(),
    name: name + " copy",
    app: structuredClone(app),
    version: 1,
    history: [],
    deleted: false,
    touched,
  };
  return { ...lib, entries: [...lib.entries, copy] };
}

export function deleteApp(lib: Library, id: string): Library {
  const entry = live(lib, id);
  const next = replace(lib, { ...entry, deleted: true });
  const active =
    lib.active === id ? (next.entries.find((e) => !e.deleted)?.id ?? null) : lib.active;
  return {
    ...next,
    active,
    widgets: lib.widgets.filter((w) => w.id !== id),
    reminders: lib.reminders.filter((r) => r.id !== id),
  };
}

export function restoreApp(lib: Library, id: string): Library {
  const entry = find(lib, id);
  if (!entry.deleted) return lib;
  return replace(lib, { ...entry, deleted: false });
}
