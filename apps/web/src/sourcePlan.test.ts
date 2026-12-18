import { expect, test } from "vitest";
import { runAgent } from "./agent";
import { undoApp, type Library } from "./library";
const empty: Library = { entries: [], widgets: [], reminders: [], active: null };
const metric = {
  source: "runs",
  parameters: [{ key: "period", value: "month" }],
  field: "km",
  operation: "sum",
  groupBy: null,
  goal: 80,
  label: "This month",
};
const plan = { tool: "dashboard", bindings: [metric], name: "Training", id: null, pin: true };
function ask(decision: unknown, library = empty, spoken = false) {
  return runAgent(
    {
      async decide() {
        return decision;
      },
      async generate() {
        throw Error("Unexpected generation");
      },
    },
    library,
    "My training",
    [],
    spoken,
  );
}
test("connected dashboards use the app library, preserve pinning on edit and support undo", async () => {
  const { library, id } = await ask(plan);
  expect(library?.widgets[0].id).toBe(id);
  expect(library?.active).toBeNull();
  const edit = { ...plan, id, pin: false, bindings: [{ ...metric, goal: 100 }] };
  expect((await ask(edit, library, true)).library).toBeUndefined();
  const changed = (await ask(edit, library)).library!;
  expect(changed.entries[0].app.definition.dashboard?.[0].goal).toBe(100);
  expect(changed.widgets).toEqual(library?.widgets);
  expect(undoApp(changed, id!).entries[0].app.definition.dashboard).toEqual([metric]);
});
test("reject invalid source requests before saving or querying", async () => {
  await expect(ask({ ...plan, bindings: [{ ...metric, field: "token" }] })).rejects.toThrow(
    "Unknown field",
  );
  await expect(ask({ ...plan, bindings: [{ ...metric, parameters: [] }] })).rejects.toThrow(
    "parameters",
  );
  await expect(ask({ ...plan, id: "unknown" })).rejects.toThrow("existing dashboard");
  expect(empty.entries).toHaveLength(0);
});
