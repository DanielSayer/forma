import { expect, test } from "vitest";
import { openApp } from "./index";

const data = {
  fields: ["distance", "remaining", "hours"],
  goalKm: 40,
  place: "Brisbane",
  startHour: 5,
  endHour: 7,
};
function open(dashboard: unknown) {
  return openApp({ name: "Morning", state: {}, view: [["heading", "Morning"]], dashboard });
}
test("a mixed dashboard reopens with the same bindings and no readings in app state", () => {
  const app = open(data);
  expect(openApp(JSON.parse(JSON.stringify(app.definition))).definition.dashboard).toEqual(data);
  expect(app.state).toEqual({});
});
test.each([
  { fields: ["url"] },
  { place: null },
  { goalKm: null },
  { endHour: 4 },
  { fields: ["hours", "hours"] },
  { url: "https://example.org" },
])("rejects unsafe or incomplete bindings %j", (patch) => {
  expect(() => open({ ...data, ...patch })).toThrow();
});
