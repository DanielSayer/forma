import { expect, test } from "vitest";
import { dateRange } from "./periods";
import { parseSportRecords } from "../server/corosMcp";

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
test("accepts JSON encoded MCP text without retaining location or coordinates", () => {
  expect(
    parseSportRecords(
      JSON.stringify(
        "Sport Records (1 records)\n1. Outdoor Run - 2026-12-08\n Location: Sample\n Distance: 3.2 km",
      ),
    ),
  ).toEqual([{ date: "2026-12-08", km: 3.2 }]);
});
test("sport records parse distances and reject responses that would undercount", () => {
  const text = `Sport Records — 2026-12-07 to 2026-12-18 (3 records)

1. Run(100) — 2026-12-08
   Duration: 0:52:10 | Distance: 10.02 km
   Average Pace: 5:12 /km

2. Track Run(103) — 2026-12-10
   Duration: 0:20:00 | Distance: 800 m

3. Run(100) — 2026-12-17
   Duration: 0:30:00 | Distance: 3.1 mi`;
  const runs = parseSportRecords(text);
  expect(runs.map((r) => r.date)).toEqual(["2026-12-08", "2026-12-10", "2026-12-17"]);
  expect(runs.map((r) => Math.round(r.km * 1000) / 1000)).toEqual([10.02, 0.8, 4.989]);
  expect(parseSportRecords("Sport Records — 2026-12-07 to 2026-12-18 (0 records)")).toEqual([]);
  expect(() => parseSportRecords(text.replace("(3 records)", "(4 records)"))).toThrow();
  expect(() => parseSportRecords("1. Run(100) — 2026-12-08\n   Duration: 0:52:10")).toThrow();
  expect(() => parseSportRecords("Sorry, COROS API is temporarily unavailable.")).toThrow();
});
