import { expect, test } from "vitest";
import { render, run } from "@forma/runtime";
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

const list = {
  name: "Errands",
  state: { entries: [], draft: "" },
  view: [
    ["input", "Task", "draft"],
    [
      "button",
      "Add",
      [
        ["append", "entries", "$draft"],
        ["set", "draft", ""],
      ],
    ],
    ["repeat", "entries", [["text", "$item"]]],
  ],
};
const checklist = {
  ...list,
  collections: { todos: { task: "string", done: "boolean" } },
  view: [
    ["input", "Task", "draft"],
    [
      "button",
      "Add",
      [
        ["insert", "todos", { task: "$draft", done: false }],
        ["set", "draft", ""],
      ],
    ],
    [
      "repeat",
      "todos",
      [
        [
          "row",
          [
            ["checkbox", "$item.task", "$item.done"],
            ["button", "Remove", [["delete", "todos"]]],
          ],
        ],
      ],
    ],
  ],
};

test("a checklist edit keeps the original list, duplicates, selections and edits made before undo", () => {
  const before = edit({ app: null, version: 0 }, list);
  const live = run(before.app!, [
    ["append", "entries", "Tea"],
    ["append", "entries", "Tea"],
  ]);
  const revised = edit({ ...before, app: live }, checklist);
  let app = revised.app!;
  const press = (label: string, n = 0) => {
    const controls = render(app).flatMap((c) => c.children ?? [c]);
    const button = controls.filter((c) => c.label === label)[n];
    if (!button?.actions) throw Error("Missing " + label);
    app = run(app, button.actions, button.scope);
  };
  press("Tea", 1);
  press("Remove");
  expect(render(app).at(-1)?.children?.[0]).toMatchObject({ label: "Tea", checked: true });
  app = run(app, [["set", "draft", "Bread"]]);
  press("Add");
  const restored = undo({ ...revised, app }).app!;
  expect(render(restored).map((c) => c.label)).toEqual(["Task", "Add", "Tea", "Bread"]);
});

test("an unrelated empty collection cannot silently replace a populated list", () => {
  const before = edit({ app: null, version: 0 }, list);
  const live = run(before.app!, [["append", "entries", "Tea"]]);
  expect(() =>
    edit({ ...before, app: live }, { ...checklist, view: checklist.view.slice(2) }),
  ).toThrow(/list/i);
  expect(render(live).at(-1)?.label).toBe("Tea");
});
