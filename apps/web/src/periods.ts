const iso = (day: Date) =>
  [day.getFullYear(), day.getMonth() + 1, day.getDate()]
    .map((n) => String(n).padStart(2, "0"))
    .join("-");

export const periods = [
  "today",
  "yesterday",
  "week",
  "previousWeek",
  "month",
  "previousMonth",
  "last7",
  "last30",
] as const;

export function dateRange(period: string, now = new Date()) {
  const day = (offset: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  const monday = -((now.getDay() + 6) % 7);
  let start = now,
    end = now;
  switch (period) {
    case "today":
      break;
    case "yesterday":
      start = end = day(-1);
      break;
    case "week":
      start = day(monday);
      break;
    case "previousWeek":
      start = day(monday - 7);
      end = day(monday - 1);
      break;
    case "month":
      start = day(1 - now.getDate());
      break;
    case "previousMonth":
      start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      end = day(-now.getDate());
      break;
    case "last7":
      start = day(-6);
      break;
    case "last30":
      start = day(-29);
      break;
    default:
      throw Error("Unsupported date range.");
  }
  return { start: iso(start), end: iso(end) };
}
