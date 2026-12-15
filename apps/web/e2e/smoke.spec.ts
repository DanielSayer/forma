import { expect, test } from "@playwright/test";

test("the shell mounts with the assistant, apps and status bar", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByLabel("Prompt")).toBeVisible();
  await expect(page.getByRole("button", { name: "Apps", exact: true })).toBeVisible();
  await expect(page.getByRole("group", { name: "Status" })).toBeVisible();
});
