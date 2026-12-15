import { expect, test, type Page } from "@playwright/test";
import { appWindow, openFromApps, openSettings } from "./os";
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

async function build(page: Page, definitions: object[]) {
  await page.route("**/api/generate", (route) =>
    route.fulfill({
      json: {
        model: "fixture",
        definition: definitions.shift(),
        input: 1,
        output: 1,
        ms: 1,
      },
    }),
  );
}

/** Creates an app, optionally pins it from its window, then closes the window. */
async function generate(page: Page, prompt: string, pin = false) {
  await page.getByLabel("Prompt").fill(prompt);
  await page.getByLabel("Prompt").press("Enter");
  await expect(page.getByLabel("Prompt")).toHaveValue("");
  if (pin) await page.getByRole("button", { name: "Pin to Home" }).click();
  await page.getByRole("button", { name: /^Close / }).click();
}

test.use({ locale: "en-GB", timezoneId: "Europe/London", hasTouch: true });

test("a tablet keeps the pinned value, action, launcher and assistant in reach", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await page.clock.setFixedTime(new Date("2026-12-14T09:41:00Z"));
  await build(page, [counter("Stitches", "Knit")]);
  await page.goto("/");
  await generate(page, "Count my stitches");

  const clock = page.getByRole("region", { name: "Clock" });
  await expect(clock).toContainText("09:41");
  await expect(clock).toContainText("Monday 14 December");
  await expect(page.getByText("Pin an app to keep it on Home.")).toBeVisible();

  await page.getByRole("button", { name: "Apps", exact: true }).click();
  await page.getByRole("button", { name: "Manage Stitches" }).click();
  await page.getByRole("button", { name: "Pin to Home" }).click();
  await page.getByRole("button", { name: "Close apps" }).click();

  const widget = page.getByRole("listitem", { name: "Stitches widget" });
  const knit = widget.getByRole("button", { name: "Knit" });
  await knit.tap();
  await knit.tap();
  await expect(widget.getByText("2", { exact: true })).toBeVisible();
  await expect(widget.getByRole("toolbar")).toHaveCount(0);

  await page.reload();
  for (const target of [
    widget.getByText("2", { exact: true }),
    widget.getByRole("button", { name: "Knit" }),
    page.getByRole("button", { name: "Apps", exact: true }),
    page.getByLabel("Prompt"),
    page.getByRole("button", { name: "Send request" }),
  ]) {
    await expect(target).toBeInViewport({ ratio: 1 });
  }

  const value = widget.getByText("2", { exact: true });
  expect(
    await value.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
  ).toBeGreaterThanOrEqual(36);
  for (const target of [knit, widget.getByRole("button", { name: "Expand Stitches" })]) {
    const box = await target.boundingBox();
    expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(44);
  }

  await openSettings(page);
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.context().setOffline(true);
  await page.getByLabel("Prompt").fill("Add three stitches");
  await page.getByRole("button", { name: "Send request" }).tap();
  await expect(widget.getByText("5", { exact: true })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("status").filter({ hasText: /Stitches/i })).toBeInViewport({
    ratio: 1,
  });
  await expect(page.getByLabel("Prompt")).toBeInViewport({ ratio: 1 });

  await widget.getByRole("button", { name: "Expand Stitches" }).click();
  const app = appWindow(page, "Stitches");
  await expect(app.getByRole("heading", { level: 2, name: "Stitches" })).toBeVisible();
  await expect(app.getByText("5", { exact: true })).toBeInViewport({ ratio: 1 });
});

test("a long phone checklist keeps its progress and expand control in reach", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const name = "Packing list for our family camping trip to the mountains this summer";
  await build(page, [
    {
      name,
      state: {
        items: ["Socks", "Shoes", "Towel", "Hat", "Swimmers", "Sunglasses", "Sunscreen", "Keys"],
      },
      view: [["repeat", "items", [["checkbox", "$item", "$item"]]]],
    },
  ]);
  await page.goto("/");
  await generate(page, "Create a packing list", true);
  await page.reload();

  const widget = page.getByRole("listitem", { name: name + " widget" });
  await expect(widget.getByRole("checkbox", { name: "Socks" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Edit Home" })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const keys = widget.getByRole("checkbox", { name: "Keys" });
  await keys.evaluate((el) => el.scrollIntoView({ block: "nearest" }));
  await keys.tap();
  await expect(keys).toBeChecked();
  const expand = widget.getByRole("button", { name: "Expand " + name });
  await expect(expand).toBeInViewport({ ratio: 1 });
  await expect(widget.getByText("1 of 8 completed")).toBeInViewport({ ratio: 1 });
  await expect(page.getByLabel("Prompt")).toBeInViewport({ ratio: 1 });
  await expand.tap();
  const app = appWindow(page, name);
  await expect(app.getByRole("heading", { level: 2, name })).toBeVisible();
  await expect(app.getByRole("checkbox", { name: "Keys" })).toBeChecked();
});

test("widgets reorder, resize and unpin with touch-sized controls at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await build(page, [counter("Water", "Drink"), counter("Scores", "Point")]);
  await page.goto("/");
  await generate(page, "Track water", true);
  await generate(page, "Keep score", true);
  await page.getByRole("button", { name: "Edit Home" }).click();

  const widgets = page.locator(".home-widget");
  const order = () => widgets.evaluateAll((items) => items.map((li) => li.ariaLabel));
  expect(await order()).toEqual(["Water widget", "Scores widget"]);
  await expect(page.getByRole("button", { name: "Move Water earlier" })).toBeDisabled();

  await page.getByRole("button", { name: "Move Scores earlier" }).click();
  await expect.poll(order).toEqual(["Scores widget", "Water widget"]);

  const large = page.getByRole("button", { name: "Large Scores widget" });
  await large.click();
  await expect(large).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("listitem", { name: "Scores widget" })).toHaveAttribute(
    "data-size",
    "large",
  );

  const controls = page.getByRole("toolbar", { name: "Scores widget options" }).getByRole("button");
  for (const box of await controls.evaluateAll((buttons) =>
    buttons.map((b) => b.getBoundingClientRect()),
  ))
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  await page.getByRole("button", { name: "Unpin Water" }).click();
  await expect.poll(order).toEqual(["Scores widget"]);

  const scores = page.getByRole("listitem", { name: "Scores widget" });
  await scores.getByRole("button", { name: "Point" }).click();
  await expect(scores.getByText("1", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await openFromApps(page, "Water");
  await expect(appWindow(page, "Water").getByRole("heading", { level: 2 })).toBeInViewport({
    ratio: 1,
  });
});
