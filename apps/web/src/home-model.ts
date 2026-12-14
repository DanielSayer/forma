import type { Entry, Library, Reminder, Widget } from "./library";

export function visibleEntries(library: Library): Entry[] {
  return library.entries.filter((entry) => !entry.deleted);
}

export function pinnedWidgets(library: Library): { widget: Widget; entry: Entry }[] {
  const entries = new Map(visibleEntries(library).map((entry) => [entry.id, entry]));
  return library.widgets.flatMap((widget) => {
    const entry = entries.get(widget.id);
    return entry ? [{ widget, entry }] : [];
  });
}

/** Minutes until a weekly reminder next fires. One due this minute counts as now. */
export function minutesUntil({ day, minute }: Reminder, now: Date): number {
  const week = 7 * 1440;
  const current = now.getDay() * 1440 + now.getHours() * 60 + now.getMinutes();
  return (((day * 1440 + minute - current) % week) + week) % week;
}

export function upcomingReminders(
  library: Library,
  now: Date,
): { reminder: Reminder; name: string; when: string }[] {
  const names = new Map(visibleEntries(library).map((entry) => [entry.id, entry.name]));
  return [...library.reminders]
    .sort((a, b) => minutesUntil(a, now) - minutesUntil(b, now))
    .map((reminder) => ({
      reminder,
      name: names.get(reminder.id) ?? "Reminder",
      when: describeReminder(reminder),
    }));
}

/** `day` counts from Sunday, matching `Date.getDay`. */
export function describeReminder({ day, minute }: Reminder): string {
  // 2023-01-01 was a Sunday.
  const date = new Date(2023, 0, 1 + day, Math.floor(minute / 60), minute % 60);
  const weekday = date.toLocaleDateString(undefined, { weekday: "long" });
  const at = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `Every ${weekday} at ${at}`;
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase();
}
