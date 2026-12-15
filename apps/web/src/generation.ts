import { apiUrl, unreachable } from "./device";
import type { Result } from "./Inspector";

/** Asks the local development server to generate, as the browser build does. */
export async function generateOnServer(body: Record<string, unknown>): Promise<Result> {
  const response = await fetch(apiUrl("generate"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => {
    throw Error(unreachable);
  });
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw Error("Start Forma with pnpm dev for local generation.");
  const data: Result = await response.json();
  if (!response.ok) throw Error(data.error ?? "Generation failed. Try again.");
  return data;
}
