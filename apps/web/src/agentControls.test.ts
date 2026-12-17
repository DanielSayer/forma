import { expect, test } from "vitest";
import { render, run, type Control } from "@forma/runtime";
import { createApp, type Entry, type Library } from "./library";
import { act, inspect, type InspectedControl } from "./agentControls";

const empty: Library = {
  entries: [],
  widgets: [],
  reminders: [],
  active: null,
};

function entryOf(definition: unknown): Entry {
  return createApp(empty, definition).entries[0]!;
}

function flat<T extends Control | InspectedControl>(nodes: T[]): T[] {
  return nodes.flatMap((n) => [
    n,
    ...("children" in n && n.children ? flat(n.children as T[]) : []),
  ]);
}

function texts(entry: Entry): string[] {
  return flat(inspect(entry).controls).flatMap((n) => ("text" in n ? [n.text] : []));
}

/** The id of the usable control with `label` inside the row whose text starts with `row`. */
function idIn(entry: Entry, label: string, row?: string): string {
  const groups = flat(inspect(entry).controls).filter(
    (n): n is Extract<InspectedControl, { children: unknown }> => "children" in n,
  );
  const scope = row
    ? groups.find((g) => g.children.some((c) => "text" in c && c.text.startsWith(row)))!.children
    : flat(inspect(entry).controls);
  const found = scope.find((c) => "id" in c && c.label === label);
  if (!found || !("id" in found)) throw Error("No control " + label);
  return found.id;
}

const players = ["sarah", "daniel"];
const scoreboard = {
  name: "Game night",
  state: { ...Object.fromEntries(players.map((p) => [p, 0])), goal: 10 },
  view: [
    ...players.map((p) => [
      "row",
      [
        ["text", ["concat", p[0]!.toUpperCase() + p.slice(1) + ": ", "$" + p]],
        ["when", ["lt", "$" + p, "$goal"], [["button", "+1", [["increment", p, 1]]]]],
        ["button", "+5", [["increment", p, 5]]],
      ],
    ]),
    ["button", "Reset", players.map((p) => ["set", p, 0])],
  ],
};

const shopping = {
  name: "Shopping",
  state: { items: [] as string[], draft: "", note: "" },
  view: [
    [
      "row",
      [
        ["input", "Item", "draft"],
        [
          "button",
          "Add",
          [
            ["append", "items", "$draft"],
            ["set", "draft", ""],
          ],
        ],
      ],
    ],
    [
      "repeat",
      "items",
      [
        [
          "row",
          [
            ["checkbox", "$item", "$item"],
            ["button", "Remove", [["remove", "items", "$index"]]],
          ],
        ],
      ],
    ],
    ["input", "Note", "note"],
  ],
};

const dog = {
  name: "Dog",
  state: { lastFed: "", vet: "", walked: false },
  collections: { meals: { food: "string", eaten: "boolean" } },
  view: [
    ["text", ["concat", "Last fed: ", "$lastFed"]],
    [
      "button",
      "Fed now",
      [
        ["set", "lastFed", ["now"]],
        ["insert", "meals", { food: "kibble" }],
      ],
    ],
    ["date", "Vet visit", "vet"],
    ["checkbox", "Walked", "walked"],
    [
      "repeat",
      "meals",
      [
        [
          "row",
          [
            ["checkbox", "$item.food", "$item.eaten"],
            ["button", "Delete", [["delete", "meals"]]],
          ],
        ],
      ],
    ],
  ],
};

test("inspect describes what is shown without state or definitions, and survives JSON", () => {
  const entry = entryOf(scoreboard);
  const inspection = inspect(entry);
  expect(JSON.parse(JSON.stringify(inspection))).toEqual(inspection);
  expect(texts(entry)).toEqual(["Sarah: 0", "Daniel: 0"]);
  const serialized = JSON.stringify(inspection);
  expect(serialized).not.toMatch(/increment|goal|definition|state/);
  expect(flat(inspection.controls)).toContainEqual({
    kind: "button",
    label: "Reset",
    available: false,
  });
});

test("repeated presses change one player like touching the button, and ids survive the change", () => {
  const entry = entryOf(scoreboard);
  const plus1 = idIn(entry, "+1", "Sarah");
  const once = act(entry, [{ control: plus1, value: "", times: 1 }]);
  expect(idIn(once, "+1", "Sarah")).toBe(plus1);

  const after = act(once, [
    { control: idIn(entry, "+5", "Daniel"), value: "", times: 1 },
    { control: plus1, value: "", times: 3 },
  ]);
  expect(texts(after)).toEqual(["Sarah: 4", "Daniel: 5"]);
  expect(after.version).toBe(entry.version);
  expect(after.app.definition).toEqual(entry.app.definition);
  expect(texts(entry)).toEqual(["Sarah: 0", "Daniel: 0"]);
});

test("a press that hides its button mid-plan fails the whole plan", () => {
  const entry = entryOf(scoreboard);
  const plan = [
    { control: idIn(entry, "+5", "Daniel"), value: "", times: 1 },
    { control: idIn(entry, "+1", "Sarah"), value: "", times: 12 },
  ];
  expect(() => act(entry, plan)).toThrow(/no longer shown/);
  expect(texts(entry)).toEqual(["Sarah: 0", "Daniel: 0"]);
});

test("typing into an input and pressing Add appends an item that can then be checked", () => {
  const entry = entryOf(shopping);
  const added = act(entry, [
    { control: idIn(entry, "Item"), value: "Milk", times: 1 },
    { control: idIn(entry, "Add"), value: "", times: 1 },
  ]);
  expect(added.app.state.items).toEqual(["Milk"]);
  const milk = flat(inspect(added).controls).find((n) => n.kind === "checkbox")!;
  expect(milk).toMatchObject({ label: "Milk", checked: false });
  expect(flat(inspect(added).controls)).toContainEqual({
    kind: "input",
    id: idIn(entry, "Item"),
    label: "Item",
    value: "",
  });

  const id = (milk as { id: string }).id;
  const checked = act(added, [{ control: id, value: "true", times: 1 }]);
  expect(flat(inspect(checked).controls)).toContainEqual({
    ...milk,
    checked: true,
  });
  // Asking for the state it already has changes nothing rather than toggling it back.
  expect(act(checked, [{ control: id, value: "true", times: 1 }]).app).toBe(checked.app);
});

test("an unrelated tool records a timestamped meal, a date, a flag and a record checkbox", () => {
  const entry = entryOf(dog);
  const fed = act(entry, [
    { control: idIn(entry, "Fed now"), value: "", times: 1 },
    { control: idIn(entry, "Vet visit"), value: "2027-01-05", times: 1 },
    { control: idIn(entry, "Walked"), value: "true", times: 1 },
  ]);
  expect(texts(fed)[0]).toMatch(/^Last fed: \d{4}-\d{2}-\d{2}T/);
  const nodes = flat(inspect(fed).controls);
  expect(nodes).toContainEqual(
    expect.objectContaining({
      kind: "date",
      label: "Vet visit",
      value: "2027-01-05",
    }),
  );
  expect(nodes).toContainEqual(
    expect.objectContaining({
      kind: "checkbox",
      label: "Walked",
      checked: true,
    }),
  );
  expect(nodes).toContainEqual({
    kind: "button",
    label: "Delete",
    available: false,
  });

  const meal = idIn(fed, "kibble");
  const eaten = act(fed, [{ control: meal, value: "true", times: 1 }]);
  expect(eaten.app.state.meals).toEqual([expect.objectContaining({ food: "kibble", eaten: true })]);
});

test("removing, deleting and resetting are refused even with a forged id", () => {
  const shop = act(entryOf(shopping), [
    { control: idIn(entryOf(shopping), "Item"), value: "Eggs", times: 1 },
    { control: idIn(entryOf(shopping), "Add"), value: "", times: 1 },
  ]);
  expect(flat(inspect(shop).controls)).toContainEqual({
    kind: "button",
    label: "Remove",
    available: false,
  });
  const orders = entryOf({
    name: "Orders",
    state: { orders: ["Tea"] },
    view: [["button", "Clear", [["clear", "orders"]]]],
  });
  expect(inspect(orders).controls).toContainEqual({
    kind: "button",
    label: "Clear",
    available: false,
  });
  expect(() => act(orders, [{ control: "Clear", value: "", times: 1 }])).toThrow();
  expect(orders.app.state.orders).toEqual(["Tea"]);
  const board = entryOf(scoreboard);
  for (const forged of ["bReset", "b0", "Remove"])
    expect(() => act(shop, [{ control: forged, value: "", times: 1 }])).toThrow(/not shown/);
  expect(() => act(board, [{ control: "Reset", value: "", times: 1 }])).toThrow();
});

test("a stale id from before the screen changed is rejected", () => {
  let entry = act(entryOf(shopping), [
    { control: idIn(entryOf(shopping), "Item"), value: "Tea", times: 1 },
    { control: idIn(entryOf(shopping), "Add"), value: "", times: 1 },
  ]);
  const tea = idIn(entry, "Tea");
  const remove = flat(render(entry.app)).find((c: Control) => c.label === "Remove")!;
  entry = { ...entry, app: run(entry.app, remove.actions!, remove.scope) };
  expect(() => act(entry, [{ control: tea, value: "true", times: 1 }])).toThrow(/not shown/);
});

test.each([
  [[], /No steps/],
  [[{ control: "+1", value: "", times: 0 }], /whole number/],
  [[{ control: "+1", value: "", times: 1.5 }], /whole number/],
  [[{ control: "+1", value: "5", times: 1 }], /empty value/],
  [[{ control: "+1", value: "", times: 101 }], /more than 100 presses/],
  [
    [
      { control: "+5", value: "", times: 1 },
      { control: "nope", value: "", times: 1 },
    ],
    /not shown/,
  ],
])("invalid plans throw without changing anything: %j", (steps, error) => {
  const entry = entryOf(scoreboard);
  const real = (id: string) => (id === "+1" || id === "+5" ? idIn(entry, id, "Sarah") : id);
  const plan = steps.map((s) => ({ ...s, control: real(s.control) }));
  expect(() => act(entry, plan)).toThrow(error);
  expect(texts(entry)).toEqual(["Sarah: 0", "Daniel: 0"]);
});

test("inputs reject badly formed values and repeated use", () => {
  const entry = entryOf(dog);
  const step = (label: string, value: string, times = 1) => [
    { control: idIn(entry, label), value, times },
  ];
  expect(() => act(entry, step("Vet visit", "2027-02-30"))).toThrow(/YYYY-MM-DD/);
  expect(() => act(entry, step("Walked", "yes"))).toThrow(/"true" or "false"/);
  expect(() => act(entry, step("Walked", "true", 2))).toThrow(/once per step/);
  const shop = entryOf(shopping);
  expect(() => act(shop, [{ control: idIn(shop, "Note"), value: "a\nb", times: 1 }])).toThrow(
    /one line/,
  );
});

test("inspect bounds long labels and large lists", () => {
  const entry = entryOf({
    name: "Big",
    state: {
      items: Array.from({ length: 200 }, (_, i) => "x".repeat(300) + i),
    },
    view: [
      [
        "repeat",
        "items",
        [
          [
            "row",
            [
              ["text", "$item"],
              ["text", "$item"],
            ],
          ],
        ],
      ],
    ],
  });
  const inspection = inspect(entry);
  expect(inspection.truncated).toBe(true);
  expect(JSON.stringify(inspection).length).toBeLessThan(150_000);
  expect(texts(entry).every((t) => t.length <= 200)).toBe(true);
});
