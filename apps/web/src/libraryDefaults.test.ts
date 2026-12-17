import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { run, type Action } from "@forma/runtime";
import { createApp, editApp, loadLibrary, saveLibrary, undoApp, type Library } from "./library";
import { libraryKey } from "./libraryStorage";

beforeEach(() => {
  const items = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
  });
});
afterEach(() => vi.unstubAllGlobals());

const water = (goal: number, glasses = 0) => ({
  name: "Water",
  state: { glasses, goal, days: ["Mon"] },
  view: [
    ["progress", "$glasses", "$goal"],
    ["button", "Add glass", [["increment", "glasses", 1]]],
  ],
});

const values = (lib: Library) => lib.entries[0].app.state;
const act = (lib: Library, actions: Action[]): Library =>
  saveLibrary(lib, {
    ...lib,
    entries: lib.entries.map((e) => ({ ...e, app: run(e.app, actions) })),
  });
const change = (lib: Library, definition: unknown) =>
  saveLibrary(lib, editApp(lib, lib.active!, definition));
const undo = (lib: Library) => saveLibrary(lib, undoApp(lib, lib.active!));

function started(): Library {
  const empty = loadLibrary();
  const lib = saveLibrary(empty, createApp(empty, water(8)));
  return act(lib, [["increment", "glasses", 3]]);
}

test("a revised default reaches an untouched setting and undo restores the old one", () => {
  let lib = change(started(), water(10));
  expect(values(lib)).toMatchObject({ glasses: 3, goal: 10 });
  expect(values(loadLibrary())).toMatchObject({ glasses: 3, goal: 10 });

  lib = undo(loadLibrary());
  expect(values(lib)).toMatchObject({ glasses: 3, goal: 8 });
  expect(values(loadLibrary())).toMatchObject({ glasses: 3, goal: 8 });
});

test("a counter that returned to its default keeps its value across reload", () => {
  let lib = act(started(), [["decrement", "glasses", 3]]);
  expect(values(lib).glasses).toBe(0);
  lib = change(loadLibrary(), water(8, 5));
  expect(values(lib).glasses).toBe(0);
  expect(values(loadLibrary()).glasses).toBe(0);
});

test("a setting the household changed is never replaced by a new default", () => {
  let lib = act(started(), [["set", "goal", 12]]);
  lib = act(lib, [["set", "goal", 8]]);
  lib = change(lib, { ...water(10), state: { glasses: 0, goal: 10, days: ["Mon", "Tue"] } });
  expect(values(lib)).toMatchObject({ glasses: 3, goal: 8, days: ["Mon", "Tue"] });
});

test("a value set after an edit survives undo", () => {
  let lib = change(started(), water(10));
  lib = act(lib, [["set", "goal", 9]]);
  lib = undo(lib);
  expect(values(lib)).toMatchObject({ glasses: 3, goal: 9 });
});

test("apps saved before fields were tracked keep every value on edit", () => {
  const lib = started();
  const saved = JSON.parse(localStorage.getItem(libraryKey)!);
  delete saved.entries[0].touched;
  localStorage.setItem(libraryKey, JSON.stringify(saved));
  const legacy = loadLibrary();
  expect(legacy.problem).toBeUndefined();
  expect(values(change(legacy, water(10)))).toMatchObject({ glasses: 3, goal: 8 });
});
