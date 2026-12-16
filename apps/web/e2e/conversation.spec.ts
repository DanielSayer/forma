import { test, expect, type Page } from "@playwright/test";
import { appWindow, developerMode, openSettings } from "./os";
import { generationDecisions, askOffline } from "./decisions";

test.beforeEach(generationDecisions);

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
  await developerMode(page);
  const app = appWindow(page, "Game night");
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
  await askOffline(page, "Give Sarah five points");
  expect(requests).toHaveLength(1);
  await expect(app.getByText("6", { exact: true })).toBeVisible();
  await page.reload();
  await expect(app.getByText("6", { exact: true })).toBeVisible();
  await app.getByLabel("Inspector").click();
  await expect(page.getByRole("heading", { name: "Definition, revision 1" })).toBeVisible();
  await page.keyboard.press("Escape");
  await askOffline(page, "Go home");
  const widget = page.getByRole("listitem", { name: "Game night widget" });
  await expect(widget.getByText("6", { exact: true })).toBeVisible();
  await askOffline(page, "Open Game night");
  await ask(page, "Add a win-by-ten rule");
  await expect(app.getByText("Updated rules")).toBeVisible();
  await expect(app.getByText("6", { exact: true })).toBeVisible();
  await expect(app.getByRole("button", { name: "Undo edit" })).toBeVisible();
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
    await askOffline(page, "Pin this to Home");
    await askOffline(page, "Go home");
  }
  await openSettings(page);
  await page.getByRole("radio", { name: "ChatGPT plan" }).check();
  await page.keyboard.press("Escape");
  const before = await page.evaluate(() => localStorage.getItem("forma.library.v1"));
  await askOffline(page, "Give Sarah five points");
  await expect(page.getByRole("status").filter({ hasText: /which|open/i })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("forma.library.v1"))).toBe(before);
  await askOffline(page, "Open Friday");
  await page.context().setOffline(true);
  await page.getByLabel("Prompt").fill("Give Sarah five points");
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(appWindow(page, "Friday").getByText("5", { exact: true })).toBeVisible();
  await askOffline(page, "Go home");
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
    await askOffline(page, request);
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
  await askOffline(page, "Check off shoes");
  await expect(checks.nth(1)).toBeChecked();
  await askOffline(page, "Check off shoes");
  await expect(checks.nth(1)).toBeChecked();
  await askOffline(page, "Pin this to Home");
  await askOffline(page, "Go home");
  await page.reload();
  await expect(checks.first()).toBeChecked();
  await expect(checks.nth(1)).toBeChecked();
  await askOffline(page, "What's left?");
  const answer = page.locator(".notice[role=status]");
  await expect(answer).toContainText("Water bottle");
  await expect(answer).not.toContainText(/Hat|Shoes/i);
  await askOffline(page, "Uncheck Hat");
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
  await askOffline(page, "Pin this to Home");
  await askOffline(page, "Go home");
  const snapshot = () => page.evaluate(() => localStorage.getItem("forma.library.v1"));
  const tied = await snapshot();
  await askOffline(page, "Who is winning?");
  const answer = page.getByRole("status").filter({ hasText: /Sarah/i });
  await expect(answer).toContainText(/tie/i);
  await expect(answer).toContainText(/Josh/i);
  expect(await snapshot()).toBe(tied);
  await askOffline(page, "Give Sarah five points");
  await page.getByRole("button", { name: "+1", exact: true }).last().click();
  const leading = await snapshot();
  await askOffline(page, "Who's winning?");
  await expect(answer).toContainText(/by 4/);
  expect(await snapshot()).toBe(leading);
  expect(requests).toBe(1);
});

test("generated rules use live scores after a win-by-ten edit and reload", async ({ page }) => {
  const requests: string[] = [];
  await page.route("**/api/generate", (route) => {
    requests.push(route.request().postDataJSON().prompt);
    const margin = requests.length === 1 ? 1 : 10;
    const wins = (a: string, b: string) => [
      "and",
      ["gte", a, 100],
      ["gte", ["sub", "$" + a, "$" + b], margin],
    ];
    const sarah = wins("sarah", "josh");
    const josh = wins("josh", "sarah");
    const definition = {
      ...game,
      view: [
        ["text", "Sarah: $sarah"],
        ["text", "Josh: $josh"],
        [
          "when",
          ["or", sarah, josh],
          [["heading", ["if", sarah, "Sarah wins", "Josh wins"]]],
          [
            ["button", "Sarah +1", [["increment", "sarah", 1]]],
            ["button", "Josh +1", [["increment", "josh", 1]]],
          ],
        ],
      ],
    };
    return route.fulfill({ json: { definition: definition, ms: 1 } });
  });
  await page.goto("/");
  await ask(page, "Make a scoreboard for Sarah and Josh. First to 100 wins.");
  await page.getByRole("button", { name: "Sarah +1" }).click();
  await askOffline(page, "Give Sarah five points");
  await expect(page.getByText("Sarah: 6", { exact: true })).toBeVisible();
  await askOffline(page, "Give Josh 95 points");
  await ask(page, "Actually, win by ten");
  await page.reload();
  await askOffline(page, "Give Sarah 94 points");
  await expect(page.getByText("Sarah: 100")).toBeVisible();
  await expect(page.getByText("Josh: 95")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sarah +1" })).toBeVisible();
  await askOffline(page, "Who's winning?");
  await expect(page.getByText(/Sarah leads by 5/)).toBeVisible();
  await askOffline(page, "Give Sarah five points");
  await expect(page.getByRole("heading", { name: "Sarah wins" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sarah +1" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Sarah: 105")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sarah wins" })).toBeVisible();
  expect(requests).toEqual([
    "Make a scoreboard for Sarah and Josh. First to 100 wins.",
    "Actually, win by ten",
  ]);
});
