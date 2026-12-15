import { expect, test } from "vitest";
import { runAgent } from "./agent";
import { inspect } from "./agentControls";
import { createApp } from "./library";

const library = createApp(
  { active: null, entries: [], widgets: [], reminders: [] },
  {
    name: "Tasks",
    state: { done: false },
    view: [["checkbox", "Completed", "done"]],
  },
);
const entry = library.entries[0]!;
const { id } = entry;
const box = inspect(entry).controls[0]!;
if (!("id" in box)) throw Error("Expected a checkbox");
const read = { tool: "inspect", intent: "read", ids: [id] };
const write = { ...read, intent: "act" };
const check = { tool: "act", id, steps: [{ control: box.id, value: "true", times: 1 }] };

function provider(...decisions: unknown[]) {
  return {
    async decide() {
      return decisions.shift();
    },
    async generate(): Promise<never> {
      throw Error("Unexpected app generation");
    },
  };
}

test.each([
  [read, check],
  [write, { tool: "edit", id, instruction: "Replace the app" }],
  [write, { tool: "create", instruction: "Another one" }],
  [read, { tool: "answer", id: "unknown", message: "yes" }],
  [check],
  [{ tool: "answer", id, message: "yes" }],
  [write, check, check],
  [write, check, { tool: "answer", id: "unknown", message: "Done" }],
])("invalid tool transitions cannot save or trigger generation (%#)", async (...steps) => {
  const before = structuredClone(library);
  await expect(
    runAgent(provider(...steps), library, "Check on my tasks", [], false),
  ).rejects.toThrow(/nothing changed/i);
  expect(library).toEqual(before);
});

test("the agent can pin a closed tool and open it without editing its definition", async () => {
  const home = { ...library, active: null };
  const pinned = await runAgent(
    provider({ tool: "pin", id }),
    home,
    "Keep my tasks on Home",
    [],
    true,
  );
  expect(pinned.library?.widgets).toEqual([{ id, size: "medium" }]);
  expect(pinned.library?.active).toBeNull();
  const opened = await runAgent(
    provider({ tool: "open", id }),
    pinned.library!,
    "Show me Tasks",
    [],
    false,
  );
  expect(opened.library?.active).toBe(id);
  expect(opened.library?.entries).toEqual(home.entries);
});

test("a duplicate name cannot silently target a closed copy", async () => {
  const duplicate = createApp(library, entry.app.definition);
  const reply = await runAgent(provider(write, check), duplicate, "Mark it done", [], true);
  expect(reply.message).toMatch(/more than one/i);
  expect(reply.library).toBeUndefined();
});
