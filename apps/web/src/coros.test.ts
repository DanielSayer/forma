import { expect, test } from "vitest";
import { weeklyTotals } from "./coros";
import { parseSportRecords } from "../server/corosMcp";

test("weekly totals split runs into this Monday-to-Sunday week and the previous week", () => {
  const sunday = new Date(2026, 11, 20, 22, 0);
  const totals = weeklyTotals(
    [
      { date: "2026-12-07", km: 9 },
      { date: "2026-12-13", km: 5.5 },
      { date: "2026-12-14", km: 10.01 },
      { date: "2026-12-14", km: 3.02 },
      { date: "2026-12-20", km: 21.1 },
      { date: "2026-12-21", km: 4 },
    ],
    sunday,
  );
  expect(totals).toEqual({
    km: 34.13,
    previousKm: 14.5,
    runs: 3,
    daily: [13.03, 0, 0, 0, 0, 0, 21.1],
  });
  expect(weeklyTotals([{ date: "2026-12-20", km: 21.1 }], new Date(2026, 11, 21)).previousKm).toBe(
    21.1,
  );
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
