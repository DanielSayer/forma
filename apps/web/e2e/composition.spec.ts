import { test, expect } from "@playwright/test";
import { appWindow, developerMode } from "./os";
import { generationDecisions } from "./decisions";

test.beforeEach(generationDecisions);

test("changing behaviour preserves live data across reloads and rejected edits", async ({
  page,
}) => {
  const first = {
    name: "Stitches",
    state: { n: 0 },
    view: [
      ["text", "$n"],
      ["button", "Knit", [["increment", "n", 1]]],
    ],
  };
  const next = {
    ...first,
    view: [
      ["text", "$n"],
      ["button", "Knit two", [["increment", "n", 2]]],
    ],
  };
  const responses = [
    first,
    next,
    { ...next, state: { n: false }, view: [["checkbox", "Done", "n"]] },
  ];
  const requests: unknown[] = [];
  await page.route("**/api/generate", (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        model: "fixture",
        definition: responses.shift(),
        input: 88,
        output: 35,
        ms: 123,
      },
    });
  });
  await developerMode(page);
  await page.goto("/");
  const prompt = page.getByLabel("Prompt");
  const preview = appWindow(page, "Stitches");
  await prompt.fill("Count my stitches");
  await prompt.press("Enter");
  await preview.getByText("Knit").click();
  await expect(preview.getByText("1", { exact: true })).toBeVisible();
  await prompt.fill("Count by twos instead");
  await prompt.press("Enter");
  await preview.getByText("Knit two").click();
  await expect(preview.getByText("3", { exact: true })).toBeVisible();
  expect(requests).toEqual([
    { prompt: "Count my stitches", provider: "openai" },
    { prompt: "Count by twos instead", definition: first, provider: "openai" },
  ]);
  await preview.getByLabel("Inspector").click();
  await expect(page.locator("aside")).toContainText("35 out");
  await page.getByLabel("Close inspector").click();
  await prompt.fill("Change colour");
  await prompt.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Cannot remove");
  await expect(prompt).toHaveValue("Change colour");
  await page.reload();
  await preview.getByText("Knit two").click();
  await expect(preview.getByText("5", { exact: true })).toBeVisible();
  expect(requests).toHaveLength(3);
});

test("a list can be edited locally on a narrow screen and cleared explicitly", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.route("**/api/generate", (route) =>
    route.fulfill({
      json: {
        model: "fixture",
        definition: {
          name: "Queue",
          state: { names: [], draft: "", show: true },
          view: [
            ["input", "Name", "draft"],
            [
              "button",
              "Join",
              [
                ["append", "names", "$draft"],
                ["set", "draft", ""],
              ],
            ],
            ["checkbox", "Show queue", "show"],
            [
              "when",
              "$show",
              [["repeat", "names", [["button", "$item", [["remove", "names", "$index"]]]]]],
            ],
          ],
        },
      },
    }),
  );
  await page.goto("/");
  await page.getByLabel("Prompt").fill("Build a queue");
  await page.getByLabel("Build app").click();
  await page.getByLabel("Name").fill("$10");
  await page.getByText("Join").click();
  await page.getByLabel("Show queue").uncheck();
  await expect(page.getByText("$10")).toHaveCount(0);
  await page.getByLabel("Show queue").check();
  await page.getByText("$10").click();
  await expect(page.getByText("$10")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.getByRole("button", { name: "Apps", exact: true }).click();
  await page.getByRole("button", { name: "New app" }).click();
  const prompt = page.getByLabel("Prompt");
  await expect(prompt).toBeFocused();
  await expect(prompt).toHaveAttribute("placeholder", /new app/);
  await page.reload();
  await expect(prompt).toHaveAttribute("placeholder", /new app/);
});

test("a generated row checkbox keeps its selection when adding another item and reloading", async ({
  page,
}) => {
  const definition = {
    name: "Shopping List",
    state: { items: [], draft: "" },
    view: [
      ["input", "Add Item", "draft"],
      [
        "button",
        "Add",
        [
          ["append", "items", "$draft"],
          ["set", "draft", ""],
        ],
      ],
      [
        "repeat",
        "items",
        [
          [
            "row",
            [
              ["text", "$item"],
              ["checkbox", "Done", "$item"],
            ],
          ],
        ],
      ],
    ],
  };
  await page.route("**/api/generate", (route) =>
    route.fulfill({ json: { model: "fixture", definition: definition } }),
  );
  await page.goto("/");
  await page.getByLabel("Prompt").fill("shopping list\n");
  await page.getByLabel("Build app").click();
  for (const item of ["Milk", "Bread"]) {
    await page.getByLabel("Add Item").fill(item);
    await page.getByRole("button", { name: "Add", exact: true }).click();
    if (item === "Milk") await page.getByLabel("Done").check();
  }
  await page.reload();
  await expect(page.getByText("Milk")).toBeVisible();
  await expect(page.getByLabel("Done").first()).toBeChecked();
  await expect(page.getByLabel("Done").last()).not.toBeChecked();
});

test("a maximised window retains edits and local entries while progress follows checked rows", async ({
  page,
}) => {
  const definition = {
    name: "Tasks",
    state: { items: [], draft: "" },
    view: [
      [
        "row",
        [
          ["input", "Task", "draft"],
          [
            "button",
            "Add",
            [
              ["append", "items", "$draft"],
              ["set", "draft", ""],
            ],
          ],
        ],
      ],
      ["repeat", "items", [["row", [["checkbox", "$item", "$item"]]]]],
    ],
  };
  await page.route("**/api/generate", (r) =>
    r.fulfill({ json: { definition: definition, ms: 200 } }),
  );
  await page.goto("/");
  const prompt = page.getByLabel("Prompt");
  await prompt.fill("Something to do");
  await prompt.press("Enter");
  const entry = page.getByLabel("Task", { exact: true });
  await entry.fill("Read");
  await entry.press("Enter");
  await expect(entry).toHaveValue("");
  await prompt.fill("Add reminders");
  const app = appWindow(page, "Tasks");
  const width = async () => {
    await app.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    return (await app.boundingBox())!.width;
  };
  const normal = await width();
  await page.getByRole("button", { name: "Maximise Tasks" }).click();
  expect(await width()).toBeGreaterThan(normal);
  await page.getByLabel("Read").check();
  await expect(page.getByText("1 of 1 completed")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Read")).toBeChecked();
  expect(await width()).toBeGreaterThan(normal);
  await page.getByRole("button", { name: "Restore Tasks" }).click();
  expect(await width()).toBe(normal);
  await expect(prompt).toBeVisible();
});
