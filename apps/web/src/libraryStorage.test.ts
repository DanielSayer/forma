import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { run } from "@forma/runtime";
import { edit } from "./revisions";
import { createApp, editApp, loadLibrary, saveLibrary, type Library } from "./library";
import { libraryKey } from "./libraryStorage";

const legacyKey = "forma.prototype.v1";
class FakeStorage {
  items = new Map<string, string>();
  failWrites = false;
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    if (this.failWrites) throw new DOMException("Quota exceeded", "QuotaExceededError");
    this.items.set(key, value);
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
}

let store: FakeStorage;
beforeEach(() => {
  store = new FakeStorage();
  vi.stubGlobal("localStorage", store);
});
afterEach(() => vi.unstubAllGlobals());

const tracker = {
  name: "Water",
  state: { glasses: 0 },
  collections: { drinks: { size: "number" } },
  view: [["text", "$glasses"]],
};

function savedLegacyApp() {
  const revision = edit({ app: null, version: 0 }, tracker);
  const app = run(revision.app!, [
    ["set", "glasses", 3],
    ["insert", "drinks", { size: 250 }],
  ]);

  const extended = { ...tracker, state: { glasses: 0, goal: 8 } };
  const next = edit({ ...revision, app }, extended);
  store.setItem(
    legacyKey,
    JSON.stringify({ format: 1, version: next.version, previous: next.previous, ...next.app }),
  );
  return next;
}

test("legacy app migrates with data and previous definition without touching the old key", () => {
  const legacy = savedLegacyApp();
  const original = store.getItem(legacyKey);
  const lib = loadLibrary();
  expect(lib.problem).toBeUndefined();
  expect(lib.active).toBe(lib.entries[0].id);
  expect(lib.entries[0]).toMatchObject({
    name: "Water",
    version: 2,
    previous: tracker,
    history: [{ version: 1, definition: tracker }],
    deleted: false,
  });
  expect(lib.entries[0].app.state).toEqual(legacy.app!.state);

  const saved = saveLibrary(lib, lib);
  expect(store.getItem(legacyKey)).toBe(original);
  const reloaded = loadLibrary();
  expect(reloaded.entries[0].app.state.drinks).toEqual(legacy.app!.state.drinks);
  expect(reloaded.snapshot).toBe(saved.snapshot);
});

test("library survives reload with edits and empty storage yields an empty library", () => {
  const empty = loadLibrary();
  expect(empty).toEqual({ entries: [], widgets: [], reminders: [], active: null });
  let lib = saveLibrary(empty, createApp(empty, tracker));
  const id = lib.active!;
  const next = editApp(lib, id, { ...tracker, view: [["text", "Edited"]] });
  lib = saveLibrary(lib, { ...next, reminders: [{ id, day: 2, minute: 600 }] });
  const reloaded = loadLibrary();
  expect(reloaded.entries[0]).toMatchObject({ id, version: 2, history: [{ version: 1 }] });
  expect(reloaded.entries[0].app.definition.view).toEqual([["text", "Edited"]]);
  expect(reloaded.reminders).toEqual([{ id, day: 2, minute: 600 }]);
});

test("a stale tab cannot overwrite a newer save", () => {
  const first = saveLibrary(loadLibrary(), createApp(loadLibrary(), tracker));
  const tabA = loadLibrary();
  const tabB = loadLibrary();
  saveLibrary(tabA, createApp(tabA, { ...tracker, name: "Second" }));
  expect(() => saveLibrary(tabB, createApp(tabB, tracker))).toThrow("another tab");
  expect(loadLibrary().entries.map((e) => e.name)).toEqual(["Water", "Second"]);
  expect(first.entries).toHaveLength(1);
});

test("a failed write keeps the previous snapshot", () => {
  const lib = saveLibrary(loadLibrary(), createApp(loadLibrary(), tracker));
  store.failWrites = true;
  expect(() => saveLibrary(lib, createApp(lib, tracker))).toThrow("couldn’t save");
  store.failWrites = false;
  expect(store.getItem(libraryKey)).toBe(lib.snapshot);
  expect(saveLibrary(lib, lib).snapshot).toBe(lib.snapshot);
});

test("an invalid library is rejected before it reaches storage", () => {
  const lib = saveLibrary(loadLibrary(), createApp(loadLibrary(), tracker));
  const broken: Library = { ...lib, active: "missing" };
  expect(() => saveLibrary(lib, broken)).toThrow();
  expect(store.getItem(libraryKey)).toBe(lib.snapshot);
});

test("malformed saves are reported and protected from overwrite", () => {
  store.setItem(libraryKey, '{"format":1,"entries":[{"id":');
  const lib = loadLibrary();
  expect(lib.problem).toContain("still stored");
  expect(() => saveLibrary(lib, createApp(lib, tracker))).toThrow("unreadable");
  expect(store.getItem(libraryKey)).toBe('{"format":1,"entries":[{"id":');

  store.items.clear();
  store.setItem(legacyKey, '{"definition":{"name":"Bad"}}');
  expect(loadLibrary().problem).toContain("still stored");
  expect(store.getItem(legacyKey)).toBe('{"definition":{"name":"Bad"}}');
});

test("a concurrent save during a failed write is never reverted", () => {
  const lib = saveLibrary(loadLibrary(), createApp(loadLibrary(), tracker));
  const newer = saveLibrary(lib, createApp(lib, tracker));
  store.setItem(libraryKey, lib.snapshot!);
  const write = store.setItem.bind(store);
  vi.spyOn(store, "setItem").mockImplementationOnce(() => {
    write(libraryKey, newer.snapshot!);
    throw Error("interrupted");
  });
  expect(() => saveLibrary(lib, lib)).toThrow();
  expect(loadLibrary().entries).toHaveLength(2);
});

test("migration refuses to shadow a newer Phase 1 save", () => {
  savedLegacyApp();
  const stale = loadLibrary();
  const latest = JSON.parse(store.getItem(legacyKey)!);
  latest.state.glasses = 8;
  store.setItem(legacyKey, JSON.stringify(latest));
  expect(() => saveLibrary(stale, stale)).toThrow("Reload");
  expect(loadLibrary().entries[0].app.state.glasses).toBe(8);
});
