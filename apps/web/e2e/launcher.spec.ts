import { expect, test, type Page } from "@playwright/test";
import { appWindow, openFromApps } from "./os";
import { generationDecisions } from "./decisions";

test.beforeEach(generationDecisions);

const counter = {
  name: "Stitches",
  state: { n: 0 },
  view: [
    ["text", ["concat", "Count: ", "$n"]],
    ["button", "Knit", [["increment", "n", 1]]],
  ],
};

async function create(page: Page) {
  await page.route("**/api/generate", (r) => r.fulfill({ json: { definition: counter, ms: 1 } }));
  await page.goto("/");
  await page.getByLabel("Prompt").fill("Count my stitches");
  await page.getByLabel("Prompt").press("Enter");
  await page.getByRole("button", { name: "Knit" }).click();
}

test("pressing Android Home or Back inside an app returns to Forma Home with data kept", async ({
  page,
}) => {
  await create(page);
  const home = () => page.evaluate(() => window.dispatchEvent(new Event("forma:home")));
  await home();
  await expect(appWindow(page, "Stitches")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Clock" })).toBeVisible();

  await page.getByRole("button", { name: "Apps", exact: true }).click();
  await home();
  await expect(page.getByRole("dialog", { name: "Apps" })).toHaveCount(0);

  await openFromApps(page, "Stitches");
  await expect(appWindow(page, "Stitches").getByText("Count: 1")).toBeVisible();
});

test("system bar insets keep Home controls clear of the bars without scrolling", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await create(page);
  await page.evaluate(() => window.dispatchEvent(new Event("forma:home")));
  await page.evaluate(() => {
    const style = document.documentElement.style;
    style.setProperty("--safe-area-inset-top", "24px");
    style.setProperty("--safe-area-inset-bottom", "48px");
  });
  const bell = await page.getByRole("button", { name: /^Reminders/ }).boundingBox();
  expect(bell!.y).toBeGreaterThanOrEqual(24);
  for (const name of ["Apps", "Settings"]) {
    const box = await page.getByRole("button", { name, exact: true }).boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(600 - 48);
  }
  expect(await page.evaluate(() => document.scrollingElement!.scrollHeight)).toBeLessThanOrEqual(
    600,
  );
});

test("creating an app without the server explains that it is unreachable", async ({ page }) => {
  await page.route("**/api/generate", (r) => r.abort());
  await page.goto("/");
  await page.getByLabel("Prompt").fill("Count my stitches");
  await page.getByLabel("Prompt").press("Enter");
  await expect(page.getByRole("alert")).toHaveText(
    "Cannot reach Forma. Start the development server and try again.",
  );
});
