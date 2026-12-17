import { afterEach, expect, test, vi } from "vitest";
import { openApp, parseDefinition, render, run, type App, type Control } from "./index";

const expenses = {
  name: "Expenses",
  state: { draftName: "", draftAmount: "" },
  collections: { expenses: { name: "string", amount: "number", paid: "boolean" } },
  view: [
    ["input", "Name", "draftName"],
    ["input", "Amount", "draftAmount"],
    [
      "button",
      "Add",
      [
        ["insert", "expenses", { name: "$draftName", amount: ["number", "$draftAmount"] }],
        ["set", "draftName", ""],
        ["set", "draftAmount", ""],
      ],
    ],
    ["text", "Total: ", ["sum", "expenses", "amount"]],
    ["chart", "expenses", ["name", "amount"]],
    [
      "repeat",
      "expenses",
      [
        [
          "row",
          ["checkbox", "$item.name", "$item.paid"],
          ["button", "Double", [["update", "expenses", { amount: ["mul", "$item.amount", 2] }]]],
          ["button", "Delete", [["delete", "expenses"]]],
        ],
      ],
    ],
  ],
};

function add(app: App, name: string, amount: string) {
  const typed = openApp(app.definition, { ...app.state, draftName: name, draftAmount: amount });
  return run(typed, render(typed)[2].actions!);
}
function rows(app: App) {
  return render(app).slice(5) as (Control & { children: Control[] })[];
}

afterEach(() => vi.useRealTimers());

test("records support insert, totals, charts, row updates and deletion", () => {
  let app = add(add(add(openApp(expenses), "Rent", "900"), "Food", "40.5"), "Rent", "100");
  expect(app.state.draftAmount).toBe("");
  expect(render(app)[3].label).toBe("Total: 1040.5");
  expect(render(app)[4].chart).toEqual([
    { label: "Rent", value: 1000 },
    { label: "Food", value: 40.5 },
  ]);

  const [, food] = rows(app);
  const double = food.children[1];
  app = run(app, double.actions!, double.scope);
  const paid = rows(app)[1].children[0];
  expect(paid).toMatchObject({ label: "Food", checked: false });
  app = run(app, paid.actions!, paid.scope);
  expect(rows(app)[1].children[0].checked).toBe(true);

  const rentId = (app.state.expenses as { id: string }[])[0].id;
  const remove = rows(app)[0].children[2];
  app = run(app, remove.actions!, remove.scope);
  expect(app.state.expenses).toEqual([
    expect.objectContaining({ name: "Food", amount: 81, paid: true }),
    expect.objectContaining({ name: "Rent", amount: 100, paid: false }),
  ]);
  expect((app.state.expenses as { id: string }[]).map((r) => r.id)).not.toContain(rentId);
});

test("a failed insert leaves earlier actions in the sequence unapplied", () => {
  const app = add(openApp(expenses), "Rent", "900");
  const typed = openApp(app.definition, { ...app.state, draftName: "Bad", draftAmount: "abc" });
  expect(() => run(typed, render(typed)[2].actions!)).toThrow();
  expect(typed.state.draftName).toBe("Bad");
  expect(typed.state.expenses).toHaveLength(1);
});

test("updates and deletes follow record ids rather than positions", () => {
  const app = add(add(openApp(expenses), "A", "1"), "B", "2");
  const staleDelete = rows(app)[1].children[2];
  const withoutA = run(app, rows(app)[0].children[2].actions!, rows(app)[0].children[2].scope);
  const withoutB = run(withoutA, staleDelete.actions!, staleDelete.scope);
  expect(withoutB.state.expenses).toEqual([]);
  expect(() => run(withoutB, staleDelete.actions!, staleDelete.scope)).toThrow("no longer exists");
});

test("saved records survive reload and column additions but not removals or type changes", () => {
  const app = add(openApp(expenses), "Rent", "900");
  const saved = JSON.parse(JSON.stringify(app));
  const columns = expenses.collections.expenses;
  const widened = openApp(
    { ...expenses, collections: { expenses: { ...columns, note: "string" } } },
    saved.state,
  );
  expect(widened.state.expenses).toEqual([{ ...saved.state.expenses[0], note: "" }]);
  expect(render(openApp(saved.definition, saved.state))[3].label).toBe("Total: 900");

  const { paid: _, ...narrowed } = columns;
  const narrowedApp = { ...expenses, collections: { expenses: narrowed }, view: [["text", "x"]] };
  expect(() => openApp(narrowedApp, saved.state)).toThrow("Cannot remove column");
  expect(() =>
    openApp(
      { ...expenses, collections: { expenses: { ...columns, amount: "string" } } },
      saved.state,
    ),
  ).toThrow();
  const { collections: __, ...plain } = expenses;
  expect(() =>
    openApp(
      { ...plain, state: { ...plain.state, expenses: [] }, view: [["text", "x"]] },
      saved.state,
    ),
  ).toThrow();
});

test("a habit log records history from a repeated record", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 2, 10, 9, 30));
  const app = openApp({
    name: "Habits",
    state: { draft: "" },
    collections: { habits: { name: "string" }, log: { habit: "string", day: "string" } },
    view: [
      ["button", "Add", [["insert", "habits", { name: "$draft" }]]],
      [
        "repeat",
        "habits",
        [["button", "$item.name", [["insert", "log", { habit: "$item.name", day: ["today"] }]]]],
      ],
      ["text", "Logged: ", ["len", "$log"]],
    ],
  });
  const withHabit = run(openApp(app.definition, { ...app.state, draft: "Walk" }), [
    ["insert", "habits", { name: "$draft" }],
  ]);
  const done = render(withHabit)[1];
  const logged = run(withHabit, done.actions!, done.scope);
  expect(logged.state.log).toEqual([{ id: expect.any(String), habit: "Walk", day: "2026-03-10" }]);
  expect(render(logged)[2].label).toBe("Logged: 1");
});

test("dates count calendar days and expose the current time", () => {
  vi.useFakeTimers();
  const now = new Date(2026, 11, 14, 23, 45);
  vi.setSystemTime(now);
  const app = openApp({
    name: "Dates",
    state: { due: "2027-01-01", at: "09:00", started: "2026-12-12T08:00:00" },
    view: [
      ["date", "Due", "due"],
      ["time", "At", "at"],
      ["text", ["daysBetween", ["today"], "$due"]],
      ["text", ["daysBetween", "$started", ["now"]]],
      ["text", ["now"]],
    ],
  });
  const [due, at, left, since, stamp] = render(app);
  expect(due).toMatchObject({ kind: "date", label: "Due", field: "due" });
  expect(at).toMatchObject({ kind: "time", field: "at" });
  expect(left.label).toBe("18");
  expect(since.label).toBe("2");
  expect(stamp.label).toBe(now.toISOString());
  expect(() =>
    openApp({ ...app.definition, state: { ...app.state, due: "2027-13-01" } }),
  ).toThrow();
  expect(() =>
    openApp({ ...app.definition, state: { ...app.state, due: "2027-02-30" } }),
  ).toThrow();
  expect(() => openApp({ ...app.definition, state: { ...app.state, due: 3 } })).toThrow();
});

test("tone wraps children only while its condition holds", () => {
  const app = openApp({
    name: "Budget",
    state: { spent: 5, limit: 10 },
    view: [["tone", ["gt", "$spent", "$limit"], [["text", "Over"]]]],
  });
  expect(render(app)).toEqual([{ kind: "text", label: "Over" }]);
  expect(render(run(app, [["set", "spent", 20]]))).toEqual([
    { kind: "tone", children: [{ kind: "text", label: "Over" }] },
  ]);
});

test("a view field switches between screens", () => {
  const app = openApp({
    name: "Tabs",
    state: { view: "list" },
    view: [
      ["button", "Stats", [["set", "view", "stats"]]],
      ["when", ["eq", "$view", "list"], [["text", "List"]]],
      ["when", ["eq", "$view", "stats"], [["text", "Stats"]]],
    ],
  });
  expect(render(app)[1].label).toBe("List");
  const next = run(app, render(app)[0].actions!);
  expect(render(next).map((c) => c.label)).toEqual(["Stats", "Stats"]);
});

test("parseDefinition adds empty collection state and leaves old definitions unchanged", () => {
  expect(parseDefinition(expenses).state.expenses).toEqual([]);
  const old = { name: "Old", state: { n: 1 }, view: [["text", "$n"]] };
  expect(parseDefinition(old)).toEqual(old);
});

const base = { name: "Bad", state: { s: "", n: 0 }, collections: expenses.collections };
test.each([
  ["update outside its repeat", [["button", "x", [["update", "expenses", { amount: 1 }]]]]],
  ["delete with values", [["repeat", "expenses", [["button", "x", ["delete", "expenses", 1]]]]]],
  ["unknown column", [["button", "x", [["insert", "expenses", { cost: 1 }]]]]],
  ["record field outside a collection", [["text", "$item.name"]]],
  ["whole record as text", [["repeat", "expenses", [["text", "$item"]]]]],
  ["missing record column", [["repeat", "expenses", [["text", "$item.cost"]]]]],
  ["append to a collection", [["button", "x", [["append", "expenses", "$s"]]]]],
  ["sum of text", [["text", ["sum", "expenses", "name"]]]],
  ["chart of text", [["chart", "expenses", ["amount", "name"]]]],
  ["checkbox on text column", [["repeat", "expenses", [["checkbox", "x", "$item.name"]]]]],
  ["date bound to a number", [["date", "When", "n"]]],
  ["prototype column", [["text", ["sum", "expenses", "constructor"]]]],
])("rejects %s", (_, view) => {
  expect(() => openApp({ ...base, view })).toThrow();
});

test("rejects collections that start with data or reserve the id column", () => {
  const view = [["text", "x"]];
  expect(() => openApp({ ...base, state: { expenses: ["a"] }, view })).toThrow();
  expect(() => openApp({ ...base, collections: { e: { id: "string" } }, view })).toThrow();
});

test("a shopping list can name its text column item and tick records off across reloads", () => {
  const shopping = {
    name: "Shopping",
    state: { entry: "" },
    collections: { shopping: { item: "string", bought: "boolean" } },
    view: [
      ["input", "Item", "entry"],
      [
        "button",
        "Add",
        [
          ["insert", "shopping", { item: "$entry", bought: false }],
          ["set", "entry", ""],
        ],
      ],
      [
        "repeat",
        "shopping",
        [
          [
            "row",
            [
              ["text", "$item.item"],
              ["checkbox", "Bought", "$item.bought"],
            ],
          ],
        ],
      ],
    ],
  };
  const add = (app: App, entry: string) => {
    const typed = openApp(app.definition, { ...app.state, entry });
    return run(typed, render(typed)[1].actions!);
  };
  const app = add(add(openApp(shopping), "Milk"), "Eggs");
  const milk = (render(app)[2] as Control & { children: Control[] }).children[1];
  const ticked = run(app, milk.actions!, milk.scope);
  const reloaded = openApp(shopping, JSON.parse(JSON.stringify(ticked.state)));
  const shown = render(reloaded)
    .slice(2)
    .map(({ children }) => [children![0].label, children![1].checked]);
  expect(shown).toEqual([
    ["Milk", true],
    ["Eggs", false],
  ]);
  expect(() => openApp({ ...shopping, state: { entry: "", item: "" } })).toThrow();
});
