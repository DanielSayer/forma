import type { Dashboard } from "@forma/runtime";
import { sources } from "./connectors";
import { formatValue } from "./dataSources";
import { createApp, editApp, type Library } from "./library";
import { applyCommand } from "./environment";
import type { Outcome } from "./agent";

export type SourcePlan =
  | { tool: "query"; bindings: Dashboard }
  | { tool: "dashboard"; bindings: Dashboard; id: string | null; name: string; pin: boolean };

export async function sourcePlan(plan: SourcePlan, library: Library): Promise<Outcome> {
  const { bindings } = plan;
  const resolved = bindings.map((binding) => sources.resolve(binding));
  if (plan.tool === "query") {
    const parts = await Promise.all(
      bindings.map(async (binding) => {
        const { values, unit, stale, time } = await sources.read(binding);
        const summary = values
          .slice(0, 12)
          .map(({ label, value }) => label + " " + formatValue(value, unit))
          .join(", ");
        return (
          (stale ? "Last updated " + new Date(time).toLocaleString() + ". " : "") +
          (binding.groupBy ? binding.label + " · " : "") +
          (summary || "No data") +
          (values.length > 12 ? " (first 12)" : "")
        );
      }),
    );
    return {
      message: parts.join(". "),
      bindings,
      private: resolved.some((r) => r.provider.private),
    };
  }
  const { id, name, pin } = plan;
  if (
    id !== null &&
    !library.entries.some((e) => !e.deleted && e.id === id && e.app.definition.dashboard)
  )
    throw Error("Choose an existing dashboard.");
  const definition = { name, state: {}, view: [["heading", name]], dashboard: bindings };
  let next = id === null ? createApp(library, definition) : editApp(library, id, definition);
  const target = id ?? next.active!;
  if (pin) next = { ...applyCommand(next, { type: "pin", id: target }), active: null };
  return {
    message: (pin ? "Pinned " : id ? "Updated " : "Created ") + name + (pin ? " on Home." : "."),
    id: target,
    library: next,
    home: pin,
  };
}
