import { test, expect } from "vitest";
import { createApp, type Library } from "./library";
import { resolveRequest } from "./requests";

const empty: Library = { entries: [], widgets: [], reminders: [], active: null };
function list(name: string, items: string[]) {
  return { name, state: { items }, view: [["repeat", "items", [["checkbox", "$item", "$item"]]]] };
}

test("duplicate items require touch instead of checking an arbitrary row", () => {
  const lib = createApp(empty, list("Packing", ["Shoes", "shoes"]));
  expect(resolveRequest("Tick shoes", lib)).toEqual({
    message: expect.stringMatching(/more than one/i),
  });
});

test("Home asks which checklist when two lists could answer", () => {
  const first = createApp(empty, list("Packing", ["Hat"]));
  const second = createApp(first, list("Shopping", ["Milk"]));
  const home = { ...second, active: null };
  expect(resolveRequest("What's left?", home)).toEqual({
    message: expect.stringMatching(/which/i),
  });
  expect(resolveRequest("What's left?", second)).toEqual({
    message: "Milk",
    speech: "Still left: Milk.",
  });
  expect(resolveRequest("Check off hat", second)).toEqual({
    message: expect.stringMatching(/couldn't find/i),
  });
});
