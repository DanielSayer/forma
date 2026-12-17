import { expect, test } from "vitest";
import { openApp, parseGeneratedDefinition, render, run, type App, type State } from "./index";

const open = (raw: unknown, state?: State) => openApp(parseGeneratedDefinition(raw), state);
const labels = (app: App) => render(app).map((c) => c.label);
const press = (app: App, label: string) => {
  const button = render(app).find((c) => c.kind === "button" && c.label === label)!;
  return run(app, button.actions!, button.scope);
};

const scoreboard = {
  name: "Scoreboard",
  state: { Daniel: 0, Sarah: 0, target: 100 },
  view: [
    ["text", "Daniel: $Daniel"],
    ["text", "Sarah: $Sarah"],
    ["button", "Sarah +1", [["increment", "Sarah", 1]]],
    [
      "when",
      ["lt", "$Sarah", "$target"],
      [["text", "First to $target wins"]],
      [["heading", "Sarah wins with $Sarah!"]],
    ],
  ],
};

test("embedded scores and the else branch follow state up to the winning threshold", () => {
  const app = open(scoreboard);
  expect(labels(app)).toEqual(["Daniel: 0", "Sarah: 0", "Sarah +1", "First to 100 wins"]);
  expect(labels(press(app, "Sarah +1"))[1]).toBe("Sarah: 1");

  const nearly = openApp(app.definition, { ...app.state, Sarah: 99 });
  expect(labels(nearly)[3]).toBe("First to 100 wins");
  expect(labels(press(nearly, "Sarah +1"))).toEqual([
    "Daniel: 0",
    "Sarah: 100",
    "Sarah +1",
    "Sarah wins with 100!",
  ]);
});

test("an unrelated tracker shows live values and switches branches", () => {
  const app = open({
    name: "Dog",
    state: { feedings: 0, dog: "Rex" },
    view: [
      [
        "when",
        ["eq", "$feedings", 0],
        [["text", "$dog has not eaten"]],
        [["text", "$dog ate $feedings times"]],
      ],
      ["button", "Fed $dog", [["increment", "feedings", 1]]],
    ],
  });
  expect(labels(app)).toEqual(["Rex has not eaten", "Fed Rex"]);
  expect(labels(press(press(app, "Fed Rex"), "Fed Rex"))).toEqual(["Rex ate 2 times", "Fed Rex"]);
});

test("the generated definition is saved in a form that reopens with the same behaviour", () => {
  const saved = JSON.parse(JSON.stringify(press(open(scoreboard), "Sarah +1")));
  const restored = openApp(saved.definition, saved.state, saved.checked);
  expect(labels(press(restored, "Sarah +1"))[1]).toBe("Sarah: 2");
});

test("saved definitions keep their existing meaning", () => {
  const app = openApp({ ...scoreboard, view: [["text", "Sarah: $Sarah"]] });
  expect(labels(app)).toEqual(["Sarah: $Sarah"]);
  expect(() => openApp(scoreboard)).toThrow("Too many arguments for when");
});

test("only numeric comparisons infer a missing prefix on a numeric field", () => {
  const raw = {
    name: "Batches",
    state: { batches: 1, limit: 2 },
    view: [
      ["text", ["if", ["lt", "batches", "limit"], "batches", "Ready"]],
      ["when", ["gte", "batches", 2], [["heading", "Finished"]]],
      ["button", "Bake", [["increment", "batches", 1]]],
    ],
  };
  const app = open(raw);
  expect(labels(app)).toEqual(["batches", "Bake"]);
  expect(labels(press(app, "Bake"))).toEqual(["Ready", "Finished", "Bake"]);
  expect(() => openApp(raw)).toThrow("Expected a finite number");
});

test("currency, ordinary text and repeated items stay as written", () => {
  const app = open({
    name: "Shop",
    state: { total: 5, items: ["milk"] },
    view: [
      ["text", "Price: $5.00 each, US$total"],
      ["text", "Total: $", "$total"],
      ["text", "Plain words"],
      ["text", ["if", ["gt", "$total", 1], "$total left", "Last one"]],
      ["repeat", "items", [["text", "Buy $item."]]],
    ],
  });
  expect(labels(app)).toEqual([
    "Price: $5.00 each, US$total",
    "Total: $5",
    "Plain words",
    "5 left",
    "Buy milk.",
  ]);
});

test.each([
  ["Unknown state field: sarah", ["text", "Score: $sarah"]],
  ["Expected a tuple", ["when", true, [["text", "a"]], ["text", "b"]]],
  ["Expected a non-empty list", ["when", true, [["text", "a"]], []]],
  ["Too many arguments", ["when", true, [["text", "a"]], [["text", "b"]], [["text", "c"]]]],
  ["Expression too complex", ["text", Array(14).fill("$Sarah").join(" ")]],
])("rejects ambiguous or oversized shapes: %s", (message, node) => {
  expect(() => open({ ...scoreboard, view: [node] })).toThrow(message);
});

test("a lone dollar sign or amount is literal text beside a live value", () => {
  const raw = {
    name: "Bike fund",
    state: { saved: 0 },
    view: [
      ["text", ["concat", "$", ["concat", "$saved", " of $200 saved"]]],
      ["text", "$200 goal"],
      ["button", "Add $20", [["set", "saved", ["add", "$saved", 20]]]],
    ],
  };
  const app = press(open(raw), "Add $20");
  expect(labels(app)).toEqual(["$20 of $200 saved", "$200 goal", "Add $20"]);
  expect(labels(openApp(raw, app.state))[0]).toBe("$20 of $200 saved");
});
