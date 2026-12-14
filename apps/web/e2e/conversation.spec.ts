import { test, expect, type Page } from "@playwright/test";

const game = {
  name: "Game night",
  state: { sarah: 0, josh: 0 },
  view: [
    ["text", "Sarah"],
    ["text", "$sarah"],
    ["button", "+1", [["increment", "sarah", 1]]],
    ["text", "Josh"],
    ["text", "$josh"],
    ["button", "+1", [["increment", "josh", 1]]],
  ],
};

async function ask(page: Page, text: string) {
  const prompt = page.getByLabel("Prompt");
  await prompt.fill(text);
  await prompt.press("Enter");
  await expect(prompt).toHaveValue("");
}

test("typed points accumulate on touch data without generating a revision", async ({ page }) => {
  const requests: string[] = [];
  await page.route("**/api/generate", (route) => {
    requests.push(route.request().postDataJSON().prompt);
    const definition =
      requests.length === 1
        ? game
        : {
            ...game,
            state: { ...game.state, sarah: 5 },
            view: [...game.view, ["text", "Updated rules"]],
          };
    return route.fulfill({ json: { definition, ms: 1 } });
  });
  await page.goto("/");
  await ask(page, "Create a game for Sarah and Josh");
  await page.getByRole("button", { name: "+1", exact: true }).first().click();
  await expect(page.getByText("1", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Pin to Home" }).click();
  await ask(page, "Give Sarah five points");
  expect(requests).toHaveLength(1);
  await expect(page.getByText("6", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("6", { exact: true })).toBeVisible();
  await page.getByLabel("Inspector").click();
  await expect(page.getByRole("heading", { name: "Definition, revision 1" })).toBeVisible();
  await page.keyboard.press("Escape");
  await ask(page, "Go home");
  const widget = page.getByRole("listitem", { name: "Game night widget" });
  await expect(widget.getByText("6", { exact: true })).toBeVisible();
  await ask(page, "Open Game night");
  await ask(page, "Add a win-by-ten rule");
  await expect(page.getByText("Updated rules")).toBeVisible();
  await expect(page.getByText("6", { exact: true })).toBeVisible();
  await expect(page.getByText("Undo edit")).toBeVisible();
  expect(requests).toHaveLength(2);
});

test("Home asks before changing either game and the open game works offline", async ({ page }) => {
  const names = ["Tuesday", "Friday"];
  await page.route("**/api/generate", (route) =>
    route.fulfill({ json: { definition: { ...game, name: names.shift() }, ms: 1 } }),
  );
  await page.goto("/");
  for (const day of ["Tuesday", "Friday"]) {
    await ask(page, "Create a game for " + day);
    await ask(page, "Pin this to Home");
    await ask(page, "Go home");
  }
  await page.getByRole("button", { name: /AI settings/ }).click();
  await page.getByLabel("AI provider").selectOption("chatgpt");
  await page.keyboard.press("Escape");
  const before = await page.evaluate(() => localStorage.getItem("forma.library.v1"));
  await ask(page, "Give Sarah five points");
  await expect(page.getByRole("status").filter({ hasText: /which|open/i })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("forma.library.v1"))).toBe(before);
  await ask(page, "Open Friday");
  await page.getByLabel("Prompt").fill("Give Sarah five points");
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(page.getByText("5", { exact: true })).toBeVisible();
  await ask(page, "Go home");
  await expect(
    page.getByRole("listitem", { name: "Friday widget" }).getByText("5", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("listitem", { name: "Tuesday widget" }).getByText("0", { exact: true }),
  ).toHaveCount(2);
});

test("an unsupported action cannot silently rewrite a tool", async ({ page }) => {
  const requests: string[] = [];
  await page.route("**/api/generate", (route) => {
    requests.push(route.request().postDataJSON().prompt);
    return route.fulfill({ json: { definition: game, ms: 1 } });
  });
  await page.goto("/");
  await ask(page, "Create a scoreboard");
  for (const request of [
    "Give Sarah some points",
    "Give Sarah five points in Missing",
    "Give everyone else two",
  ]) {
    await ask(page, request);
    await expect(page.locator(".notice[role=status]")).toBeVisible();
  }
  expect(requests).toHaveLength(1);
  await expect(page.getByText("0", { exact: true })).toHaveCount(2);
});
test("packing list checks and questions share touch state across reload and Home", async ({
  page,
}) => {
  let requests = 0;
  const definition = {
    name: "Packing",
    state: { items: ["Hat", "Shoes", "Water bottle"] },
    view: [
      [
        "repeat",
        "items",
        [
          [
            "row",
            [
              ["text", "$item"],
              ["checkbox", "Packed", "$item"],
            ],
          ],
        ],
      ],
    ],
  };
  await page.route("**/api/generate", (route) => {
    requests++;
    return route.fulfill({ json: { definition, ms: 1 } });
  });
  await page.goto("/");
  await ask(page, "Make a packing list");
  const checks = page.getByRole("checkbox");
  await checks.first().check();
  await ask(page, "Check off shoes");
  await expect(checks.nth(1)).toBeChecked();
  await ask(page, "Check off shoes");
  await expect(checks.nth(1)).toBeChecked();
  await ask(page, "Pin this to Home");
  await ask(page, "Go home");
  await page.reload();
  await expect(checks.first()).toBeChecked();
  await expect(checks.nth(1)).toBeChecked();
  await ask(page, "What's left?");
  const answer = page.locator(".notice[role=status]");
  await expect(answer).toContainText("Water bottle");
  await expect(answer).not.toContainText(/Hat|Shoes/i);
  await ask(page, "Uncheck Hat");
  await expect(checks.first()).not.toBeChecked();
  await expect(checks.nth(1)).toBeChecked();
  expect(requests).toBe(1);
});
test("questions read the live tie and lead from Home without saving or generating", async ({
  page,
}) => {
  let requests = 0;
  await page.route("**/api/generate", (route) => {
    requests++;
    return route.fulfill({ json: { definition: game, ms: 1 } });
  });
  await page.goto("/");
  await ask(page, "Create a scoreboard");
  await ask(page, "Pin this to Home");
  await ask(page, "Go home");
  const snapshot = () => page.evaluate(() => localStorage.getItem("forma.library.v1"));
  const tied = await snapshot();
  await ask(page, "Who is winning?");
  const answer = page.getByRole("status").filter({ hasText: /Sarah/i });
  await expect(answer).toContainText(/tie/i);
  await expect(answer).toContainText(/Josh/i);
  expect(await snapshot()).toBe(tied);
  await ask(page, "Give Sarah five points");
  await page.getByRole("button", { name: "+1", exact: true }).last().click();
  const leading = await snapshot();
  await ask(page, "Who's winning?");
  await expect(answer).toContainText(/by 4/);
  expect(await snapshot()).toBe(leading);
  expect(requests).toBe(1);
});
