import { test, expect, type Page } from "@playwright/test";
const counter = (name: string, step = 1) => ({
  name,
  state: { n: 0 },
  view: [
    ["text", "$n"],
    ["button", "Add " + step, [["increment", "n", step]]],
  ],
});
async function ask(page: Page, text: string) {
  const prompt = page.getByLabel("Prompt");
  await prompt.fill(text);
  await prompt.press("Enter");
}
test("library copies, renames, restores and rolls back without losing current values", async ({
  page,
}) => {
  const responses = [counter("Points"), counter("Points", 5)];
  await page.route("**/api/generate", (r) =>
    r.fulfill({ json: { definition: responses.shift(), ms: 1 } }),
  );
  await page.goto("/");
  await ask(page, "Build a counter");
  await page.getByText("Add 1").click();
  await ask(page, "Count in fives");
  await page.getByText("Add 5").click();
  await page.getByText("Library", { exact: true }).click();
  const row = page.locator("article").first();
  await row.locator("summary").first().click();
  await row.getByText("Duplicate").click();
  await row.getByText("Version 1", { exact: true }).click();
  await row.getByText("Restore version 1").click();
  page.once("dialog", (d) => d.accept("Match"));
  await row.getByText("Rename").click();
  await expect(row.getByText("Match")).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await row.getByText("Delete").click();
  await page.getByText("Deleted apps", { exact: true }).click();
  await page.getByText("Restore", { exact: true }).click();
  await page.reload();
  await ask(page, "Open Match");
  await expect(page.getByRole("heading", { name: "Match" })).toBeVisible();
  await page.getByText("Add 1").click();
  await expect(page.getByText("7", { exact: true })).toBeVisible();
  await ask(page, "Open Points copy");
  await page.getByText("Add 5").click();
  await expect(page.getByText("11", { exact: true })).toBeVisible();
});
test("weekly opening survives reload and fires once in the matching minute", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 18, 16, 59, 40) });
  await page.route("**/api/generate", (r) =>
    r.fulfill({ json: { definition: counter("Points"), ms: 1 } }),
  );
  await page.goto("/");
  await ask(page, "Create a counter");
  await expect(page.getByText("Add 1")).toBeVisible();
  await ask(page, "Show Points every Friday at 5pm");
  await expect(page.getByText(/Weekly schedule saved/)).toBeVisible();
  await page.getByText("Home", { exact: true }).click();
  await page.reload();
  await expect(page.getByLabel("Open Points")).toBeVisible();
  await page.clock.fastForward(22000);
  await expect(page.getByText("Add 1")).toBeVisible();
  await page.getByText("Home", { exact: true }).click();
  await page.reload();
  await expect(page.getByLabel("Open Points")).toBeVisible();
  await page.clock.fastForward(5000);
  await expect(page.getByLabel("Open Points")).toBeVisible();
});

test("a pinned interval runs once per tick across Home and full view", async ({ page }) => {
  await page.clock.install();
  const definition = {
    ...counter("Tempo"),
    view: [["text", ["concat", "Ticks ", "$n"]]],
    schedules: [{ everySeconds: 1, actions: [["increment", "n", 1]] }],
  };
  await page.route("**/api/generate", (r) => r.fulfill({ json: { definition, ms: 1 } }));
  await page.goto("/");
  await ask(page, "Create a timer");
  await page.getByText("Pin to Home").click();
  await page.getByText("Home", { exact: true }).click();
  await page.clock.runFor(2100);
  await expect(page.getByText("Ticks 2", { exact: true })).toBeVisible();
  await page.getByLabel("Open Tempo").click();
  await page.clock.runFor(1000);
  await expect(page.getByText("Ticks 3", { exact: true })).toBeVisible();
});

test("failed creation and ambiguous opening leave both apps intact", async ({ page }) => {
  let requests = 0;
  await page.route("**/api/generate", (r) =>
    ++requests === 3
      ? r.fulfill({ status: 500, json: { error: "Unavailable" } })
      : r.fulfill({ json: { definition: counter("Score", requests), ms: 1 } }),
  );
  await page.goto("/");
  for (const step of [1, 2]) {
    await ask(page, "Create a tally");
    await page.getByText("Add " + step).click();
    await page.getByLabel("New app").click();
  }
  await ask(page, "Build a third app");
  await expect(page.getByRole("alert")).toContainText("Unavailable");
  await page.reload();
  await ask(page, "Open Score");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByLabel("Open Score")).toHaveCount(2);
  expect(requests).toBe(3);
});
