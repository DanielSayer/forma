import { expect, test } from "vitest";
import { openApp } from "./index";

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
