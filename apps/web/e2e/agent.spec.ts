import { expect, test } from "@playwright/test";
import { openApp } from "@forma/runtime";
import { mockSpeech, saved, say, spoken } from "./speech";
import { appWindow, openFromApps } from "./os";
import { openSettings } from "./os";

test.beforeEach(async ({ page }) => {
  await mockSpeech(page);
  const apps = [
    {
      name: "Game night",
      state: { score: 5 },
      view: [
        ["text", "$score"],
        ["button", "Point", [["increment", "score", 1]]],
      ],
    },
    {
      name: "Dog meals",
      state: { fed: false, privateNote: "do not share" },
      view: [["checkbox", "Breakfast today", "fed"]],
    },
    { name: "Removed", state: {}, view: [["text", "Hi"]] },
  ];
  const entries = apps.map((app, i) => ({
    ...openApp(app),
    id: String(i),
    name: app.name,
    version: 1,
    history: [],
    deleted: i === 2,
  }));
  await page.addInitScript(
    (raw) => {
      if (!localStorage.getItem("forma.library.v1")) localStorage.setItem("forma.library.v1", raw);
    },
    JSON.stringify({ format: 1, entries, active: "0", widgets: [], reminders: [] }),
  );
  await page.goto("/");
});

test("an online spoken question prompts for connection when signed out", async ({ page }) => {
  await openSettings(page);
  await page.getByRole("radio", { name: "ChatGPT plan" }).check();
  await page.keyboard.press("Escape");
  const before = await saved(page);
  await say(page, "What does my hydration tally look like so far?");
  await expect(page.getByText(/Sign in with ChatGPT to ask Forma/)).toBeVisible();
  expect(await saved(page)).toEqual(before);
});

test("Settings fully covers the assistant, sign-in reply and dock", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await openSettings(page);
  await page.getByRole("radio", { name: "ChatGPT plan" }).check();
  await page.keyboard.press("Escape");
  await say(page, "What does my hydration tally look like so far?");
  await expect(page.getByText(/Sign in with ChatGPT to ask Forma/)).toBeVisible();
  await openSettings(page);
  const panel = page.getByRole("dialog", { name: "Settings" });
  for (const width of [1024, 390]) {
    await page.setViewportSize({ width, height: 800 });
    // Hiding the desktop behind an opaque panel should leave every panel pixel unchanged.
    const expected = await panel.screenshot({
      animations: "disabled",
      style: "#root { visibility: hidden }",
    });
    const actual = await panel.screenshot({ animations: "disabled" });
    expect(actual.equals(expected), `Desktop visible through Settings at ${width}px`).toBe(true);
  }
  await panel.getByRole("radio", { name: "OpenAI API" }).check();
  await expect(panel.getByRole("radio", { name: "OpenAI API" })).toBeChecked();
});

test("voice and text share context across a closed tracker and a new app without editing the focused game", async ({
  page,
}) => {
  const question = "Has the pup had breakfast yet?";
  const followUp = "I just gave it to her.";
  const build = "I'd like a separate place to keep my gym sessions.";
  await page.route("**/api/decide", (route) => {
    const { input } = route.request().postDataJSON();
    expect(input.focused).toBe("0");
    expect(input.apps.map((app: { name: string }) => app.name)).toEqual([
      "Game night",
      "Dog meals",
    ]);
    expect(JSON.stringify(input)).not.toMatch(/privateNote|do not share|Point|Removed/);
    const id = "1";
    if (input.request === build)
      return route.fulfill({ json: { tool: "create", instruction: build } });
    if (input.request === followUp)
      expect(input.recent.at(-1)).toMatchObject({ request: question, id });
    if (!input.observations[id])
      return route.fulfill({
        json: { tool: "inspect", intent: input.request === followUp ? "act" : "read", ids: [id] },
      });
    const breakfast = input.observations[id].controls[0];
    expect(breakfast).toMatchObject({ label: "Breakfast today", checked: false });
    if (input.request === question)
      return route.fulfill({ json: { tool: "answer", id, message: "Breakfast isn't checked." } });
    if (!input.afterAction)
      return route.fulfill({
        json: { tool: "act", id, steps: [{ control: breakfast.id, value: "true", times: 1 }] },
      });
    expect(input.afterAction.result.controls[0].checked).toBe(true);
    return route.fulfill({ json: { tool: "answer", id, message: "Breakfast is checked." } });
  });
  await page.route("**/api/generate", (route) => {
    expect(route.request().postDataJSON()).toEqual({ prompt: build, provider: "openai" });
    return route.fulfill({
      json: { definition: { name: "Gym", state: {}, view: [["text", "Training log"]] } },
    });
  });
  const before = await saved(page);
  await say(page, question);
  expect(await spoken(page)).toEqual(["Breakfast isn't checked."]);
  expect(await saved(page)).toEqual(before);
  const prompt = page.getByLabel("Prompt");
  await prompt.fill(followUp);
  await prompt.press("Enter");
  await expect(page.getByText("Breakfast is checked.")).toBeVisible();
  await expect(appWindow(page, "Dog meals")).toHaveCount(0);
  expect((await saved(page)).active).toBe("0");
  await say(page, build);
  await expect(appWindow(page, "Gym")).toBeVisible();
  expect(await spoken(page)).toEqual(["Breakfast isn't checked.", "Created Gym."]);
  const after = await saved(page);
  expect(after.entries[0]).toEqual(before.entries[0]);
  expect(after.entries[1]).toMatchObject({ state: { fed: true }, version: 1 });
  await page.reload();
  await openFromApps(page, "Dog meals");
  await expect(page.getByLabel("Breakfast today")).toBeChecked();
});

test("a spoken definition change waits for approval and targets the named app", async ({
  page,
}) => {
  const before = await saved(page);
  await page.route("**/api/decide", (r) =>
    r.fulfill({ json: { tool: "edit", id: "1", instruction: "Add supper" } }),
  );
  let builds = 0;
  await page.route("**/api/generate", (r) => {
    builds++;
    const { definition } = r.request().postDataJSON();
    expect(definition.name).toBe("Dog meals");
    return r.fulfill({
      json: { definition: { ...definition, view: [...definition.view, ["text", "Supper"]] } },
    });
  });
  await say(page, "Add supper to the dog tracker");
  expect(await saved(page)).toEqual(before);
  expect(builds).toBe(0);
  await page.getByRole("button", { name: "Update app" }).click();
  await expect(page.getByText("Updated Dog meals.")).toBeVisible();
  const after = await saved(page);
  expect(after.entries[0]).toEqual(before.entries[0]);
  expect(after.entries[1].version).toBe(2);
  expect(after.active).toBe("0");
});
