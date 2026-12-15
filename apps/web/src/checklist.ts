import { render, run, type Control } from "@forma/runtime";
import { checkmarks } from "./checkmarks";
import type { Library } from "./library";
import type { ActionResult } from "./liveActions";
import { choice } from "./liveValues";

function visibleLabels(controls: Control[]): string[] {
  return controls.flatMap((c) =>
    c.children ? visibleLabels(c.children) : c.label ? [c.label] : [],
  );
}

export function resolveChecklist(input: string, library: Library): ActionResult | null {
  const change = /^(check|tick|uncheck|untick)(?: off)? (.+)$/.exec(input);
  const remaining = /^(?:what's|what is|which items are) (?:left|unchecked|remaining)$/.test(input);
  if (!change && !remaining) return null;

  const lists = library.entries
    .filter((e) => !e.deleted && (!library.active || e.id === library.active))
    .flatMap((entry) => {
      const controls = render(entry.app);
      const labels = new Set(visibleLabels(controls));
      const rows = checkmarks(controls).flatMap((control) => {
        const label = control.scope?.item;
        if (typeof label !== "string" || !labels.has(label)) return [];
        return [{ entry, control, label }];
      });
      return rows.length ? [rows] : [];
    });
  if (remaining) {
    if (!lists.length) return { message: "I couldn't find a visible text checklist." };
    if (lists.length > 1) return { message: "Which checklist? Open one and ask again." };
    const left = lists[0]!.filter((row) => !row.control.checked);
    if (!left.length) {
      const message = "Everything visible is checked.";
      return { message, speech: message };
    }
    const shown = left.slice(0, 5).map((row) => row.label);
    const more = left.length - shown.length;
    const names = shown.join(", ");
    const spoken = more ? [...shown, `${more} more`] : shown;
    return {
      message: more ? names + " and " + more + " more." : names,
      speech: `Still left: ${choice(spoken, "and")}.`,
    };
  }
  const matches = lists.flat().filter((row) => row.label.trim().toLowerCase() === change![2]);
  if (!matches.length) return { message: "I couldn't find that checklist item." };
  if (matches.length !== 1)
    return { message: "More than one item matches. Use its checkbox to choose." };
  const { entry, control, label } = matches[0]!;
  const checked = !change![1]!.startsWith("un");
  const message = (checked ? "Checked " : "Unchecked ") + label + " in " + entry.name + ".";
  if (control.checked === checked) return { message, speech: message };
  const app = run(entry.app, control.actions!, control.scope);
  return {
    message,
    speech: message,
    library: {
      ...library,
      entries: library.entries.map((e) => (e === entry ? { ...entry, app } : e)),
    },
  };
}
