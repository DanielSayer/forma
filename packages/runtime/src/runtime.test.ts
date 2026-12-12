import { expect, test } from "vitest";
import { openApp, render, run } from "./index";

const definition = {
  name: "Test",
  state: { n: 1 },
  view: [
    ["text", "$n"],
    ["button", "More", [["increment", "n", 2]]],
  ],
};

test("editing behaviour preserves values and adds fields", () => {
  const initial = openApp(definition);
  const current = run(initial, render(initial)[1].actions!);
  const updated = openApp(
    {
      ...definition,
      state: { n: 0, limit: 3 },
      view: [["when", ["eq", "$n", "$limit"], [["heading", "Done"]]]],
    },
    current.state,
  );
  expect(render(updated)[0].label).toBe("Done");
  expect(() => openApp({ ...definition, state: { n: "" } }, current.state)).toThrow();
  expect(() => openApp(definition, updated.state)).toThrow();
});

test("repeat scopes actions by position even with duplicate values", () => {
  const app = openApp({
    name: "List",
    state: { entries: ["a", "b"], draft: "a" },
    view: [["repeat", "entries", [["button", "$item", [["remove", "entries", "$index"]]]]]],
  });
  const added = run(app, [
    ["append", "entries", "$draft"],
    ["set", "draft", ""],
  ]);
  const last = render(added)[2];
  expect(last.label).toBe("a");
  expect(run(added, last.actions!, last.scope).state).toEqual({ entries: ["a", "b"], draft: "" });
});

test("a failed action sequence leaves the app untouched", () => {
  const app = openApp(definition);
  expect(() =>
    run(app, [
      ["increment", "n", 1],
      ["set", "n", ["div", 1, 0]],
    ]),
  ).toThrow();
  expect(render(app)[0].label).toBe("1");
});

test.each([
  [["script", "alert(1)"]],
  [["button", "go", [["fetch", "n", "url"]]]],
  [["text", "$missing"]],
  [["text", "$index"]],
  [["input", "Name", "n"]],
  [["text", ["constructor", 1]]],
  [["when", false, [["text", "$unknown"]]]],
])("rejects invalid definitions including hidden nodes: %j", (node) => {
  expect(() => openApp({ ...definition, view: [node] })).toThrow();
});

test("accepts inline actions and extra siblings while validating each", () => {
  const input = {
    name: "Test",
    state: { list: [] as string[], draft: "abc" },
    view: [
      [
        "stack",
        [["button", "Add", ["append", "list", "$draft"], ["set", "draft", ""]]],
        ["repeat", "list", [["text", "$item"]]],
      ],
    ],
  };
  const app = openApp(input);
  const next = run(app, render(app)[0].children![0].actions!);
  expect(render(next)[0].children![1].label).toBe("abc");
  expect(next.state.draft).toBe("");
  expect(() =>
    openApp({ ...input, view: [["button", "Bad", ["toggle", "draft"], ["invalid", "draft"]]] }),
  ).toThrow();
});

test("binds a single wrapped input key without accepting an expression as a target", () => {
  const input = { name: "Entry", state: { draft: "" }, view: [["input", "Value", ["draft"]]] };
  expect(render(openApp(input))[0].field).toBe("draft");
  expect(() => openApp({ ...input, view: [["input", "Value", ["draft", "other"]]] })).toThrow();
});

test("a labelled text value updates when the list changes", () => {
  const app = openApp({
    name: "Count",
    state: { rows: [] },
    view: [["text", "Total: ", ["len", "$rows"]]],
  });
  expect(render(run(app, [["append", "rows", "abc"]]))[0].label).toBe("Total: 1");
  expect(() => openApp({ ...app.definition, view: [["text", "Total: ", "$missing"]] })).toThrow();
});
