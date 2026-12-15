import { expect, test, type Locator, type Page } from "@playwright/test";
import { appWindow } from "./os";
import { generationDecisions } from "./decisions";

test.beforeEach(generationDecisions);

const counter = (name: string, label: string) => ({
  name,
  state: { n: 0 },
  view: [
    ["text", "$n"],
    ["button", label, [["increment", "n", 1]]],
  ],
});

async function ask(page: Page, text: string) {
  await page.getByLabel("Prompt").fill(text);
  await page.getByLabel("Prompt").press("Enter");
  await expect(page.getByLabel("Prompt")).toHaveValue("");
}

const wallpaper = (page: Page) => page.mouse.click(1000, 470);

/** The resting position, once the opening animation has finished. */
async function box(window: Locator) {
  await window.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  return (await window.boundingBox())!;
}

test("windows float side by side, the focused one receives requests and positions survive reload", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const definitions = [counter("Water", "Drink"), counter("Scores", "Point")];
  const requests: { definition?: { name: string } }[] = [];
  await page.route("**/api/generate", (route) => {
    requests.push(route.request().postDataJSON());
    const definition = definitions.shift() ?? { ...counter("Water", "Sip"), name: "Water" };
    return route.fulfill({ json: { definition, ms: 1 } });
  });
  await page.goto("/");
  await ask(page, "Track water");
  await wallpaper(page);
  await ask(page, "Keep score");

  const water = appWindow(page, "Water");
  const scores = appWindow(page, "Scores");
  await expect(water).toBeVisible();
  await expect(scores).toBeVisible();
  const prompt = page.getByLabel("Prompt");
  await expect(prompt).toHaveAttribute("placeholder", /Scores/);

  // New windows cascade, so only Water's top edge peeks out until it is raised.
  const peek = await box(water);
  await page.mouse.click(peek.x + peek.width / 2, peek.y + 8);
  await expect(prompt).toHaveAttribute("placeholder", /Water/);
  await water.getByRole("button", { name: "Drink" }).click();
  await expect(water.getByText("1", { exact: true })).toBeVisible();
  await ask(page, "Rename the button to Sip");
  expect(requests[2].definition?.name).toBe("Water");
  await expect(water.getByRole("button", { name: "Sip" })).toBeVisible();
  await expect(scores.getByRole("button", { name: "Point" })).toBeVisible();

  const title = water.getByRole("heading", { name: "Water" });
  const before = await box(water);
  const grip = (await title.boundingBox())!;
  await page.mouse.move(grip.x + 5, grip.y + 5);
  await page.mouse.down();
  await page.mouse.move(grip.x - 95, grip.y + 85, { steps: 5 });
  await page.mouse.up();
  const moved = await box(water);
  expect(moved.x).toBeCloseTo(before.x - 100, 0);
  expect(moved.y).toBeCloseTo(before.y + 80, 0);

  await page.reload();
  const restored = await box(water);
  expect(restored.x).toBeCloseTo(moved.x, 0);
  expect(restored.y).toBeCloseTo(moved.y, 0);
  await expect(water.getByText("1", { exact: true })).toBeVisible();

  await wallpaper(page);
  await expect(prompt).toHaveAttribute("placeholder", /new app/);
  await scores.getByRole("button", { name: "Close Scores" }).click();
  await expect(scores).toHaveCount(0);
  await expect(water).toBeVisible();
});

test("swiping up from the dock opens the app drawer and Back closes it", async ({ page }) => {
  await page.route("**/api/generate", (r) =>
    r.fulfill({ json: { definition: counter("Water", "Drink"), ms: 1 } }),
  );
  await page.setViewportSize({ width: 1024, height: 600 });
  await page.goto("/");
  await ask(page, "Track water");
  const dock = (await page.getByRole("button", { name: "Apps", exact: true }).boundingBox())!;
  await page.mouse.move(dock.x + dock.width / 2, dock.y + dock.height / 2);
  await page.mouse.down();
  await page.mouse.move(dock.x + dock.width / 2, dock.y - 80, { steps: 4 });
  await page.mouse.up();
  const drawer = page.getByRole("dialog", { name: "Apps" });
  await expect(drawer.getByRole("button", { name: "Open Water" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("forma:home")));
  await expect(drawer).toHaveCount(0);
  await expect(appWindow(page, "Water")).toBeVisible();
});
