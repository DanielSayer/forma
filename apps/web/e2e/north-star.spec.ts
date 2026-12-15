import { test, expect, type Page } from "@playwright/test";
import { appWindow, developerMode } from "./os";
import { generationDecisions, askOffline } from "./decisions";

test.beforeEach(generationDecisions);

test.beforeEach(({ page }) => developerMode(page));

const players = ["Daniel", "Sarah", "Josh", "Emily"];

/** Generated-style scoreboard: buttons give way to the winner once someone leads by `margin`. */
function scoreboard(margin: number) {
  const keys = players.map((p) => p.toLowerCase());
  const wins = (p: string) => [
    "and",
    ["gte", "$" + p, 100],
    keys
      .filter((q) => q !== p)
      .map((q): unknown => ["gte", ["sub", "$" + p, "$" + q], margin])
      .reduce((a, b) => ["and", a, b]),
  ];
  const over = keys.map((p): unknown => wins(p)).reduce((a, b) => ["or", a, b]);
  const winner = keys.reduceRight<unknown>(
    (rest, p, i) =>
      i === keys.length - 1 ? `${players[i]} wins` : ["if", wins(p), `${players[i]} wins`, rest],
    "",
  );
  return {
    name: "Game night",
    state: Object.fromEntries(keys.map((k) => [k, 0])),
    view: [
      ...players.map((p) => ["text", `${p}: $${p.toLowerCase()}`]),
      [
        "when",
        over,
        [["heading", winner]],
        players.map((p) => ["button", `${p} +1`, [["increment", p.toLowerCase(), 1]]]),
      ],
    ],
  };
}

async function ask(page: Page, text: string) {
  const prompt = page.getByLabel("Prompt");
  await prompt.fill(text);
  await prompt.press("Enter");
  await expect(prompt).toHaveValue("");
}

const saved = (page: Page) => page.evaluate(() => localStorage.getItem("forma.library.v1"));

async function expectScores(page: Page, scores: number[]) {
  for (const [i, p] of players.entries())
    await expect(page.getByText(`${p}: ${scores[i]}`, { exact: true }).first()).toBeVisible();
}

test("four-player game night by touch and conversation through the end of the game", async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route("**/api/generate", (route) => {
    requests.push(route.request().postDataJSON().prompt);
    const definition = scoreboard(requests.length === 1 ? 1 : 10);
    return route.fulfill({ json: { definition: definition, ms: 1 } });
  });
  const app = appWindow(page, "Game night");
  await page.goto("/");
  await ask(page, "Keep score for Daniel, Sarah, Josh and Emily. First to 100 wins.");
  await askOffline(page, "Pin this to Home");
  await app.getByRole("button", { name: "Sarah +1" }).click();
  await askOffline(page, "Give Sarah five points");
  await expectScores(page, [0, 6, 0, 0]);
  await askOffline(page, "Give everyone else two");
  const reply = page.locator(".notice[role=status]");
  await expect(reply).toHaveText("Daniel, Josh and Emily: +2 each");
  await expectScores(page, [2, 6, 2, 2]);

  const before = await saved(page);
  await askOffline(page, "Who's winning?");
  await expect(reply).toHaveText("Sarah leads by 4 with 6.");
  expect(await saved(page)).toBe(before);

  await app.getByLabel("Inspector").click();
  await expect(page.getByRole("heading", { name: "Definition, revision 1" })).toBeVisible();
  await page.keyboard.press("Escape");
  await askOffline(page, "Go home");
  const widget = page.getByRole("listitem", { name: "Game night widget" });
  await expect(widget.getByText("Sarah: 6")).toBeVisible();
  await expect(widget.getByText("Emily: 2")).toBeVisible();
  // Leaving the app forgets who "everyone else" excluded.
  await askOffline(page, "Open Game night");
  await askOffline(page, "Give everyone else two");
  await expect(reply).toContainText(/name/i);
  await expectScores(page, [2, 6, 2, 2]);

  await ask(page, "Actually, win by ten");
  await expect(app.getByRole("button", { name: "Undo edit" })).toBeVisible();
  await expectScores(page, [2, 6, 2, 2]);
  await askOffline(page, "Give Daniel 93 points");
  await askOffline(page, "Give Sarah 94 points");
  await expectScores(page, [95, 100, 2, 2]);
  await expect(app.getByRole("button", { name: "Sarah +1" })).toBeVisible();
  await askOffline(page, "Give Sarah five points");
  await expect(app.getByRole("heading", { name: "Sarah wins" })).toBeVisible();
  await expect(page.getByRole("button", { name: /\+1/ })).toHaveCount(0);
  await expectScores(page, [95, 105, 2, 2]);

  await page.reload();
  await expect(app.getByRole("heading", { name: "Sarah wins" })).toBeVisible();
  const final = await saved(page);
  await askOffline(page, "What's the score?");
  await expect(reply).toHaveText("Daniel 95, Sarah 105, Josh 2, Emily 2");
  await askOffline(page, "Who's winning?");
  await expect(reply).toHaveText("Sarah leads by 10 with 105.");
  await askOffline(page, "Give Sarah one point");
  await expect(reply).toContainText(/no button/);
  expect(await saved(page)).toBe(final);
  await askOffline(page, "Go home");
  await expect(widget.getByText("Sarah: 105")).toBeVisible();
  expect(requests).toEqual([
    "Keep score for Daniel, Sarah, Josh and Emily. First to 100 wins.",
    "Actually, win by ten",
  ]);
});

test("a pantry restocks the rest by conversation and stays readable after shopping", async ({
  page,
}) => {
  const items = ["Milk", "Eggs", "Rolls"];
  const pantry = {
    name: "Pantry",
    state: { milk: 1, eggs: 6, rolls: 4, budget: 30, done: false },
    view: [
      ["checkbox", "Shopping done", "done"],
      ...items.map((n) => ["text", `${n}: $${n.toLowerCase()}`]),
      [
        "when",
        ["not", "$done"],
        items.flatMap((n) => [
          ["button", `${n} +1`, [["increment", n.toLowerCase(), 1]]],
          ["button", `${n} -1`, [["decrement", n.toLowerCase(), 1]]],
        ]),
      ],
    ],
  };
  let requests = 0;
  await page.route("**/api/generate", (route) => {
    requests++;
    return route.fulfill({ json: { definition: pantry, ms: 1 } });
  });
  await page.goto("/");
  await ask(page, "Track milk, eggs and rolls in the pantry");
  const reply = page.locator(".notice[role=status]");
  await askOffline(page, "Add 2 to milk");
  await askOffline(page, "Add one to everything else");
  await expect(reply).toHaveText("Eggs and Rolls: +1 each");
  for (const text of ["Milk: 3", "Eggs: 7", "Rolls: 5"])
    await expect(page.getByText(text, { exact: true })).toBeVisible();

  await page.getByLabel("Shopping done").check();
  await expect(page.getByRole("button", { name: "Eggs +1" })).toHaveCount(0);
  await page.reload();
  const before = await saved(page);
  await askOffline(page, "How many eggs?");
  await expect(reply).toHaveText("Eggs: 7");
  await askOffline(page, "How many budgets?");
  await expect(reply).not.toContainText("30");
  await askOffline(page, "Take one from eggs");
  await expect(reply).toContainText(/no button/);
  expect(await saved(page)).toBe(before);
  expect(requests).toBe(1);
});

test("failed group requests never reach the provider or change the app", async ({ page }) => {
  const requests: string[] = [];
  await page.route("**/api/generate", (route) => {
    requests.push(route.request().postDataJSON().prompt);
    return route.fulfill({ json: { definition: scoreboard(1), ms: 1 } });
  });
  await page.goto("/");
  await ask(page, "Keep score for Daniel, Sarah, Josh and Emily. First to 100 wins.");
  await expectScores(page, [0, 0, 0, 0]);
  const reply = page.locator(".notice[role=status]");
  const before = await saved(page);

  await askOffline(page, "Give everyone else three lives");
  await expect(reply).toContainText(/name who to leave out|lives/i);
  await askOffline(page, "Give Sarah one point");
  for (const [text, message] of [
    ["Give everyone else three lives", /lives/],
    ["Give everyone else some lives", /how much/],
    ["Give everyone three lives", /one value/],
    ["Give everyone else two points in Darts", /couldn't find an app called "darts"/],
  ] as const) {
    await askOffline(page, text);
    await expect(reply).toContainText(message);
  }
  await expectScores(page, [0, 1, 0, 0]);
  await askOffline(page, "Give everyone else two");
  await expect(reply).toContainText(/name/i);
  await expectScores(page, [0, 1, 0, 0]);

  await page.getByLabel("Inspector").click();
  await expect(page.getByRole("heading", { name: "Definition, revision 1" })).toBeVisible();
  await page.keyboard.press("Escape");
  expect(requests).toEqual(["Keep score for Daniel, Sarah, Josh and Emily. First to 100 wins."]);
  expect(JSON.parse((await saved(page))!).entries[0].version).toBe(
    JSON.parse(before!).entries[0].version,
  );
});
