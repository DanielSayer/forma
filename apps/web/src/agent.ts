import { sources } from "./connectors";
import { sourcePlan, type SourcePlan } from "./sourcePlan";
import { parseGeneratedDefinition, type Dashboard } from "@forma/runtime";
import { act, controlInstructions, inspect } from "./agentControls";
import { applyCommand } from "./environment";
import type { Result } from "./Inspector";
import { createApp, editApp, type Entry, type Library } from "./library";

type Provider = {
  decide(input: unknown): Promise<unknown>;
  generate(prompt: string, definition?: unknown): Promise<Result>;
};
export type Turn = {
  bindings?: Dashboard;
  request: string;
  reply: string;
  id?: string;
  time: number;
};
export type Outcome = {
  bindings?: Dashboard;
  private?: boolean;
  message: string;
  library?: Library;
  id?: string;
  generated?: Result;
  home?: boolean;
  edit?: { id: string; instruction: string; plan?: SourcePlan };
};

export async function generateTool(
  source: Provider,
  library: Library,
  instruction: string,
  target?: Entry,
): Promise<Outcome> {
  if (target?.app.definition.dashboard) throw Error("Use dashboard bindings to edit this app.");
  const generated = await source.generate(instruction, target?.app.definition);
  const definition = parseGeneratedDefinition(generated.definition);
  if (definition.dashboard) throw Error("Use a validated data request to create a dashboard.");
  const next = target ? editApp(library, target.id, definition) : createApp(library, definition);
  const id = target?.id ?? next.active!;
  const entry = next.entries.find((e) => e.id === id)!;
  return {
    library: next,
    generated,
    id,
    message: (target ? "Updated " : "Created ") + entry.name + ".",
  };
}

/** A turn works on one snapshot. The caller saves once, after a complete, validated result. */
export async function runAgent(
  source: Provider,
  library: Library,
  request: string,
  history: Turn[],
  spoken: boolean,
): Promise<Outcome> {
  const entries = library.entries.filter((e) => !e.deleted);
  const { decision } = await import("../server/decision");
  const apps = entries.map(({ id, name, app }) => ({
    bindings: app.definition.dashboard,
    id,
    name,
    widget: library.widgets.find((w) => w.id === id)?.size,
    schedule: library.reminders.find((r) => r.id === id),
  }));
  const observations = new Map<string, ReturnType<typeof inspect>>();
  const now = Date.now();
  const recent = history
    .filter((t) => now - t.time < 300000 && (!t.id || entries.some((e) => e.id === t.id)))
    .slice(-6);
  function find(id: string) {
    const entry = entries.find((e) => e.id === id);
    if (!entry) throw Error("I couldn't find that app. Nothing changed.");
    return entry;
  }
  async function choose(
    intent?: "read" | "act",
    afterAction?: { id: string; result: ReturnType<typeof inspect> },
  ) {
    const input = {
      request,
      recent,
      apps,
      sources: sources.catalogue(),
      focused: library.active,
      localTime: new Date(now).toString(),
      observations: Object.fromEntries(observations),
      intent,
      controlInstructions: intent === "act" && !afterAction ? controlInstructions : undefined,
      afterAction,
    };
    if (JSON.stringify(input).length > 90000)
      throw Error("That's too much to inspect at once. Try asking about one app.");
    const parsed = decision.safeParse(await source.decide(input));
    if (!parsed.success) throw Error("I couldn't verify that response. Nothing changed.");
    return parsed.data;
  }
  let plan = await choose();
  if (plan.tool === "inspect") {
    const { intent, ids } = plan;
    for (const id of ids) {
      const target = find(id);
      if (target.app.definition.dashboard)
        throw Error("Ask for a reading from the connected source.");
      observations.set(id, inspect(target));
    }
    plan = await choose(intent);
    if (
      plan.tool !== "clarify" &&
      plan.tool !== "answer" &&
      !(intent === "act" && plan.tool === "act")
    )
      throw Error("I couldn't verify that request. Nothing changed.");
  }
  if (plan.tool === "query" || plan.tool === "dashboard") {
    if (plan.tool === "dashboard" && plan.id !== null && spoken) {
      const target = find(plan.id);
      return {
        id: target.id,
        message: "Update " + target.name + "?",
        edit: { id: target.id, instruction: request, plan },
      };
    }
    return sourcePlan(plan, library);
  }
  if (plan.tool === "clarify") return { message: plan.message };
  if (plan.tool === "home")
    return { library: applyCommand(library, { type: "home" }), home: true, message: "Home." };
  if (plan.tool === "create") return generateTool(source, library, plan.instruction);

  const { id } = plan;
  const entry = find(id);
  if (plan.tool === "answer" || plan.tool === "act") {
    if (!observations.has(id))
      throw Error("I couldn't verify that against the app. Nothing changed.");
    if (plan.tool === "answer") return { id, message: plan.message };
  }
  if (
    entries.some(
      (e) => e.id !== id && e.name.trim().toLowerCase() === entry.name.trim().toLowerCase(),
    ) &&
    library.active !== id
  )
    return { message: "More than one app has that name. Open the one you mean." };
  if (plan.tool === "act") {
    const updated = act(entry, plan.steps);
    const reply = await choose("act", { id, result: inspect(updated) });
    if (reply.tool !== "answer" || reply.id !== id)
      throw Error("I couldn't confirm that action. Nothing changed.");
    return {
      id,
      message: reply.message,
      library: { ...library, entries: library.entries.map((e) => (e.id === id ? updated : e)) },
    };
  }
  if (plan.tool === "edit") {
    if (spoken)
      return {
        id,
        message: "Update " + entry.name + "? " + plan.instruction,
        edit: { id, instruction: plan.instruction },
      };
    return generateTool(source, library, plan.instruction, entry);
  }
  const { tool } = plan;
  const next = applyCommand(
    library,
    tool === "schedule"
      ? { type: tool, id, day: plan.day, minute: plan.minute }
      : tool === "move"
        ? { type: tool, id, to: plan.to }
        : tool === "resize"
          ? { type: tool, id, size: plan.size }
          : { type: tool, id },
  );
  const message = {
    open: "Opened " + entry.name + ".",
    pin: "Pinned " + entry.name + " to Home.",
    unpin: "Unpinned " + entry.name + ".",
    resize: "Resized " + entry.name + ".",
    move: "Moved " + entry.name + ".",
    schedule: "Weekly schedule saved. Find it under the bell.",
    cancel: "Cancelled the schedule for " + entry.name + ".",
  }[tool];
  return { id, library: next, message };
}
