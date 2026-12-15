import type { Page } from "@playwright/test";

/** An open app window on the desktop. */
export const appWindow = (page: Page, name: string) =>
  page.getByRole("region", { name: name + " window" });

export const widget = (page: Page, name: string) =>
  page.getByRole("listitem", { name: name + " widget" });

export async function openSettings(page: Page) {
  await page.getByRole("button", { name: "Settings" }).click();
}

/** Shows the inspector in app windows, as the Settings toggle does. */
export async function developerMode(page: Page) {
  await page.addInitScript(() => localStorage.setItem("forma.developer", "true"));
}

export async function openFromApps(page: Page, name: string) {
  await page.getByRole("button", { name: "Apps", exact: true }).click();
  await page.getByRole("button", { name: "Open " + name }).click();
}
