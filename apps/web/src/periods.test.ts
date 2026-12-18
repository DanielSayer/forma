import { expect, test } from "vitest";
import { dateRange } from "./periods";

test("calendar and rolling periods follow local dates across year and week boundaries", () => {
  const now = new Date(2027, 0, 3, 22);
  expect(dateRange("week", now)).toEqual({ start: "2026-12-28", end: "2027-01-03" });
  expect(dateRange("previousWeek", new Date(2027, 0, 4))).toEqual(dateRange("week", now));
  expect(dateRange("previousMonth", now)).toEqual({ start: "2026-12-01", end: "2026-12-31" });
  expect(dateRange("last7", new Date(2027, 0, 4))).toEqual({
    start: "2026-12-29",
    end: "2027-01-04",
  });
});
