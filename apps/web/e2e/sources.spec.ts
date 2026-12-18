import { expect, test, type Page } from "@playwright/test";
import { widget, openSettings, appWindow } from "./os";
const weather = {
  source: "forecast",
  parameters: [{ key: "place", value: "Brisbane" }],
  field: "temperature",
  operation: "first",
  label: "Brisbane",
  groupBy: null,
  goal: null,
};
const distance = {
  source: "runs",
  parameters: [{ key: "period", value: "week" }],
  field: "km",
  operation: "sum",
  label: "This week",
  goal: 40,
  groupBy: null,
};
async function ask(page: Page, text: string) {
  const prompt = page.getByLabel("Prompt");
  await prompt.fill(text);
  await prompt.press("Enter");
}
test("one-off readings, mixed widget, refresh, edit, reload and disconnect", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  let connected = true,
    km = 12.34,
    decisions = 0;
  await page.route("**/api/coros/**", (route) => {
    const url = route.request().url();
    if (url.endsWith("/disconnect")) {
      connected = false;
      return route.fulfill({ json: { revoked: true } });
    }
    if (url.endsWith("/status")) return route.fulfill({ json: { connected } });
    if (!connected) return route.fulfill({ status: 401, json: {} });
    const { start, end } = route.request().postDataJSON();
    return route.fulfill({
      json: {
        runs: [
          { date: start, km },
          { date: end, km: 5 },
        ],
      },
    });
  });
  await page.route("https://geocoding-api.open-meteo.com/**", (route) =>
    route.fulfill({ json: { results: [{ latitude: -27, longitude: 153, name: "Brisbane" }] } }),
  );
  await page.route("https://api.open-meteo.com/**", (route) =>
    route.fulfill({
      json: {
        current: { temperature_2m: 26.5, weather_code: 0 },
        hourly: {},
        daily: {
          time: ["2026-12-18", "2026-12-19"],
          temperature_2m_max: [30, 31],
          temperature_2m_min: [16, 17],
          precipitation_probability_max: [40, 50],
        },
      },
    }),
  );
  await page.route("**/api/decide", (route) => {
    decisions++;
    const { input } = route.request().postDataJSON();
    expect(JSON.stringify(input)).not.toMatch(/17\.34|26\.5|12\.34/);
    if (decisions === 1) return route.fulfill({ json: { tool: "query", bindings: [weather] } });
    const id = input.apps[0]?.id ?? null;
    return route.fulfill({
      json: {
        tool: "dashboard",
        id,
        name: "Morning",
        pin: !id,
        bindings: [{ ...distance, goal: id ? 45 : 40 }, weather],
      },
    });
  });
  await page.goto("/");
  await ask(page, "What's the temperature in Brisbane?");
  await expect(page.getByText("Brisbane 26.5°C")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("forma.library.v1"))).toBeNull();
  await ask(page, "Pin that with my weekly running distance and a 40 km goal");
  const card = widget(page, "Morning");
  await expect(card.getByText("17.34 km")).toBeInViewport();
  await expect(card.getByText("26.5°C")).toBeInViewport();
  await expect(card.getByText(/22.66 km remaining/)).toBeVisible();
  await card.getByLabel("Expand Morning").click();
  const expanded = appWindow(page, "Morning");
  await expect(expanded.getByText("17.34 km")).toBeVisible();
  km = 15;
  await expanded.getByLabel("Refresh readings").click();
  await expect(expanded.getByText("20 km", { exact: true })).toBeVisible();
  await expanded.getByRole("button", { name: /Close/ }).click();
  await expect(card.getByText("20 km", { exact: true })).toBeVisible();
  expect(decisions).toBe(2);
  await ask(page, "Change the goal to 45 km");
  await expect(card.getByText(/45 km goal/)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 800 });
  await page.reload();
  await expect(card.getByText(/25 km remaining/)).toBeInViewport();
  expect(await page.evaluate(() => localStorage.getItem("forma.library.v1"))).not.toContain("26.5");
  await openSettings(page);
  await page.getByRole("button", { name: "Disconnect COROS" }).click();
  await expect(page.getByRole("button", { name: "Connect COROS", exact: true })).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(card.getByText(/Connect COROS in Settings/)).toBeVisible();
  await expect(card.getByText("20 km", { exact: true })).toHaveCount(0);
  await expect(card.getByText("26.5°C")).toBeVisible();
  expect(decisions).toBe(3);
});
