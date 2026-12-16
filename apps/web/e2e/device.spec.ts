import { test, expect, type Page } from "@playwright/test";

/**
 * Runs the UI as the Android app sees it: Capacitor reports a native platform and FormaAI calls
 * reach a stand-in for the Java plugin, which owns credentials and the HTTPS call to OpenAI.
 */
async function asTablet(page: Page, reply: string) {
  await page.route("**/api/**", (route) => {
    throw Error("The tablet must not use the development server: " + route.request().url());
  });
  await page.addInitScript((raw) => {
    type Call = { method: string; options: Record<string, unknown> };
    // Kept in session storage so the stand-in survives reloads, like the plugin's encrypted files.
    const tablet: {
      apiKey: boolean;
      account: string;
      pendingChecks: number;
      fail: string;
      calls: Call[];
    } = JSON.parse(sessionStorage.getItem("tablet") ?? "null") ?? {
      apiKey: false,
      account: "",
      pendingChecks: 0,
      fail: "",
      calls: [],
    };
    (window as unknown as { tablet: typeof tablet }).tablet = tablet;
    const methods: Record<string, (options: Record<string, unknown>) => unknown> = {
      status() {
        if (tablet.pendingChecks > 0 && --tablet.pendingChecks === 0)
          tablet.account = "sam@example.com";
        return {
          apiKey: tablet.apiKey,
          chatgpt: tablet.account
            ? {
                account: tablet.account,
                models: [
                  { id: "plan-fast", name: "Plan Fast" },
                  { id: "plan-deep", name: "Plan Deep" },
                ],
              }
            : tablet.pendingChecks
              ? { pending: true }
              : {},
        };
      },
      connectChatGPT() {
        tablet.pendingChecks = 2;
      },
      disconnectChatGPT() {
        tablet.account = "";
        return {};
      },
      enterApiKey() {
        tablet.apiKey = true;
        return { saved: true };
      },
      removeApiKey() {
        tablet.apiKey = false;
      },
      generate({ payload }) {
        if (tablet.fail) throw Error(tablet.fail);
        const body = JSON.parse(String(payload));
        if (body.text.format.name === "forma_decision") {
          const { request } = JSON.parse(body.input[0].content);
          return {
            raw: JSON.stringify({ decision: { tool: "create", instruction: request } }),
            model: "fixture-model",
          };
        }
        return { raw, model: "fixture-model", input: 50, output: 40 };
      },
    };
    Object.assign(window, {
      androidBridge: { postMessage() {} },
      Capacitor: {
        PluginHeaders: [
          {
            name: "FormaAI",
            methods: Object.keys(methods).map((name) => ({ name, rtype: "promise" })),
          },
        ],
        async nativePromise(plugin: string, method: string, options: Record<string, unknown>) {
          if (plugin !== "FormaAI") throw Error("Unknown plugin " + plugin);
          tablet.calls.push({ method, options });
          try {
            return methods[method](options ?? {});
          } finally {
            sessionStorage.setItem("tablet", JSON.stringify(tablet));
          }
        },
      },
    });
  }, reply);
}

const counter = JSON.stringify({
  name: "Stitches",
  state: [{ key: "count", value: 0 }],
  collections: [],
  schedules: [],
  view: [
    { display: "text", value: { op: "concat", args: ["Stitches: ", "$count"] } },
    { button: "Add stitch", actions: [{ action: "increment", target: "count", value: 1 }] },
  ],
});

type Generate = { provider: string; model: string; payload: string };
const generated = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { tablet: { calls: { method: string; options: unknown }[] } }
    ).tablet.calls
      .filter((c) => c.method === "generate")
      .map((c) => c.options),
  ) as Promise<Generate[]>;

test("the tablet signs in with ChatGPT and creates a working app without a computer", async ({
  page,
}) => {
  await asTablet(page, counter);
  await page.goto("/");
  await page.getByLabel("Prompt").fill("Count my stitches");
  await page.getByLabel("Build app").click();
  await expect(page.getByText(/Sign in with ChatGPT to ask Forma/)).toBeVisible();
  expect(await generated(page)).toHaveLength(0);

  await page.getByRole("button", { name: "Continue with ChatGPT" }).click();
  await expect(page.getByText(/Finish signing in to ChatGPT/)).toBeVisible();
  // The request runs by itself once sign-in completes, without asking again.
  const app = page.getByRole("region", { name: / window$/ });
  await app.getByRole("button", { name: "Add stitch" }).click();
  await expect(app.getByText("Stitches: 1")).toBeVisible();
  await expect(page.getByLabel("Prompt")).toHaveValue("");

  const [request] = await generated(page);
  expect(request).toMatchObject({ provider: "chatgpt", model: "plan-fast" });
  expect(JSON.parse(request.payload).input[0].content).toContain("Count my stitches");

  await page.getByRole("button", { name: "Settings" }).click();
  const settings = page.getByRole("dialog");
  await settings.getByText("Privacy and access").click();
  await expect(settings.getByText(/Forma sends your requests/)).toBeVisible();
  await expect(settings.getByText(/Anyone using this device/)).toBeVisible();
  await expect(settings.getByText("sam@example.com")).toBeVisible();
  await settings.getByLabel("ChatGPT model").selectOption("plan-deep");
  await page.reload();
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByLabel("ChatGPT model")).toHaveValue("plan-deep");
  await page.getByRole("dialog").getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByRole("button", { name: "Continue with ChatGPT" })).toBeVisible();
});

test("narrow Settings keeps provider and developer controls reachable after expanding privacy", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 560 });
  await asTablet(page, counter);
  await page.goto("/");
  const open = page.getByRole("button", { name: "Settings" });
  await open.click();
  const panel = page.getByRole("dialog");
  const api = panel.getByRole("radio", { name: "OpenAI API" });
  await api.check();
  await expect(panel.getByText("Not connected")).toBeVisible();
  const billing = panel.getByText(/API usage is billed separately/);
  await expect(billing).toBeHidden();
  await panel.getByText("Privacy and access").click();
  await expect(billing).toBeVisible();
  const developer = panel.getByRole("switch", { name: "Developer mode" });
  await developer.click();
  await expect(developer).toBeInViewport({ ratio: 1 });
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.reload();
  await open.click();
  await expect(api).toBeChecked();
  await expect(developer).toBeChecked();
});

test("a personal API key is added and removed natively and never falls back to ChatGPT", async ({
  page,
}) => {
  await asTablet(page, counter);
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  const settings = page.getByRole("dialog");
  await settings.getByRole("radio", { name: "OpenAI API" }).check();
  await expect(settings.getByText(/Pay per use/)).toBeVisible();
  await settings.getByRole("button", { name: "Add API key" }).click();
  await expect(settings.getByText("API key saved on this tablet")).toBeVisible();
  await expect(settings.getByLabel("API model ID")).toHaveValue("gpt-6-luna");
  await expect(settings.getByRole("textbox")).toHaveCount(1);
  await page.keyboard.press("Escape");

  await page.getByLabel("Prompt").fill("Count my stitches");
  await page.getByLabel("Build app").click();
  await expect(
    page.getByRole("region", { name: / window$/ }).getByText("Stitches: 0"),
  ).toBeVisible();
  expect((await generated(page))[0]).toMatchObject({ provider: "openai", model: "gpt-6-luna" });

  await page.getByRole("button", { name: "Settings" }).click();
  const model = settings.getByLabel("API model ID");
  await model.fill("bad model");
  await expect(settings.getByRole("button", { name: "Save model" })).toBeDisabled();
  await model.fill("  custom-model  ");
  await settings.getByRole("button", { name: "Save model" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(model).toHaveValue("custom-model");
  await page.keyboard.press("Escape");

  await page.evaluate(() => {
    (window as unknown as { tablet: { fail: string } }).tablet.fail =
      "OpenAI usage or rate limit reached. Check usage before retrying.";
  });
  await page.getByLabel("Prompt").fill("Count by twos instead");
  await page.getByLabel("Send request").click();
  await expect(page.getByText("OpenAI usage or rate limit reached")).toBeVisible();
  expect((await generated(page))[2]).toMatchObject({ provider: "openai", model: "custom-model" });
  expect(await generated(page)).toHaveLength(3);
  await expect(
    page.getByRole("region", { name: / window$/ }).getByText("Stitches: 0"),
  ).toBeVisible();

  await page.getByRole("button", { name: "Settings" }).click();
  await settings.getByRole("button", { name: "Reset to gpt-6-luna" }).click();
  await expect(model).toHaveValue("gpt-6-luna");
  await page.getByRole("dialog").getByRole("button", { name: "Remove API key" }).click();
  await expect(page.getByRole("button", { name: "Add API key" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByLabel("Prompt").fill("Count by twos instead");
  await page.getByLabel("Send request").click();
  await expect(page.getByText(/Add an OpenAI API key to ask Forma/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Add API key" })).toBeVisible();

  // Existing tools keep working locally without any provider.
  await page
    .getByRole("region", { name: / window$/ })
    .getByRole("button", { name: "Add stitch" })
    .click();
  await expect(
    page.getByRole("region", { name: / window$/ }).getByText("Stitches: 1"),
  ).toBeVisible();
  expect(await generated(page)).toHaveLength(3);
});
