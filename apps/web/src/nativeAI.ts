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

export function failure(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

type Reply = Awaited<ReturnType<FormaAI["generate"]>>;
type Request = { provider: Source; model: string };

/** Has the tablet send one structured request built exactly as the development server builds it. */
async function send(
  plugin: FormaAI,
  request: Request,
  body: { instructions: string; content: string; format: unknown },
  fallback: string,
): Promise<Reply> {
  const payload = JSON.stringify({
    instructions: body.instructions,
    input: [{ role: "user", content: body.content }],
    text: { format: body.format },
  });
  try {
    return await plugin.generate({ provider: request.provider, model: request.model, payload });
  } catch (e) {
    throw Error(failure(e, fallback));
  }
}

/**
 * Builds the same structured request as the development server, has the tablet send it, then
 * decodes the reply with the shared schema so only a valid definition reaches the library.
 */
export async function generateOnDevice(
  plugin: FormaAI,
  request: Request & { prompt: string; definition?: unknown },
): Promise<Result> {
  const start = performance.now();
  // Loaded on first use so the schema and its zod helpers stay out of the browser bundle.
  const { decode, directions, format } = await import("../server/structured");
  const content = JSON.stringify({ request: request.prompt, definition: request.definition });
  const reply = await send(
    plugin,
    request,
    { instructions: directions, content, format },
    "Generation failed. Try again.",
  );
  let definition: unknown;
  try {
    definition = decode(reply.raw);
  } catch {
    throw Error("OpenAI returned an invalid definition. Try simplifying the request.");
  }
  return { ...reply, definition, ms: Math.round(performance.now() - start) };
}

/** Sends a conversational turn from the tablet and returns only a validated decision. */
export async function decideOnDevice(
  plugin: FormaAI,
  request: Request & { input: unknown },
): Promise<unknown> {
  const { decode, directions, format } = await import("../server/decision");
  const reply = await send(
    plugin,
    request,
    { instructions: directions, content: JSON.stringify(request.input), format },
    "The assistant could not answer. Try again.",
  );
  try {
    return decode(reply.raw);
  } catch {
    throw Error("OpenAI returned an invalid reply. Try again.");
  }
}
