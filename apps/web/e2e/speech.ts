import { expect, type Page } from "@playwright/test";
interface Speech {
  finish(text: string): void;
  fail(message: string): void;
  progress(text: string, level: number): void;
  processing(): void;
  spoken: string[];
  outputError?: string;
}
declare global {
  interface Window {
    speech: Speech;
  }
}

export async function mockSpeech(page: Page) {
  await page.addInitScript(() => {
    let emit: (event: { state: string; text?: string; level?: number }) => void;
    window.speech = {
      spoken: [],
      finish() {},
      fail() {},
      progress(text, level) {
        emit({ state: "listening", text, level });
      },
      processing() {
        emit({ state: "processing" });
      },
    };
    Object.assign(window, {
      Capacitor: {
        PluginHeaders: [
          {
            name: "FormaVoice",
            methods: [
              { name: "addListener", rtype: "callback" },
              ...["removeListener", "cancel", "listen", "speak"].map((name) => ({
                name,
                rtype: "promise",
              })),
            ],
          },
        ],
        nativeCallback(_plugin: string, _method: string, _options: unknown, callback: typeof emit) {
          emit = callback;
          return "listener";
        },
        async nativePromise(_plugin: string, method: string, options: { text: string }) {
          if (method === "speak") {
            if (window.speech.outputError) throw Error(window.speech.outputError);
            window.speech.spoken.push(options.text);
          }
          // Allow a late final result even after a cancellation.
          if (method === "listen")
            return new Promise((resolve, reject) => {
              window.speech.finish = (text) => resolve({ text });
              window.speech.fail = (message) => reject(Error(message));
              emit({ state: "listening" });
            });
        },
      },
    });
  });
}

export const start = (page: Page) => page.getByRole("button", { name: "Start voice command" });
export const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("forma.library.v1")!));
export const spoken = (page: Page) => page.evaluate(() => window.speech.spoken);
export async function say(page: Page, text: string) {
  await start(page).click();
  await expect(page.getByText("Listening…")).toBeVisible();
  await page.evaluate((value) => window.speech.finish(value), text);
  await expect(start(page)).toBeVisible();
}
