import { test, expect } from "@playwright/test";
import { generationDecisions } from "./decisions";

test.beforeEach(generationDecisions);

test("undo restores behaviour after reload without rolling back user entries", async ({ page }) => {
  const original = {
    name: "Count",
    state: { n: 0 },
    view: [
      ["text", "$n"],
      ["button", "Add one", [["increment", "n", 1]]],
    ],
  };
  const changed = {
    name: "Count",
    state: { n: 0, note: "" },
    view: [
      ["text", "$n"],
      ["input", "Note", "note"],
      ["button", "Add ten", [["increment", "n", 10]]],
    ],
  };
  await page.goto("/");
  await page.evaluate(
    (definition) =>
      localStorage.setItem(
        "forma.prototype.v1",
        JSON.stringify({ definition, state: { n: 7 }, checked: {} }),
      ),
    original,
  );
  await page.reload();
  await page.route("**/api/generate", (route) =>
    route.fulfill({ json: { definition: changed, ms: 1 } }),
  );
  const prompt = page.getByLabel("Prompt");
  await prompt.fill("Add notes and count by tens");
  await prompt.press("Enter");
  await page.getByLabel("Note").fill("Keep me");
  await page.getByText("Add ten").click();
  await page.reload();
  await page.getByRole("button", { name: "Undo edit" }).click();
  await page.reload();
  await page.getByText("Add one").click();
  await expect(page.getByText("18", { exact: true })).toBeVisible();
  await prompt.fill("Show the note again");
  await prompt.press("Enter");
  await expect(page.getByLabel("Note")).toHaveValue("Keep me");
});

test("unreadable saved data cannot be overwritten by a new prompt", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("forma.prototype.v1", "broken"));
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("saved app");
  await expect(page.getByLabel("Prompt")).toHaveCount(0);
  await page.getByText("Retry", { exact: true }).click();
  expect(await page.evaluate(() => localStorage.getItem("forma.prototype.v1"))).toBe("broken");
});

test("an older tab cannot overwrite newer entries", async ({ page, context }) => {
  const definition = { name: "Log", state: { text: "" }, view: [["input", "Journal", "text"]] };
  await page.route("**/api/generate", (r) => r.fulfill({ json: { definition, ms: 1 } }));
  await page.goto("/");
  await page.getByLabel("Prompt").fill("Create a journal");
  await page.getByLabel("Prompt").press("Enter");
  await expect(page.getByLabel("Journal")).toBeVisible();
  const stale = await context.newPage();
  await stale.goto("/");
  await expect(stale.getByLabel("Journal")).toBeVisible();
  await page.getByLabel("Journal").fill("Latest entry");
  await stale.getByLabel("Journal").fill("Outdated");
  await page.reload();
  await expect(page.getByLabel("Journal")).toHaveValue("Latest entry", { timeout: 1000 });
  await expect(stale.getByRole("alert")).toContainText("Reload");
});
