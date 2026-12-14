import type { Command } from "./commands";
import { undoApp, type Library, type Widget } from "./library";

export function applyCommand(lib: Library, command: Command): Library {
  if (command.type === "error") throw Error(command.message);
  if (command.type === "home") return { ...lib, active: null };
  const { id } = command;
  if (!lib.entries.some((e) => e.id === id && !e.deleted)) throw Error("Choose an available app.");
  const reminders = lib.reminders.filter((r) => r.id !== id);
  const widgets = [...lib.widgets];
  const index = widgets.findIndex((w) => w.id === id);
  switch (command.type) {
    case "open":
      return { ...lib, active: id };
    case "undo":
      return undoApp(lib, id);
    case "cancel":
      return { ...lib, reminders };
    case "schedule":
      return {
        ...lib,
        reminders: [...reminders, { id, day: command.day, minute: command.minute }],
      };
    case "unpin":
      return { ...lib, widgets: widgets.filter((w) => w.id !== id) };
    case "pin":
      if (index < 0) widgets.push({ id, size: "medium" });
      break;
    case "resize": {
      const widget: Widget = { id, size: command.size };
      if (index < 0) widgets.push(widget);
      else widgets[index] = widget;
      break;
    }
    case "move": {
      if (index < 0) throw Error("Pin this app to Home first.");
      const [widget] = widgets.splice(index, 1);
      const positions = {
        first: 0,
        last: widgets.length,
        left: Math.max(0, index - 1),
        right: index + 1,
      };
      widgets.splice(positions[command.to], 0, widget);
      break;
    }
  }
  return { ...lib, widgets };
}

export function showDue(lib: Library, now: Date) {
  const date = now.toDateString();
  const due = lib.reminders.find(
    (r) =>
      r.day === now.getDay() &&
      r.minute === now.getHours() * 60 + now.getMinutes() &&
      r.last !== date,
  );
  if (!due) return lib;
  return {
    ...lib,
    active: due.id,
    reminders: lib.reminders.map((r) => (r === due ? { ...r, last: date } : r)),
  };
}
