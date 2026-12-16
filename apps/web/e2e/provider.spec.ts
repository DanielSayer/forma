import { test, expect } from "@playwright/test";
import { developerMode, openSettings } from "./os";
import { generationDecisions } from "./decisions";

test.beforeEach(generationDecisions);

test("local generation rejects cross-origin requests before inference", async ({ request }) => {
  const response = await request.post("/api/generate", {
    headers: { Origin: "https://example.org" },
    data: { prompt: "Generate" },
  });
  expect(response.status()).toBe(403);
});
test("empty prompts never reach the model", async ({ request, baseURL }) => {
  const response = await request.post("/api/generate", {
    headers: { Origin: baseURL! },
    data: { prompt: "  " },
  });
  expect(response.status()).toBe(400);
});

test("requests without OpenAI API or ChatGPT plan are refused before any model call", async ({
  request,
  baseURL,
}) => {
  for (const provider of ["ollama", undefined]) {
    const response = await request.post("/api/generate", {
      headers: { Origin: baseURL! },
      data: { prompt: "A rainy day counter", provider },
    });
    expect(response.status()).toBe(400);
    expect((await response.json()).error).toContain("Choose OpenAI API or ChatGPT plan");
  }
});

test("ChatGPT requires a connected session and never falls back to API billing", async ({
  page,
  request,
  baseURL,
}) => {
  await page.goto("/");
  await page.getByLabel("Prompt").fill("A rainy day counter");
  await openSettings(page);
  const providers = page.getByRole("radiogroup", { name: "AI provider" });
  await expect(providers.getByRole("radio", { name: "OpenAI API" })).toBeChecked();

  await providers.getByRole("radio", { name: "ChatGPT plan" }).check();
  await page.keyboard.press("Escape");
  let generations = 0;
  await page.route("**/api/generate", (r) => (generations++, r.abort()));
  await page.getByLabel("Build app").click();
  await expect(page.getByText(/Sign in with ChatGPT to ask Forma/)).toBeVisible();
  expect(generations).toBe(0);
  await page.unroute("**/api/generate");
  await openSettings(page);
  await expect(page.getByRole("button", { name: "Continue with ChatGPT" })).toBeVisible();
  const response = await request.post("/api/generate", {
    headers: { Origin: baseURL! },
    data: { prompt: "Example", provider: "chatgpt", session: "invalid", model: "unavailable" },
  });
  expect(response.ok()).toBe(false);
  expect((await response.json()).error).toContain("Reconnect");
  await providers.getByRole("radio", { name: "OpenAI API" }).check();
  await expect(
    page.getByRole("dialog").getByText(/API key configured on the Forma server/),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Prompt")).toHaveValue("A rainy day counter");
});

test("OpenAI preview uses the compiled definition while preserving raw output in the inspector", async ({
  page,
}) => {
  await page.route("**/api/generate", (route) => {
    expect(route.request().postDataJSON().provider).toBe("openai");
    return route.fulfill({
      json: {
        model: "fixture",
        raw: '{"name":"Raw output"}',
        definition: {
          name: "Timer",
          state: { count: 0 },
          view: [
            ["text", "$count"],
            ["button", "Tick", [["increment", "count", 1]]],
          ],
        },
        input: 78,
        output: 41,
        ms: 125,
      },
    });
  });
  await developerMode(page);
  await page.goto("/");
  await openSettings(page);
  await page.getByRole("radio", { name: "OpenAI API" }).check();
  await page.keyboard.press("Escape");
  await page.getByLabel("Prompt").fill("A timer");
  await page.getByLabel("Build app").click();
  await page.getByRole("button", { name: "Tick" }).click();
  await expect(page.getByRole("region", { name: / window$/ })).toContainText("1");
  await page.getByRole("button", { name: "Inspector" }).click();
  await expect(page.locator("aside")).toContainText("Raw output");
});

test("a connected model stays selected after reload without displaying the account in the workspace", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("forma.session", "test"));
  await page.route("**/api/session", (r) =>
    r.fulfill({
      json: {
        account: "person@example.org",
        models: [
          { id: "one", name: "First" },
          { id: "two", name: "Second" },
        ],
      },
    }),
  );
  await page.goto("/");
  await expect(page.getByText("person@example.org")).not.toBeVisible();
  await openSettings(page);
  await expect(page.getByText("person@example.org")).toBeVisible();
  await page.getByLabel("ChatGPT model").selectOption("two");
  await page.reload();
  await expect(page.getByText("person@example.org")).not.toBeVisible();
  await openSettings(page);
  await expect(page.getByLabel("ChatGPT model")).toHaveValue("two");
});

test("a new tab restores the connection and disconnect removes it across tabs", async ({
  page,
  context,
}) => {
  await context.route("**/api/session", (r) =>
    r.fulfill({ json: { account: "demo", models: [{ id: "one", name: "First" }] } }),
  );
  await context.route("**/api/disconnect", (r) => r.fulfill({ json: {} }));
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("forma.session", "local-test-handle"));
  await page.reload();
  const other = await context.newPage();
  await other.goto(page.url());
  await openSettings(other);
  await expect(other.getByText("demo")).toBeVisible();
  await openSettings(page);
  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(other.getByRole("button", { name: "Continue with ChatGPT" })).toBeVisible();
  await other.reload();
  await openSettings(other);
  await expect(other.getByRole("radio", { name: "OpenAI API" })).toBeChecked();
});

test("a browser that had chosen Ollama keeps its apps and ChatGPT session and uses the OpenAI API", async ({
  page,
}) => {
  const requests: { provider?: string; session?: string }[] = [];
  await page.route("**/api/session", (r) =>
    r.fulfill({ json: { account: "demo", models: [{ id: "one", name: "First" }] } }),
  );
  await page.route("**/api/generate", (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        definition: {
          name: "Rain",
          state: { days: 0 },
          view: [["button", "Rainy day", [["increment", "days", 1]]]],
        },
        ms: 1,
      },
    });
  });
  await page.goto("/");
  await page.getByLabel("Prompt").fill("A rainy day counter");
  await page.getByLabel("Build app").click();
  await page.getByRole("button", { name: "Rainy day" }).click();
  await page.evaluate(() => {
    localStorage.setItem("forma.session", "saved-handle");
    localStorage.setItem("forma.local", "true");
  });
  await page.reload();

  await expect(page.getByRole("button", { name: "Rainy day" })).toBeVisible();
  await page.getByLabel("Prompt").fill("Add a reset button");
  await page.getByLabel("Send request").click();
  await expect.poll(() => requests.length).toBe(2);
  expect(requests.map((r) => r.provider)).toEqual(["openai", "openai"]);
  expect(requests[1].session).toBeUndefined();

  await openSettings(page);
  await expect(page.getByRole("radio", { name: "OpenAI API" })).toBeChecked();
  await page.getByRole("radio", { name: "ChatGPT plan" }).check();
  await expect(page.getByText("demo")).toBeVisible();
});

test("a reply without a compiled definition installs nothing", async ({ page }) => {
  await page.route("**/api/generate", (route) =>
    route.fulfill({
      json: { raw: JSON.stringify({ name: "Loose", state: {}, view: [["text", "Hi"]] }), ms: 1 },
    }),
  );
  await page.goto("/");
  await page.getByLabel("Prompt").fill("A greeting");
  await page.getByLabel("Build app").click();
  await expect(page.getByRole("alert")).toContainText("Expected a name");
  await expect(page.getByText("Hi", { exact: true })).not.toBeVisible();
  await expect(page.getByLabel("Prompt")).toHaveValue("A greeting");
});

test("a request made before ChatGPT sign-in runs by itself once connected", async ({ page }) => {
  let checks = 0;
  const generations: Record<string, unknown>[] = [];
  await page.route("**/api/connect", (r) =>
    r.fulfill({ json: { session: "fresh", url: "about:blank#sign-in" } }),
  );
  await page.route("**/api/session", (r) =>
    r.fulfill({
      json:
        ++checks < 2
          ? { pending: true }
          : { account: "demo", models: [{ id: "one", name: "First" }] },
    }),
  );
  await page.route("**/api/generate", (route) => {
    generations.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        definition: {
          name: "Rain",
          state: { days: 0 },
          view: [["button", "Rainy day", [["increment", "days", 1]]]],
        },
        ms: 1,
      },
    });
  });
  await page.goto("/");
  await openSettings(page);
  await page.getByRole("radio", { name: "ChatGPT plan" }).check();
  await page.keyboard.press("Escape");

  await page.getByLabel("Prompt").fill("A rainy day counter");
  await page.getByLabel("Build app").click();
  const popup = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Continue with ChatGPT" }).click();
  await (await popup).close();

  await expect(page.getByRole("button", { name: "Rainy day" })).toBeVisible();
  await expect(page.getByLabel("Prompt")).toHaveValue("");
  expect(generations).toEqual([
    { prompt: "A rainy day counter", provider: "chatgpt", session: "fresh", model: "one" },
  ]);
});
