import { test, expect } from "@playwright/test";
import { generationDecisions } from "./decisions";

test.beforeEach(generationDecisions);

test("a generated scoreboard shows live points and ends at the winning score across reloads", async ({
  page,
}) => {
  const definition = {
    name: "Game night",
    state: { Daniel: 0, Sarah: 0 },
    view: [
      ["text", "Daniel: $Daniel"],
      ["text", "Sarah: $Sarah"],
      [
        "when",
        ["or", ["gt", "$Daniel", 9], ["gt", "$Sarah", 9]],
        [["heading", ["if", ["gt", "$Daniel", 9], "Daniel wins", "Sarah wins"]]],
        [
          ["button", "Daniel +1", [["increment", "Daniel", 1]]],
          ["button", "Sarah +1", [["increment", "Sarah", 1]]],
        ],
      ],
    ],
  };
  await page.route("**/api/generate", (route) =>
    route.fulfill({ json: { definition: definition } }),
  );
  await page.goto("/");
  const prompt = page.getByLabel("Prompt");
  await prompt.fill("Make a scoreboard for Daniel and Sarah. First to 10 wins.");
  await prompt.press("Enter");
  const app = page.getByRole("region", { name: / window$/ });
  const score = app.getByRole("button", { name: "Sarah +1" });
  await score.click();
  await expect(app.getByText("Sarah: 1", { exact: true })).toBeVisible();
  for (let i = 1; i < 9; i++) await score.click();
  await expect(app.getByText("Sarah: 9")).toBeVisible();
  await expect(app.getByText(/wins/)).toHaveCount(0);
  await score.click();
  await expect(app.getByText("Sarah wins")).toBeVisible();
  await expect(score).toHaveCount(0);
  await page.reload();
  await expect(app.getByText("Daniel: 0")).toBeVisible();
  await expect(app.getByText("Sarah: 10")).toBeVisible();
  await expect(app.getByText("Sarah wins")).toBeVisible();
});

test("a structured response displays a changing household total", async ({ page }) => {
  const definition = {
    name: "Laundry",
    state: { loads: 0 },
    view: [
      ["text", "Loads washed: $loads"],
      ["button", "Washed", [["increment", "loads", 1]]],
    ],
  };
  const responses = [
    definition,
    {
      ...definition,
      view: [...definition.view, ["when", ["gt", "$loads", 1], ["heading", "All done"]]],
    },
  ];
  await page.route("**/api/generate", (route) =>
    route.fulfill({ json: { definition: responses.shift() } }),
  );
  await page.goto("/");
  await page.getByLabel("Prompt").fill("Count loads of laundry");
  await page.getByLabel("Build app").click();
  const app = page.getByRole("region", { name: / window$/ });
  await app.getByRole("button", { name: "Washed" }).click();
  await expect(app.getByText("Loads washed: 1")).toBeVisible();
  const prompt = page.getByLabel("Prompt");
  await prompt.fill("Show All done after two loads");
  await prompt.press("Enter");
  await expect(prompt).toHaveValue("");
  await expect(app.getByText("All done")).toHaveCount(0);
  await app.getByRole("button", { name: "Washed" }).click();
  await expect(app.getByText("Loads washed: 2")).toBeVisible();
  await expect(app.getByText("All done")).toBeVisible();
});

test("generated text keeps separate entries on separate lines after reload", async ({ page }) => {
  const definition = {
    name: "Orders",
    state: { log: "" },
    view: [
      ["text", "$log"],
      ["button", "Add", [["set", "log", ["concat", "$log", "Tea\n"]]]],
    ],
  };
  await page.route("**/api/generate", (route) => route.fulfill({ json: { definition } }));
  await page.goto("/");
  await page.getByLabel("Prompt").fill("Record drink orders");
  await page.getByLabel("Build app").click();
  const app = page.getByRole("region", { name: / window$/ });
  const add = app.getByRole("button", { name: "Add", exact: true });
  await add.click();
  await add.click();
  await page.reload();
  const log = app.locator(".contents-area p");
  await expect(log).toBeVisible();
  expect((await log.innerText()).trim()).toBe("Tea\nTea");
});
