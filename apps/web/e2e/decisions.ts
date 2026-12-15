import type { Page } from "@playwright/test";

/** For tests of generated tools where every connected request is a build or revision. */
export async function generationDecisions({ page }: { page: Page }) {
  await page.route("**/api/decide", (route) => {
    const { focused, request } = route.request().postDataJSON().input;
    const json = focused
      ? { tool: "edit", id: focused, instruction: request }
      : { tool: "create", instruction: request };
    return route.fulfill({ json });
  });
}

export async function askOffline(page: Page, text: string) {
  await page.context().setOffline(true);
  try {
    const prompt = page.getByLabel("Prompt");
    await prompt.fill(text);
    await prompt.press("Enter");
  } finally {
    await page.context().setOffline(false);
  }
}
