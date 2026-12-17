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

test("a generated goal edit survives reload and undo retains subsequent progress", async ({
  page,
}) => {
  const tracker = (goal: number) => ({
    name: "Water",
    state: { glasses: 0, goal },
    view: [
      ["progress", "$glasses", "$goal"],
      ["button", "Drink", [["increment", "glasses", 1]]],
    ],
  });
  const definitions = [tracker(8), tracker(10)];
  await page.route("**/api/generate", (route) =>
    route.fulfill({ json: { definition: definitions.shift() } }),
  );
  await page.goto("/");
  const prompt = page.getByLabel("Prompt");
  const drink = page.getByRole("button", { name: "Drink", exact: true });
  const progress = page.getByRole("region", { name: "Water window" }).getByRole("progressbar");
  await prompt.fill("Track glasses against a goal of eight");
  await prompt.press("Enter");
  await drink.click();
  await prompt.fill("Change the goal to ten");
  await prompt.press("Enter");
  await expect(progress).toHaveAttribute("max", "10");
  await page.reload();
  await expect(progress).toHaveAttribute("value", "1");
  await expect(progress).toHaveAttribute("max", "10");
  await drink.click();
  await page.getByRole("button", { name: "Undo edit" }).click();
  await page.reload();
  await expect(progress).toHaveAttribute("value", "2");
  await expect(progress).toHaveAttribute("max", "8");
});

test("switching a list to checkboxes preserves and reuses its entries through reload and undo", async ({
  page,
}) => {
  const list = {
    name: "Tasks",
    state: { tasks: [], draft: "" },
    view: [
      ["input", "Task", "draft"],
      [
        "button",
        "Add",
        [
          ["append", "tasks", "$draft"],
          ["set", "draft", ""],
        ],
      ],
      ["repeat", "tasks", [["text", "$item"]]],
    ],
  };
  const responses = [
    list,
    {
      ...list,
      collections: { rows: { label: "string", done: "boolean" } },
      view: [
        ["input", "Task", "draft"],
        [
          "button",
          "Add",
          [
            ["insert", "rows", { label: "$draft", done: false }],
            ["clear", "draft"],
          ],
        ],
        ["repeat", "rows", [["checkbox", "$item.label", "$item.done"]]],
      ],
    },
  ];
  await page.route("**/api/generate", (route) =>
    route.fulfill({ json: { definition: responses.shift() } }),
  );
  await page.goto("/");
  const prompt = page.getByLabel("Prompt");
  const app = page.getByRole("region", { name: "Tasks window" });
  const add = async (value: string) => {
    await app.getByLabel("Task", { exact: true }).fill(value);
    await app.getByRole("button", { name: "Add", exact: true }).click();
  };
  await prompt.fill("Keep a task list");
  await prompt.press("Enter");
  await add("Laundry");
  await prompt.fill("Let me tick off tasks");
  await prompt.press("Enter");
  const first = app.getByRole("checkbox", { name: "Laundry" });
  await first.check();
  await add("Dishes");
  await page.reload();
  await expect(first).toBeChecked();
  await expect(app.getByRole("checkbox", { name: "Dishes" })).not.toBeChecked();
  await app.getByRole("button", { name: "Undo edit" }).click();
  await page.reload();
  await expect(app.getByText("Laundry", { exact: true })).toBeVisible();
  await expect(app.getByText("Dishes", { exact: true })).toBeVisible();
});
