import { expect, test, type Page } from "@playwright/test";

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
  await page.evaluate(() => window.dispatchEvent(new Event("forma:home")));
  await expect(page.getByRole("button", { name: "Edit Home" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Knit" })).toHaveCount(0);

  await page.getByRole("button", { name: "Open Stitches" }).click();
  await expect(page.getByText("Count: 1")).toBeVisible();
});

test("system bar insets keep Home controls clear of the bars without scrolling", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await create(page);
  await page.getByRole("button", { name: "Home", exact: true }).click();
  await page.evaluate(() => {
    const style = document.documentElement.style;
    style.setProperty("--safe-area-inset-top", "24px");
    style.setProperty("--safe-area-inset-bottom", "48px");
  });
  const header = await page.locator("header").boundingBox();
  expect(header?.y).toBe(24);
  const prompt = await page.getByLabel("Prompt").boundingBox();
  expect(prompt!.y + prompt!.height).toBeLessThanOrEqual(600 - 48);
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
