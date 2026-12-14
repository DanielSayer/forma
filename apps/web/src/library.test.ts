import { expect, test } from "vitest";
import { run } from "@forma/runtime";
import {
  createApp,
  deleteApp,
  duplicateApp,
  editApp,
  renameApp,
  restoreApp,
  rollback,
  undoApp,
  type Library,
} from "./library";

const empty: Library = { entries: [], widgets: [], reminders: [], active: null };
const tracker = {
  name: "Water",
  state: { glasses: 0 },
  collections: { drinks: { size: "number" } },
  view: [["text", "$glasses"]],
};
const scores = { name: "Scores", state: { coral: 0 }, view: [["text", "$coral"]] };

const entry = (lib: Library, id: string) => lib.entries.find((e) => e.id === id)!;
const record = (lib: Library, id: string, size: number): Library => ({
  ...lib,
  entries: lib.entries.map((e) =>
    e.id === id ? { ...e, app: run(e.app, [["insert", "drinks", { size }]]) } : e,
  ),
});

test("createApp activates the new app and rejects invalid definitions", () => {
  const lib = createApp(createApp(empty, tracker), scores);
  expect(lib.entries.map((e) => e.name)).toEqual(["Water", "Scores"]);
  expect(lib.active).toBe(lib.entries[1].id);
  expect(() => createApp(lib, { name: "Broken" })).toThrow();
  expect(empty.entries).toEqual([]);
});

test("edits, undo and rename on one app leave other apps untouched", () => {
  let lib = createApp(createApp(empty, tracker), scores);
  const [water, game] = lib.entries.map((e) => e.id);
  const before = entry(lib, game);
  lib = editApp(lib, water, { ...tracker, view: [["text", "Edited"]] });
  lib = renameApp(lib, water, "  Hydration ");
  lib = undoApp(lib, water);
  expect(entry(lib, water)).toMatchObject({ name: "Hydration", version: 3 });
  expect(entry(lib, water).app.definition.view).toEqual(tracker.view);
  expect(entry(lib, game)).toBe(before);
});

test("history keeps the five latest versions and rollback preserves new records and columns", () => {
  let lib = createApp(empty, tracker);
  const id = lib.active!;
  for (let i = 1; i <= 6; i++) lib = editApp(lib, id, { ...tracker, view: [["text", `v${i}`]] });
  expect(entry(lib, id).history.map((h) => h.version)).toEqual([2, 3, 4, 5, 6]);
  expect(() => rollback(lib, id, 1)).toThrow("no longer available");

  lib = editApp(lib, id, {
    ...tracker,
    state: { glasses: 0, goal: 8 },
    collections: { drinks: { size: "number", note: "string" } },
  });
  lib = record(lib, id, 250);
  lib = rollback(lib, id, 3);
  const { app, version, previous } = entry(lib, id);
  expect(version).toBe(9);
  expect(app.definition.view).toEqual([["text", "v2"]]);
  expect(app.state.drinks).toEqual([{ id: expect.any(String), size: 250, note: "" }]);
  expect(app.state.goal).toBe(8);
  expect(previous?.collections?.drinks.note).toBe("string");
});

test("duplicates are independent copies", () => {
  let lib = createApp(empty, tracker);
  const original = lib.active!;
  lib = duplicateApp(record(lib, original, 100), original);
  const copy = lib.entries[1].id;
  expect(lib.active).toBe(original);
  lib = record(lib, copy, 500);
  expect(entry(lib, original).app.state.drinks).toHaveLength(1);
  expect(entry(lib, copy)).toMatchObject({ name: "Water copy", version: 1, history: [] });
  expect(entry(lib, copy).app.state.drinks).toHaveLength(2);
});

test("soft delete removes widgets and reminders, blocks changes and restores the app", () => {
  let lib = createApp(createApp(empty, tracker), scores);
  const [water, game] = lib.entries.map((e) => e.id);
  lib = {
    ...lib,
    widgets: [
      { id: water, size: "small" },
      { id: game, size: "large" },
    ],
    reminders: [{ id: water, day: 1, minute: 480 }],
  };
  lib = deleteApp(lib, game);
  expect(lib.active).toBe(water);
  expect(lib.widgets).toEqual([{ id: water, size: "small" }]);
  expect(() => editApp(lib, game, scores)).toThrow("Restore");
  lib = deleteApp(lib, water);
  expect(lib).toMatchObject({ active: null, widgets: [], reminders: [] });

  lib = restoreApp(lib, game);
  expect(entry(lib, game)).toMatchObject({ deleted: false, app: { definition: scores } });
  expect(lib.widgets).toEqual([]);
  expect(() => renameApp(lib, "missing", "x")).toThrow("not found");
});
