import { scenarios } from "./evaluation/scenarios";
import { fixtures } from "./evaluation/fixtures";

import { expect, test } from "@playwright/test";
import { measure, type Measurement } from "./evaluation/measure";

test("a rendered turn counts both calls, reports missing usage and stops before exceeding the cap", async ({
  page,
}) => {
  let requests = 0;
  await page.route(/\/api\/(decide|generate)$/, (route) => {
    requests++;
    if (route.request().url().endsWith("decide"))
      return route.fulfill({
        headers: { "X-Forma-Usage": JSON.stringify({ model: "fixture", input: 50, output: 9 }) },
        json: { tool: "create", instruction: "Count loads" },
      });
    return route.fulfill({
      json: {
        definition: {
          name: "Laundry",
          state: { loads: 0 },
          view: [
            ["text", "Loads: $loads"],
            ["button", "Wash", [["increment", "loads", 1]]],
          ],
        },
      },
    });
  });
  const results: Measurement[] = [];
  const turn = await measure(page, { remaining: 2 }, (result) => results.push(result));
  await page.goto("/");
  await turn("create", "Count loads", async () => {
    await page.getByRole("button", { name: "Wash", exact: true }).click();
    await expect(page.getByText("Loads: 1")).toBeVisible();
  });
  expect(results[0].calls).toEqual([
    { endpoint: "/api/decide", status: 200, model: "fixture", input: 50, output: 9 },
    { endpoint: "/api/generate", status: 200 },
  ]);
  expect(results[0].reply).toContain("Created Laundry");
  expect(results[0].visibleApp).toContain("Loads: 0");
  expect(results[0].elapsedMs).toBeGreaterThan(0);
  await expect(turn("question", "How many?", async () => {})).rejects.toThrow(
    "Request limit reached",
  );
  expect(requests).toBe(2);
  expect(results[1]).toMatchObject({ calls: [], error: "Request limit reached" });
});

for (const scenario of scenarios) {
  test("rendered evaluation with simulated provider: " + scenario.id, async ({ page }) => {
    await fixtures(page);
    const budget = { remaining: 32 };
    const results: Measurement[] = [];
    const turn = await measure(page, budget, (result) => results.push(result));
    await page.goto("/");
    await scenario.run(page, turn);
    expect(results.map((r) => r.kind)).toEqual(
      expect.arrayContaining(["create", "action", "question", "edit", "unsupported"]),
    );
    expect(results.find((r) => r.kind === "action")?.calls).toHaveLength(3);
  });
}
