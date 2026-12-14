import { expect, test, type Page } from "@playwright/test";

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
        raw: JSON.stringify(definitions.shift()),
        input: 1,
        output: 1,
        ms: 1,
      },
    }),
  );
}

async function generate(page: Page, prompt: string) {
  await page.getByLabel("Prompt").fill(prompt);
  await page.getByLabel("Prompt").press("Enter");
  await expect(page.getByLabel("Prompt")).toHaveValue("");
  await page.getByRole("button", { name: "Home", exact: true }).click();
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
  await expect(page.getByText("Choose Edit Home to pin an app here.")).toBeVisible();

  await page.getByRole("button", { name: "Edit Home" }).click();
  await page.getByRole("button", { name: "Pin Stitches to Home" }).click();
  await page.getByRole("button", { name: "Done" }).click();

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
    page.getByRole("button", { name: "Open Stitches" }),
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

  for (const name of [/AI settings/, /Inspector/]) {
    await page.getByRole("button", { name }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
  }

  await page.getByLabel("Prompt").fill("Add three stitches");
  await page.getByRole("button", { name: "Send request" }).tap();
  await expect(widget.getByText("5", { exact: true })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("status").filter({ hasText: /Stitches/i })).toBeInViewport({
    ratio: 1,
  });
  await expect(page.getByLabel("Prompt")).toBeInViewport({ ratio: 1 });

  await widget.getByRole("button", { name: "Expand Stitches" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Stitches" })).toBeVisible();
  await expect(page.getByText("5", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Clock" })).toHaveCount(0);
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
  await generate(page, "Create a packing list");
  await page.getByRole("button", { name: "Edit Home" }).tap();
  await page.getByRole("button", { name: "Pin " + name + " to Home" }).tap();
  await page.getByRole("button", { name: "Done" }).tap();
  await page.reload();

  const widget = page.getByRole("listitem", { name: name + " widget" });
  await expect(widget.getByRole("checkbox", { name: "Socks" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Edit Home" })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const keys = page.getByRole("checkbox", { name: "Keys" });
  await keys.evaluate((el) => el.scrollIntoView({ block: "nearest" }));
  await keys.tap();
  await expect(keys).toBeChecked();
  const expand = widget.getByRole("button", { name: "Expand " + name });
  await expect(expand).toBeInViewport({ ratio: 1 });
  await expect(widget.getByText("1 of 8 completed")).toBeInViewport({ ratio: 1 });
  await expect(page.getByLabel("Prompt")).toBeInViewport({ ratio: 1 });
  await expand.tap();
  await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  await expect(keys).toBeChecked();
});

test("widgets reorder, resize and unpin with touch-sized controls at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await build(page, [counter("Water", "Drink"), counter("Scores", "Point")]);
  await page.goto("/");
  await generate(page, "Track water");
  await generate(page, "Keep score");

  await page.getByRole("button", { name: "Edit Home" }).click();
  await page.getByRole("button", { name: "Pin Water to Home" }).click();
  await page.getByRole("button", { name: "Pin Scores to Home" }).click();
  await expect(page.getByRole("button", { name: "Remove Water from Home" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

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

  for (const width of [768, 320]) {
    await page.setViewportSize({ width, height: 800 });
    const launcher = page.getByRole("button", { name: "Open Scores" });
    await launcher.evaluate((el) => el.scrollIntoView({ block: "end" }));
    const icon = await launcher.boundingBox();
    const prompt = await page.getByLabel("Prompt").boundingBox();
    expect(icon!.y + icon!.height).toBeLessThanOrEqual(prompt!.y);
  }
  const controls = page.getByRole("toolbar", { name: "Scores widget options" }).getByRole("button");
  for (const box of await controls.evaluateAll((buttons) =>
    buttons.map((b) => b.getBoundingClientRect()),
  ))
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  await page.getByRole("button", { name: "Unpin Water" }).click();
  await expect.poll(order).toEqual(["Scores widget"]);
  await expect(page.getByRole("button", { name: "Open Water" })).toBeVisible();

  const scores = page.getByRole("listitem", { name: "Scores widget" });
  await scores.getByRole("button", { name: "Point" }).click();
  await expect(scores.getByText("1", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Open Water" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Water" })).toBeVisible();
});
