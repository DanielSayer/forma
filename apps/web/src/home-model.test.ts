import { describe, expect, test } from "vitest";
import type { App } from "@forma/runtime";
import type { Entry, Library } from "./library";
import { describeReminder, initials, pinnedWidgets, upcomingReminders } from "./home-model";

const entry = (id: string, name: string, deleted = false): Entry => ({
  id,
  name,
  app: {} as App,
  version: 1,
  history: [],
  deleted,
});
const library: Library = {
  entries: [entry("a", "Water"), entry("b", "Scores"), entry("c", "Old list", true)],
  widgets: [
    { id: "b", size: "large" },
    { id: "c", size: "small" },
    { id: "missing", size: "small" },
    { id: "a", size: "small" },
  ],
  reminders: [],
  active: null,
};
// Monday 14 December 2026, 09:00 local time.
const monday = new Date(2026, 11, 14, 9, 0);

describe("pinnedWidgets", () => {
  test("keeps the saved order and skips deleted or missing apps", () => {
    expect(pinnedWidgets(library).map(({ entry, widget }) => [entry.name, widget.size])).toEqual([
      ["Scores", "large"],
      ["Water", "small"],
    ]);
  });
});

describe("reminders", () => {
  test("describe the weekday counted from Sunday and the local time", () => {
    const at = new Date(2026, 11, 16, 7, 30).toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
    });
    const wednesday = new Date(2026, 11, 16).toLocaleDateString(undefined, { weekday: "long" });
    expect(describeReminder({ id: "a", day: 3, minute: 450 })).toBe(`Every ${wednesday} at ${at}`);
  });

  test("sort by next occurrence, wrapping past times to next week", () => {
    const listed = upcomingReminders(
      {
        ...library,
        reminders: [
          { id: "a", day: 1, minute: 8 * 60 },
          { id: "b", day: 2, minute: 6 * 60 },
          { id: "c", day: 1, minute: 10 * 60 },
          { id: "a", day: 0, minute: 20 * 60 },
        ],
      },
      monday,
    );
    expect(listed.map(({ reminder }) => [reminder.day, reminder.minute / 60])).toEqual([
      [1, 10],
      [2, 6],
      [0, 20],
      [1, 8],
    ]);
    expect(listed[0].name).toBe("Reminder");
    expect(listed[1].name).toBe("Scores");
  });
});

test("initials use the first letters of up to two words", () => {
  expect(initials("Game night scores")).toBe("GN");
  expect(initials("water")).toBe("WA");
  expect(initials("  ")).toBe("?");
});
