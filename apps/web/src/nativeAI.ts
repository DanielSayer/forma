import { registerPlugin } from "@capacitor/core";
import type { Result } from "./Inspector";
import type { PlanStatus, Source } from "./ProviderSettings";

export type DeviceStatus = { apiKey: boolean; chatgpt: PlanStatus };

/**
 * The Android plugin that calls OpenAI from the tablet. It holds the API key and ChatGPT tokens
 * and only ever returns status and model output to the web view.
 */
export interface FormaAI {
  status(): Promise<DeviceStatus>;
  connectChatGPT(): Promise<void>;
  disconnectChatGPT(): Promise<{ error?: string }>;
  enterApiKey(): Promise<{ saved: boolean }>;
  removeApiKey(): Promise<void>;
  generate(options: {
    provider: Source;
    model: string;
    payload: string;
  }): Promise<{ raw: string; model: string; input?: number; output?: number }>;
}

export const formaAI = registerPlugin<FormaAI>("FormaAI");

/** The model the browser server uses for the separately billed API unless configured otherwise. */
export const apiModel = "gpt-5.4-mini";

export function failure(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * Builds the same structured request as the development server, has the tablet send it, then
 * decodes the reply with the shared schema so only a valid definition reaches the library.
 */
export async function generateOnDevice(
  plugin: FormaAI,
  request: { provider: Source; model: string; prompt: string; definition?: unknown },
): Promise<Result> {
  const start = performance.now();
  // Loaded on first use so the schema and its zod helpers stay out of the browser bundle.
  const { decode, directions, format } = await import("../server/structured");
  const payload = JSON.stringify({
    instructions: directions,
    input: [
      {
        role: "user",
        content: JSON.stringify({ request: request.prompt, definition: request.definition }),
      },
    ],
    text: { format },
  });
  let reply: Awaited<ReturnType<FormaAI["generate"]>>;
  try {
    reply = await plugin.generate({ provider: request.provider, model: request.model, payload });
  } catch (e) {
    throw Error(failure(e, "Generation failed. Try again."));
  }
  let definition: unknown;
  try {
    definition = decode(reply.raw);
  } catch {
    throw Error("OpenAI returned an invalid definition. Try simplifying the request.");
  }
  return { ...reply, definition, ms: Math.round(performance.now() - start) };
}
