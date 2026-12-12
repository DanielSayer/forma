import { expect, test } from "@playwright/test";

test("the browser shell mounts", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Forma" })).toBeVisible();
});
