import { test, expect } from "@playwright/test";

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
  await page.getByRole("button", { name: /AI settings/ }).click();
  const providers = page.getByLabel("AI provider");
  await expect(providers).toHaveValue("openai");
  await expect(providers.locator("option")).toHaveText(["ChatGPT plan", "OpenAI API"]);

  await providers.selectOption("chatgpt");
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Build app")).toBeDisabled();
  await page.getByRole("button", { name: /AI settings/ }).click();
  await expect(page.getByRole("button", { name: "Continue with ChatGPT" })).toBeVisible();
  const response = await request.post("/api/generate", {
    headers: { Origin: baseURL! },
    data: { prompt: "Example", provider: "chatgpt", session: "invalid", model: "unavailable" },
  });
  expect(response.ok()).toBe(false);
  expect((await response.json()).error).toContain("Reconnect");
  await providers.selectOption("openai");
  await expect(page.getByRole("dialog").getByText(/API usage is billed separately/)).toBeVisible();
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
  await page.goto("/");
  await page.getByRole("button", { name: /AI settings/ }).click();
  await page.getByLabel("AI provider").selectOption("openai");
  await page.keyboard.press("Escape");
  await page.getByLabel("Prompt").fill("A timer");
  await page.getByLabel("Build app").click();
  await page.getByRole("button", { name: "Tick" }).click();
  await expect(page.locator("fieldset")).toContainText("1");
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
  await page.getByRole("button", { name: "AI settings, First" }).click();
  await expect(page.getByText("person@example.org")).toBeVisible();
  await page.getByLabel("ChatGPT model").selectOption("two");
  await page.reload();
  await expect(page.getByRole("button", { name: "AI settings, Second" })).toBeVisible();
  await expect(page.getByText("person@example.org")).not.toBeVisible();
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
  await expect(other.getByRole("button", { name: "AI settings, First" })).toBeVisible();
  await page.getByRole("button", { name: "AI settings, First" }).click();
  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(other.getByRole("button", { name: "AI settings, ChatGPT plan" })).toBeVisible();
  await other.reload();
  await expect(other.getByRole("button", { name: "AI settings, OpenAI API" })).toBeVisible();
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

  await expect(page.getByRole("button", { name: "AI settings, OpenAI API" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Rain" })).toBeVisible();
  await page.getByRole("button", { name: "Rain" }).click();
  await page.getByLabel("Prompt").fill("Add a reset button");
  await page.getByLabel("Send request").click();
  await expect.poll(() => requests.length).toBe(2);
  expect(requests.map((r) => r.provider)).toEqual(["openai", "openai"]);
  expect(requests[1].session).toBeUndefined();

  await page.getByRole("button", { name: "AI settings, OpenAI API" }).click();
  await page.getByLabel("AI provider").selectOption("chatgpt");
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
