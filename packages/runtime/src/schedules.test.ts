import { expect, test } from "vitest";
import { openApp, render, run } from "./index";

test.each([
  { everySeconds: 0, actions: [["increment", "count", 1]] },
  { everySeconds: 1.5, actions: [["increment", "count", 1]] },
  { everySeconds: 1, actions: [["increment", "missing", 1]] },
  { everySeconds: 1, actions: [["set", "count", "$item"]] },
  { everySeconds: 1, actions: [] },
])("invalid schedules are rejected before installation: %j", (schedule) => {
  expect(() =>
    openApp({
      name: "Ticks",
      state: { count: 0 },
      view: [["text", "$count"]],
      schedules: [schedule],
    }),
  ).toThrow();
});

test("a scheduled decrement counts down from the current value", () => {
  const app = openApp({
    name: "Break",
    state: { remaining: 120 },
    view: [["progress", "$remaining", 120]],
    schedules: [{ everySeconds: 1, actions: [["decrement", "remaining", 1]] }],
  });
  expect(render(run(app, app.definition.schedules![0].actions))[0].progress).toEqual([119, 120]);
});
