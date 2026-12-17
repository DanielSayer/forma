import { expect, test } from "vitest";
import {
  openApp,
  parseDefinition,
  parseGeneratedDefinition,
  render,
  run,
  type App,
  type Control,
} from "./index";

const packing = {
  name: "Packing list",
  state: { items: [], draft: "" },
  view: [
    ["input", "Item", "draft"],
    [
      "repeat",
      "items",
      [
        ["text", "$item"],
        ["checkbox", "Packed", "$item"],
      ],
    ],
  ],
};
const withClear = {
  ...packing,
  view: [...packing.view, ["button", "Clear list", [["clear", "items"]]]],
};
const press = (app: App, label: string) => {
  const button = render(app).find((c) => c.kind === "button" && c.label === label)!;
  return run(app, button.actions!, button.scope);
};
const reload = (app: App) => {
  const saved = JSON.parse(JSON.stringify(app));
  return openApp(saved.definition, saved.state, saved.checked);
};

test("an edit adds a clear button that keeps existing items until pressed", () => {
  const before = openApp(packing, { items: ["Socks", "Charger"], draft: "" });
  const socks = render(before)[2];
  const ticked = run(before, socks.actions!, socks.scope);
  const edited = openApp(parseGeneratedDefinition(withClear), ticked.state, ticked.checked);
  expect(render(edited).map((c) => c.label)).toContain("Socks");

  const cleared = reload(press(edited, "Clear list"));
  expect(cleared.state.items).toEqual([]);
  expect(cleared.checked).toEqual({});
  expect(render(cleared).map((c) => c.label)).toEqual(["Item", "Clear list"]);
});

test("clearing records removes every row and later inserts still work", () => {
  const log = {
    name: "Log",
    state: {},
    collections: { entries: { note: "string" } },
    view: [
      ["button", "Add", [["insert", "entries", { note: "walk" }]]],
      ["button", "Clear", [["clear", "entries"]]],
      ["repeat", "entries", [["text", "$item.note"]]],
    ],
  };
  const filled = press(press(openApp(log), "Add"), "Add");
  expect(filled.state.entries).toHaveLength(2);
  const cleared = reload(press(filled, "Clear"));
  expect(cleared.state.entries).toEqual([]);
  expect((press(cleared, "Add").state.entries as unknown[]).length).toBe(1);
});

test.each([
  ["a numeric field", { ...packing, state: { n: 1 }, view: [["button", "x", [["clear", "n"]]]] }],
  ["a value", { ...packing, view: [["button", "x", [["clear", "items", ""]]]] }],
])("rejects clearing with %s", (_, definition) => {
  expect(() => parseGeneratedDefinition(definition)).toThrow();
});

test("generated output cannot set a list to text, while saved apps still open", () => {
  const broken = { ...packing, view: [["button", "Clear list", [["set", "items", ""]]]] };
  expect(() => parseGeneratedDefinition(broken)).toThrow("Use clear to empty items");
  expect(() =>
    parseGeneratedDefinition({ ...packing, view: [["button", "x", [["set", "draft", 1]]]] }),
  ).toThrow("Expected a string for draft");
  expect(render(openApp(parseDefinition(broken)))[0]).toMatchObject<Partial<Control>>({
    label: "Clear list",
  });
});

test("clear after recording text empties only the draft and keeps the new row through reload", () => {
  const definition = parseGeneratedDefinition({
    ...packing,
    view: [
      [
        "button",
        "Add",
        [
          ["append", "items", "$draft"],
          ["clear", "draft"],
        ],
      ],
      ...packing.view,
    ],
  });
  const app = reload(press(openApp(definition, { items: ["Tea"], draft: "Milk" }), "Add"));
  expect(app.state).toEqual({ items: ["Tea", "Milk"], draft: "" });
  expect(render(app).map((c) => c.label)).toContain("Milk");
});
