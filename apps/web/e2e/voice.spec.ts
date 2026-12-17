import { expect, test } from "@playwright/test";
import { start, saved, spoken, say, mockSpeech } from "./speech";
import { openApp } from "@forma/runtime";
import { appWindow } from "./os";

const players = ["Daniel", "Sarah", "Josh", "Emily"];
const game = openApp({
  name: "Game night",
  state: { daniel: 0, sarah: 0, josh: 0, emily: 0 },
  view: players.map((name) => [
    "row",
    [
      ["text", ["concat", name + ": ", "$" + name.toLowerCase()]],
      ["button", name + " +1", [["increment", name.toLowerCase(), 1]]],
    ],
  ]),
});
const shopping = openApp({
  name: "Shopping",
  state: { items: ["Milk", "Bread", "Butter"] },
  view: [
    [
      "repeat",
      "items",
      [
        [
          "row",
          [
            ["text", "$item"],
            ["checkbox", "Bought", "$item"],
          ],
        ],
      ],
    ],
  ],
});

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", (route) => {
    throw Error("Voice reached the provider: " + route.request().url());
  });
  await page.addInitScript(
    (raw) => {
      const apps: { definition: { name: string } }[] = JSON.parse(raw);
      if (!localStorage.getItem("forma.library.v1")) {
        const entries = apps.map((app) => ({
          ...app,
          name: app.definition.name,
          id: app.definition.name,
          version: 1,
          history: [],
          deleted: false,
        }));
        localStorage.setItem(
          "forma.library.v1",
          JSON.stringify({
            format: 1,
            entries,
            active: null,
            reminders: [],
            widgets: entries.map(({ id }) => ({ id, size: "medium" })),
          }),
        );
      }
    },
    JSON.stringify([game, shopping]),
  );
  await mockSpeech(page);
  await page.goto("/");
  await page.context().setOffline(true);
});

test("previews speech and input level but only acts on the final words", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page).click();
  await page.evaluate(() => window.speech.progress("", 2));
  const meter = page.getByRole("meter", { name: "Microphone level" });
  await expect(meter).toHaveAttribute("aria-valuenow", "2");
  await page.evaluate(() => window.speech.progress("Give Sarah five points", 5));
  await expect(meter).toHaveAttribute("aria-valuenow", "5");
  await expect(page.getByText("Give Sarah five points")).toBeVisible();
  await page.evaluate(() => window.speech.progress("Give Sarah one", 1));
  await expect(page.getByText("Give Sarah five points")).toHaveCount(0);
  await page.evaluate(() => window.speech.processing());
  await expect(page.getByText("Give Sarah one")).toBeVisible();
  await expect(meter).toHaveCount(0);
  await page.evaluate(() => window.speech.finish("Give Sarah one point"));
  await expect(page.getByText("Sarah: 1", { exact: true })).toBeVisible();
  await expect(page.getByText("Give Sarah one")).toHaveCount(0);
});

test("offline voice uses the latest touch score, remembers the group and persists only scores", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  const widget = page.getByRole("listitem", { name: "Game night widget" });
  await page.context().setOffline(true);
  await start(page).click();
  await expect(page.getByText("Listening…")).toBeVisible();
  await widget.getByRole("button", { name: "Sarah +1" }).click();
  await page.evaluate(() => window.speech.processing());
  await expect(page.getByText("Processing…")).toBeVisible();
  await page.evaluate(() => window.speech.finish("Give Sarah 5 points."));
  await expect(widget.getByText("Sarah: 6")).toBeVisible();
  await say(page, "Give everyone else two.");
  for (const name of ["Daniel", "Josh", "Emily"])
    await expect(widget.getByText(name + ": 2")).toBeVisible();
  const before = await saved(page);
  await say(page, "Who’s winning?");
  expect(await saved(page)).toEqual(before);
  expect(before.entries[0]).toMatchObject({ version: 1, definition: game.definition });
  expect(await spoken(page)).toEqual([
    "Sarah now has 6 points.",
    "2 points each for Daniel, Josh and Emily.",
    "Sarah leads by 4.",
  ]);
  await page.context().setOffline(false);
  await page.reload();
  await expect(widget.getByText("Sarah: 6")).toBeVisible();
  await expect(widget.getByText("Emily: 2")).toBeVisible();
});

test("shopping checkmarks sync between Home and the focused app", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.context().setOffline(true);
  const widget = page.getByRole("listitem", { name: "Shopping widget" });
  await say(page, "Tick off milk.");
  await expect(widget.getByRole("checkbox").first()).toBeChecked();
  await widget.getByLabel("Expand Shopping").click();
  const app = appWindow(page, "Shopping");
  await say(page, "Check bread.");
  await expect(app.getByRole("checkbox").nth(1)).toBeChecked();
  await say(page, "What's left?");
  expect(await spoken(page)).toEqual([
    expect.stringMatching(/Milk/),
    expect.stringMatching(/Bread/),
    expect.stringMatching(/Butter/),
  ]);
  expect((await saved(page)).entries[1]).toMatchObject({
    version: 1,
    definition: shopping.definition,
  });
  await page.context().setOffline(false);
  await page.reload();
  await expect(widget.getByText("2 of 3 completed")).toBeAttached();
  await expect(app.getByText("2 of 3 completed")).toBeVisible();
});

test("a stalled recogniser times out and its late transcript cannot change a score", async ({
  page,
}) => {
  await page.clock.install();
  await start(page).click();
  await expect(page.getByText("Listening…")).toBeVisible();
  await page.clock.fastForward(31000);
  await expect(page.getByRole("alert")).toContainText("timed out");
  await page.evaluate(() => window.speech.finish("Give Sarah five points"));
  await say(page, "Give Sarah one point");
  await expect(page.getByText("Sarah: 1")).toBeVisible();
});

test("a missing offline voice leaves the saved action and its visible confirmation intact", async ({
  page,
}) => {
  await page.evaluate(() => {
    window.speech.outputError = "No offline voice installed.";
  });
  await say(page, "Give Sarah five points.");
  await expect(page.getByRole("alert")).toHaveText("No offline voice installed.");
  await expect(page.locator(".notice")).toHaveText("Sarah now has 5 points.");
  await page.context().setOffline(false);
  await page.reload();
  await expect(page.getByText("Sarah: 5")).toBeVisible();
});

test("failure, cancellation, a focus change and unknown speech leave the app alone", async ({
  page,
}) => {
  await start(page).click();
  await page.evaluate(() => window.speech.fail("Allow microphone access."));
  await expect(page.getByRole("alert")).toHaveText("Allow microphone access.");
  await start(page).click();
  await page.getByRole("button", { name: "Cancel voice command" }).click();
  await page.evaluate(() => window.speech.finish("Give Sarah five points"));
  await start(page).click();
  await page.getByLabel("Expand Game night").click();
  await page.evaluate(() => window.speech.finish("Give Sarah five points"));
  await expect(appWindow(page, "Game night").getByText("Sarah: 0")).toBeVisible();
  const before = await saved(page);
  await say(page, "Actually, win by ten.");
  await expect(page.getByRole("alert")).toContainText("Connect to the internet");
  expect(await saved(page)).toEqual(before);
});
