const day = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");

export function localDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Counts calendar days, reading timestamps in local time so they match `today`. */
function dayNumber(value: unknown): number {
  if (typeof value !== "string") throw Error("Expected a date");
  let text = value;
  if (/^\d{4}-\d{2}-\d{2}T/.test(value)) {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) throw Error("Expected a date");
    text = localDate(parsed);
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) throw Error("Expected a date");
  const [year, month, date] = match.slice(1).map(Number);
  const time = Date.UTC(year, month - 1, date);
  if (new Date(time).toISOString().slice(0, 10) !== text) throw Error("Expected a date");
  return time / day;
}

export function daysBetween(start: unknown, end: unknown): number {
  return dayNumber(end) - dayNumber(start);
}
