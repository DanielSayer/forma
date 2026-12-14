import { openApp, type App, type Definition } from "@forma/runtime";

export const storage = "forma.prototype.v1";
export type Revision = {
  app: App | null;
  version: number;
  previous?: Definition;
  problem?: string;
  snapshot?: string;
};

export function restore(): Revision {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(storage);
    if (raw === null) return { app: null, version: 0 };
    const saved = JSON.parse(raw);
    if (saved.format !== undefined && saved.format !== 1) throw Error("Unsupported save format");
    return {
      snapshot: raw,
      app: openApp(saved.definition, saved.state, saved.checked),
      version: saved.version ?? 1,
      previous: saved.previous,
    };
  } catch {
    return {
      app: null,
      version: 0,
      snapshot: raw ?? undefined,
      problem:
        "Forma couldn’t open your saved app. Your data is still stored. Retry before starting over.",
    };
  }
}

export function save(current: Revision, revision: Revision) {
  if (localStorage.getItem(storage) !== (current.snapshot ?? null))
    throw Error("This app changed in another tab. Reload to see the latest data.");
  if (!revision.app) {
    localStorage.removeItem(storage);
    return revision;
  }
  const { app, version, previous } = revision;
  const snapshot = JSON.stringify({ format: 1, version, previous, ...app });
  localStorage.setItem(storage, snapshot);
  return { ...revision, snapshot };
}

export function edit(current: Revision, input: unknown): Revision {
  const { app, version } = current;
  const next = openApp(input, app?.state, app?.checked);
  for (const [list, columns] of Object.entries(app?.definition.collections ?? {})) {
    const schema = next.definition.collections?.[list];
    if (!schema || Object.entries(columns).some(([key, type]) => schema[key] !== type))
      throw Error("Cannot remove or change existing columns in " + list);
  }
  return { app: next, version: version + 1, previous: app?.definition };
}

export function undo({ app, version, previous }: Revision): Revision {
  if (!app || !previous) throw Error("No previous definition");
  // Keep fields added by the edit so undo never discards values entered since.
  const definition = {
    ...previous,
    ...(app.definition.collections && { collections: app.definition.collections }),
    state: { ...app.definition.state, ...previous.state },
  };
  return { app: openApp(definition, app.state, app.checked), version: version + 1 };
}
