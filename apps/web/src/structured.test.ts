import { describe, expect, test } from "vitest";
import { openApp, render, run } from "@forma/runtime";
import { decode, format } from "../server/structured";

const op = (name: string, ...args: unknown[]) => ({ op: name, args });
const tracker = {
  name: "Habits",
  state: [
    { key: "screen", value: "log" },
    { key: "day", value: "" },
    { key: "at", value: "" },
    { key: "seconds", value: 0 },
  ],
  collections: [
    {
      key: "entries",
      columns: [
        { name: "day", type: "string" },
        { name: "minutes", type: "number" },
        { name: "done", type: "boolean" },
      ],
    },
  ],
  schedules: [
    { everySeconds: 60, actions: [{ action: "increment", target: "seconds", value: 60 }] },
  ],
  view: [
    { button: "Stats", actions: [{ action: "set", target: "screen", value: "stats" }] },
    {
      when: op("eq", "$screen", "log"),
      children: [
        { control: "date", label: "Day", field: "day" },
        { control: "time", label: "At", field: "at" },
        {
          button: "Add",
          actions: [
            {
              record: "insert",
              list: "entries",
              values: [
                { column: "day", value: op("if", op("eq", "$day", ""), op("today"), "$day") },
                { column: "minutes", value: op("number", "30") },
                { column: "done", value: false },
              ],
            },
          ],
        },
        {
          repeat: "entries",
          children: [
            {
              tone: "$item.done",
              children: [{ display: "text", value: op("daysBetween", "$item.day", op("today")) }],
            },
            {
              button: "Done",
              actions: [
                { record: "update", list: "entries", values: [{ column: "done", value: true }] },
              ],
            },
            { button: "Delete", actions: [{ delete: "entries" }] },
          ],
        },
      ],
    },
    {
      when: op("eq", "$screen", "stats"),
      children: [
        { display: "heading", value: op("sum", "entries", "minutes") },
        { display: "text", value: op("now") },
        { chart: "entries", label: "day", value: "minutes" },
      ],
    },
  ],
};
const decodeWith = (changes: object) => () => decode(JSON.stringify({ ...tracker, ...changes }));

test("a structured response produces editable records, totals and a scheduled action", () => {
  let app = openApp(decode(JSON.stringify(tracker)));
  function press(label: string) {
    const button = render(app).find((control) => control.label === label);
    if (!button?.actions) throw Error("Missing button " + label);
    app = run(app, button.actions, button.scope);
  }
  press("Add");
  press("Done");
  expect(render(app).some((control) => control.kind === "tone")).toBe(true);
  press("Delete");
  expect(app.state.entries).toEqual([]);
  press("Add");
  press("Stats");
  expect(render(app)).toContainEqual(expect.objectContaining({ kind: "heading", label: "30" }));
  expect(render(app).find((control) => control.kind === "chart")?.chart).toMatchObject([
    { value: 30 },
  ]);
  app = run(app, app.definition.schedules![0].actions);
  expect(app.state.seconds).toBe(60);
});

test("legacy responses without collections or schedules decode to the previous shape", () => {
  const legacy = {
    name: "Count",
    state: [{ key: "n", value: 0 }],
    view: [{ button: "Add", actions: [{ action: "increment", target: "n", value: 1 }] }],
  };
  expect(decode(JSON.stringify(legacy))).toEqual({
    name: "Count",
    state: { n: 0 },
    view: [["button", "Add", [["increment", "n", 1]]]],
  });
  expect(decode(JSON.stringify({ ...legacy, collections: [], schedules: [] }))).toEqual(
    decode(JSON.stringify(legacy)),
  );
});

test("a collection may restate its empty list in state but not reuse a populated field", () => {
  const empty = { key: "entries", value: [] };
  expect(decodeWith({ state: [...tracker.state, empty] })().state.entries).toEqual([]);
  expect(decodeWith({ state: [...tracker.state, { key: "entries", value: ["a"] }] })).toThrow(
    "conflicts",
  );
  expect(decodeWith({ state: [...tracker.state, { key: "entries", value: 0 }] })).toThrow(
    "conflicts",
  );
});

describe("rejects definitions the runtime contract cannot represent", () => {
  const columns = tracker.collections[0].columns;
  test.each([
    [
      "an id column",
      { collections: [{ key: "entries", columns: [{ name: "id", type: "string" }] }] },
      "id",
    ],
    [
      "a duplicate column",
      { collections: [{ key: "entries", columns: [...columns, columns[0]] }] },
      "Duplicate column",
    ],
    [
      "a duplicate collection",
      { collections: [...tracker.collections, ...tracker.collections] },
      "Duplicate collection",
    ],
    [
      "an unknown column type",
      { collections: [{ key: "entries", columns: [{ name: "at", type: "date" }] }] },
      "",
    ],
    ["a fractional interval", { schedules: [{ everySeconds: 1.5, actions: [] }] }, ""],
    ["a zero interval", { schedules: [{ everySeconds: 0, actions: [] }] }, ""],
    ["an interval over a day", { schedules: [{ everySeconds: 86401, actions: [] }] }, ""],
    [
      "a repeated column value",
      {
        view: [
          {
            button: "Add",
            actions: [
              {
                record: "insert",
                list: "entries",
                values: [
                  { column: "day", value: "a" },
                  { column: "day", value: "b" },
                ],
              },
            ],
          },
        ],
      },
      "Duplicate column value",
    ],
  ])("%s", (_, changes, message) => {
    expect(decodeWith(changes)).toThrow(message);
  });
});

test("the OpenAI schema satisfies strict structured output rules", () => {
  const objects: Record<string, unknown>[] = [];
  (function visit(value: unknown) {
    if (!value || typeof value !== "object") return;
    const record = value as Record<string, unknown>;
    if (record.type === "object") objects.push(record);
    Object.values(record).forEach(visit);
  })(format.schema);
  expect(format.strict).toBe(true);
  expect(objects.length).toBeGreaterThan(10);
  for (const object of objects) {
    expect(object.additionalProperties).toBe(false);
    expect([...(object.required as string[])].sort()).toEqual(
      Object.keys(object.properties as object).sort(),
    );
  }
  expect(JSON.stringify(format.schema)).toContain('"maximum":86400');
});

describe("inclusive numeric thresholds", () => {
  const goal = {
    name: "Goal",
    state: [
      { key: "count", value: 0 },
      { key: "goal", value: 3 },
      { key: "amount", value: "" },
    ],
    collections: [],
    schedules: [],
    view: [
      { display: "heading", value: op("concat", op("concat", "$count", " / "), "$goal") },
      { progress: "$count", max: "$goal" },
      { when: op("lte", "$count", 0), children: [{ display: "text", value: "Nothing yet" }] },
      { when: op("gte", "$count", "$goal"), children: [{ display: "text", value: "Reached" }] },
      {
        when: op("lt", "$count", "$goal"),
        children: [
          { button: "Add", actions: [{ action: "increment", target: "count", value: 1 }] },
          { control: "input", label: "Amount", field: "amount" },
          {
            button: "Log",
            actions: [
              { action: "increment", target: "count", value: op("number", "$amount") },
              { action: "set", target: "amount", value: "" },
            ],
          },
        ],
      },
    ],
  };
  const open = () => openApp(decode(JSON.stringify(goal)));
  const labels = (app: ReturnType<typeof open>) => render(app).map((control) => control.label);
  const press = (app: ReturnType<typeof open>, label: string) => {
    const button = render(app).find((control) => control.label === label);
    if (!button?.actions) throw Error("Missing button " + label);
    return run(app, button.actions, button.scope);
  };

  test("a goal shows its running total and stops accepting changes once reached exactly", () => {
    let app = open();
    expect(labels(app)).toEqual(expect.arrayContaining(["0 / 3", "Nothing yet", "Add"]));
    expect(render(app)).toContainEqual(expect.objectContaining({ progress: [0, 3] }));
    app = press(press(app, "Add"), "Add");
    expect(labels(app)).not.toContain("Nothing yet");
    expect(labels(app)).not.toContain("Reached");
    app = press(app, "Add");
    expect(labels(app)).toContain("3 / 3");
    expect(labels(app)).toContain("Reached");
    expect(labels(app)).not.toContain("Add");
    expect(labels(app)).not.toContain("Log");
  });

  test("overshooting the goal still counts as reached", () => {
    let app = run(open(), [["set", "amount", "5"]]);
    app = press(app, "Log");
    expect(app.state).toMatchObject({ count: 5, amount: "" });
    expect(labels(app)).toEqual(expect.arrayContaining(["5 / 3", "Reached"]));
  });

  test("invalid numeric input is rejected without changing the total", () => {
    for (const amount of ["", "abc"]) {
      const app = run(open(), [["set", "amount", amount]]);
      expect(() => press(app, "Log")).toThrow("finite number");
      expect(app.state.count).toBe(0);
    }
    const unconverted = {
      ...goal,
      view: [{ when: op("gte", "$amount", "$goal"), children: [{ display: "text", value: "Hi" }] }],
    };
    expect(() => openApp(decode(JSON.stringify(unconverted)))).toThrow("finite number");
  });
});

test("a generated clear action empties a list without losing other fields or blocking new entries", () => {
  const definition = decode(
    JSON.stringify({
      name: "Queue",
      state: [
        { key: "queue", value: [] },
        { key: "draft", value: "" },
      ],
      collections: [],
      schedules: [],
      view: [
        { button: "Empty", actions: [{ clear: "queue" }] },
        { button: "Add", actions: [{ action: "append", target: "queue", value: "$draft" }] },
        { repeat: "queue", children: [{ display: "text", value: "$item" }] },
      ],
    }),
  );
  const app = openApp(definition, { queue: ["Tea", "Milk"], draft: "Coffee" });
  expect(render(app).map((c) => c.label)).toEqual(["Empty", "Add", "Tea", "Milk"]);
  const cleared = run(app, render(app)[0].actions!);
  expect(render(cleared).map((c) => c.label)).toEqual(["Empty", "Add"]);
  expect(render(run(cleared, render(cleared)[1].actions!)).at(-1)?.label).toBe("Coffee");
});
