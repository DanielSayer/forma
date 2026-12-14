import { expect, test } from "vitest";
import { run } from "@forma/runtime";
import { edit, undo } from "./revisions";

const initial = edit(
  { app: null, version: 0 },
  {
    name: "Entries",
    state: { entries: [] },
    collections: { entries: { value: "number" } },
    view: [["text", ["len", "$entries"]]],
  },
);

test("empty collections keep their column types across edits", () => {
  const definition = initial.app!.definition;
  expect(() =>
    edit(initial, { ...definition, collections: { entries: { value: "string" } } }),
  ).toThrow();
  expect(() => edit(initial, { ...definition, collections: undefined })).toThrow();
});

test("undo retains user records and columns added by the edit", () => {
  const revision = edit(initial, {
    ...initial.app!.definition,
    collections: { entries: { value: "number", note: "string" } },
    view: [["text", ["sum", "entries", "value"]]],
  });
  const app = run(revision.app!, [["insert", "entries", { value: 2, note: "new" }]]);
  const restored = undo({ ...revision, app });
  expect(restored.app?.state.entries).toEqual(app.state.entries);
  expect(restored.app?.definition.view).toEqual(initial.app!.definition.view);
});
