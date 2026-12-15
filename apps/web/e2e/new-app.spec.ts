import { expect, test } from "@playwright/test";
import { askOffline } from "./decisions";

test("asking for a new app keeps the open tool separate and private", async ({ page }) => {
  const definitions = [
    {
      name: "Journal",
      state: { draft: "" },
      view: [["input", "Notes", "draft"]],
    },
    { name: "Tasks", state: {}, view: [["text", "No tasks"]] },
  ];
  const requests: object[] = [];
  await page.route("**/api/decide", (route) =>
    route.fulfill({
      json: { tool: "create", instruction: route.request().postDataJSON().input.request },
    }),
  );
  await page.route("**/api/generate", (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({ json: { definition: definitions.shift(), ms: 1 } });
  });
  await page.goto("/");
  const prompt = page.getByLabel("Prompt");
  await prompt.fill("Make a journal");
  await prompt.press("Enter");
  await page.getByLabel("Notes").fill("Keep this draft");
  await prompt.fill("Create a new app for tasks");
  await prompt.press("Enter");
  await expect(page.getByText("No tasks")).toBeVisible();
  expect(requests[1]).not.toHaveProperty("definition");
  await page.reload();
  await askOffline(page, "Open Journal");
  await expect(page.getByLabel("Notes")).toHaveValue("Keep this draft");
});
