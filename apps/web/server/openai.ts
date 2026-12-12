import OpenAI from "openai";
import { decode, directions, format } from "./structured.ts";

export class ProviderError extends Error {}
export async function generateOpenAI(
  apiKey: string,
  model: string,
  prompt: string,
  definition: unknown,
  transport?: typeof fetch,
) {
  const client = new OpenAI({
    apiKey,
    baseURL: "https://api.openai.com/v1",
    maxRetries: 0,
    timeout: 120000,
    fetch: transport,
    organization: null,
    project: null,
  });
  const events = await client.responses.create({
    model,
    store: false,
    stream: true,
    instructions: directions,
    input: [{ role: "user", content: JSON.stringify({ request: prompt, definition }) }],
    text: { format },
  });
  for await (const event of events) {
    if (event.type === "response.failed" || event.type === "response.incomplete")
      throw new ProviderError(
        "Generation did not finish. Check model access and usage limits or simplify the request.",
      );
    if (event.type !== "response.completed") continue;
    const response = event.response;
    const parts = response.output.flatMap((item) => (item.type === "message" ? item.content : []));
    if (parts.some((part) => part.type === "refusal"))
      throw new ProviderError("The model declined this request. Try another description.");
    const raw = parts.map((part) => (part.type === "output_text" ? part.text : "")).join("");
    try {
      return {
        model: response.model,
        raw,
        definition: decode(raw),
        input: response.usage?.input_tokens,
        output: response.usage?.output_tokens,
      };
    } catch {
      throw new ProviderError(
        "OpenAI returned an invalid definition. Try simplifying the request.",
      );
    }
  }
  throw new ProviderError("The response ended before generation completed.");
}

export function providerMessage(error: unknown) {
  if (error instanceof ProviderError) return error.message;
  if (error instanceof OpenAI.APIError) {
    if (error.status === 401)
      return "OpenAI rejected the credentials. Reconnect or check the API key.";
    if (error.status === 429)
      return "OpenAI usage or rate limit reached. Check usage before retrying.";
    if (error.status === 400)
      return "OpenAI rejected this structured request. Check model compatibility.";
    if (error.status === 403 || error.status === 404)
      return "This account cannot use the selected model.";
  }
  return "OpenAI request failed. Check your connection and try again.";
}
