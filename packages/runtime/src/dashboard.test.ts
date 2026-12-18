import { expect, test } from "vitest";
import { openApp, measure, type Binding } from "./index";

const binding: Binding = {
  source: "energy",
  parameters: [{ key: "meter", value: "house" }],
  field: "kWh",
  operation: "sum",
  groupBy: "room",
  label: "Usage",
  goal: null,
};
function open(dashboard: unknown) {
  return openApp({ name: "Power", state: {}, view: [["heading", "Power"]], dashboard });
}
test("a saved binding groups readings without saving them as app state", () => {
  const app = open([binding]);
  const [metric] = openApp(JSON.parse(JSON.stringify(app.definition))).definition.dashboard!;
  expect(
    measure(metric, [
      { room: "Study", kWh: 2 },
      { room: "Kitchen", kWh: 1 },
      { room: "Study", kWh: 3 },
    ]),
  ).toEqual([
    { label: "Study", value: 5 },
    { label: "Kitchen", value: 1 },
  ]);
  expect(app.state).toEqual({});
});
test("distinguish empty measurements from zero and reject unsupported operations", () => {
  const metric = { ...binding, groupBy: null };
  expect(measure({ ...metric, operation: "mean" }, [])[0].value).toBeNull();
  expect(measure(metric, [])[0].value).toBe(0);
  expect(() => open([{ ...binding, operation: "post" }])).toThrow();
  expect(() => open([{ ...binding, source: "https://example.org" }])).toThrow();
});
