import type { Page, Request } from "@playwright/test";

type Call = {
  endpoint: string;
  status?: number;
  model?: string;
  input?: number;
  output?: number;
};
export type Measurement = {
  kind: string;
  prompt: string;
  calls: Call[];
  elapsedMs?: number;
  reply?: string;
  visibleApp?: string;
  error?: string;
};

export async function measure(
  page: Page,
  budget: { remaining: number },
  record: (result: Measurement) => void,
) {
  let current: Measurement | undefined;
  const calls = new Map<Request, Call>();
  await page.route(/\/api\/(decide|generate)$/, async (route) => {
    if (!current || budget.remaining <= 0) {
      if (current) current.error = "Request limit reached";
      return route.abort();
    }
    budget.remaining--;
    const request = route.request();
    const call: Call = { endpoint: new URL(request.url()).pathname };
    current.calls.push(call);
    calls.set(request, call);
    await route.fallback();
  });
  page.on("response", (response) => {
    const call = calls.get(response.request());
    if (!call) return;
    call.status = response.status();
    const header = response.headers()["x-forma-usage"];
    if (header) {
      const { model, input, output } = JSON.parse(header);
      Object.assign(call, { model, input, output });
    }
  });

  return async (kind: string, prompt: string, verify: () => Promise<void>) => {
    const result: Measurement = { kind, prompt, calls: [] };
    current = result;
    try {
      const field = page.getByLabel("Prompt", { exact: true });
      await field.fill(prompt);
      const start = performance.now();
      await field.press("Enter");
      // Wait for the first rendered result, excluding assertion retries, taps and reloads.
      await page.waitForFunction(
        () => {
          const input = document.querySelector<HTMLTextAreaElement>('[aria-label="Prompt"]');
          return (
            input && !input.disabled && (!input.value || document.querySelector('[role="alert"]'))
          );
        },
        undefined,
        { timeout: 390000 },
      );
      result.elapsedMs = Math.round(performance.now() - start);
      // Retain what the evaluator saw so a locator miss can be distinguished from a bad tool.
      result.reply = (await page.locator(".notice").allInnerTexts()).at(-1);
      result.visibleApp = (await page.getByRole("region", { name: / window$/ }).allInnerTexts())
        .join("\n")
        .slice(0, 2000);
      const alert = page.getByRole("alert").first();
      if (await alert.isVisible()) throw Error(await alert.innerText());
      if (!result.calls.length) throw Error("No connected request observed");
      await verify();
    } catch (error) {
      result.error ??= String(error).slice(0, 1500);
      throw Error(result.error);
    } finally {
      current = undefined;
      record(result);
    }
  };
}
