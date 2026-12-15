import { apiUrl, unreachable } from "./device";
import type { Result } from "./Inspector";

async function postToServer(path: string, body: Record<string, unknown>, fallback: string) {
  const response = await fetch(apiUrl(path), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => {
    throw Error(unreachable);
  });
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw Error("Start Forma with pnpm dev for local generation.");
  const data = await response.json();
  if (!response.ok) throw Error(data?.error ?? fallback);
  return data;
}

/** Asks the local development server to generate, as the browser build does. */
export function generateOnServer(body: Record<string, unknown>): Promise<Result> {
  return postToServer("generate", body, "Generation failed. Try again.");
}

/** Asks the local development server for a validated conversational decision. */
export function decideOnServer(
  body: { input: unknown } & Record<string, unknown>,
): Promise<unknown> {
  return postToServer("decide", body, "The assistant could not answer. Try again.");
}
