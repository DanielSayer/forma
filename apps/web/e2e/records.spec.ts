import { test, expect } from "@playwright/test";
import { generationDecisions } from "./decisions";

test.beforeEach(generationDecisions);

test.use({ viewport: { width: 360, height: 760 }, hasTouch: true });

test("record history, computed totals and chart survive navigation, edits and undo", async ({
  page,
}) => {
  const definition = {
    name: "Practice",
    state: { day: "", at: "", minutes: "", entries: [], summary: false },
    collections: { entries: { day: "string", at: "string", minutes: "number" } },
    view: [
      ["button", ["if", "$summary", "Log", "Summary"], [["toggle", "summary"]]],
      [
        "when",
        ["not", "$summary"],
        [
          ["date", "Day", "day"],
          ["time", "Start", "at"],
          ["input", "Minutes", "minutes"],
          [
            "button",
            "Record",
            [["insert", "entries", { day: "$day", at: "$at", minutes: ["number", "$minutes"] }]],
          ],
          [
            "repeat",
            "entries",
            [
              ["text", ["concat", "$item.day", ["concat", " ", "$item.at"]]],
              ["button", "Remove", [["delete", "entries"]]],
            ],
          ],
        ],
      ],
      [
        "when",
        "$summary",
        [
          [
            "tone",
            ["gt", ["sum", "entries", "minutes"], 20],
            [["heading", ["concat", "Total ", ["sum", "entries", "minutes"]]]],
          ],
          ["chart", "entries", ["day", "minutes"]],
        ],
      ],
    ],
  };
  const replies = [
    definition,
    { ...definition, name: "Session history" },
    { ...definition, collections: { entries: { day: "string" } } },
  ];
  await page.route("**/api/generate", (route) =>
    route.fulfill({ json: { definition: replies.shift(), ms: 5 } }),
  );
  await page.goto("/");
  async function submit(text: string) {
    const prompt = page.getByLabel("Prompt");
    await prompt.fill(text);
    await prompt.press("Enter");
  }
  await submit("Log practice sessions");
  await page.getByLabel("Day", { exact: true }).fill("2026-12-12");
  await page.getByLabel("Start", { exact: true }).fill("09:15");
  await page.getByLabel("Minutes").fill("25");
  const label = await page.getByText("Minutes", { exact: true }).boundingBox();
  expect(label?.height).toBeGreaterThan(10);
  await page.getByText("Record", { exact: true }).tap();
  await page.getByText("Summary", { exact: true }).tap();
  await expect(page.getByRole("heading", { name: "Total 25" })).toBeVisible();
  await submit("Rename to Session history");
  await expect(page.getByRole("heading", { name: "Session history" })).toBeVisible();
  await submit("Drop times and minutes");
  await expect(page.getByRole("alert")).toBeVisible();
  await page.reload();
  const chart = page.getByRole("list", { name: "Bar chart" });
  await expect(chart).toContainText("2026-12-12");
  await expect(chart).toContainText("25");
  await page.getByRole("button", { name: "Undo edit" }).tap();
  await page.getByText("Log", { exact: true }).tap();
  await expect(page.getByText("2026-12-12 09:15")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.getByText("Remove", { exact: true }).tap();
  await page.reload();
  await expect(page.getByText("2026-12-12 09:15")).toHaveCount(0);
});

test("visible timers share live input and stop after an edit removes the schedule", async ({
  page,
}) => {
  const definition = {
    name: "Pace",
    state: { n: 0, note: "" },
    view: [
      ["input", "Note", "note"],
      ["text", ["concat", "Ticks ", "$n"]],
    ],
  };
  const replies = [
    { ...definition, schedules: [{ everySeconds: 1, actions: [["increment", "n", 1]] }] },
    definition,
  ];
  await page.clock.install();
  await page.route("**/api/generate", (route) =>
    route.fulfill({ json: { definition: replies.shift(), ms: 1 } }),
  );
  await page.goto("/");
  const prompt = page.getByLabel("Prompt");
  await prompt.fill("Count seconds");
  await prompt.press("Enter");
  await expect(page.getByText("Ticks 0")).toBeVisible();
  await page.getByLabel("Note").fill("warm up");
  await page.clock.runFor(2100);
  await expect(page.getByText("Ticks 2")).toBeVisible();
  await prompt.fill("Stop the clock");
  await prompt.press("Enter");
  await expect(page.getByRole("button", { name: "Undo edit" })).toBeVisible();
  await page.clock.runFor(3000);
  await page.reload();
  await expect(page.getByText("Ticks 2")).toBeVisible();
  await expect(page.getByLabel("Note")).toHaveValue("warm up");
});
