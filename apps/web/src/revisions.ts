import { openApp, openEditedApp, type App, type Definition } from "@forma/runtime";

export type Revision = {
  app: App | null;
  version: number;
  previous?: Definition;
};

export function edit(current: Revision, input: unknown): Revision {
  const { app, version } = current;
  const next = app ? openEditedApp(app, input) : openApp(input);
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
