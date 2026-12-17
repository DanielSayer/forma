import OpenAI from "openai";
import type { ResponseFormatTextConfig } from "openai/resources/responses/responses";
import * as decision from "./decision.ts";
import { decode, directions, format } from "./structured.ts";

export class ProviderError extends Error {}

type ReportUsage = (usage: { model: string; input?: number; output?: number }) => void;

/** Streams one stored-nothing structured response and returns its text once complete. */
async function respond(
  apiKey: string,
  model: string,
  request: { instructions: string; content: string; format: ResponseFormatTextConfig },
  transport?: typeof fetch,
  reportUsage?: ReportUsage,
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
    instructions: request.instructions,
    input: [{ role: "user", content: request.content }],
    text: { format: request.format },
  });
  for await (const event of events) {
    if (event.type === "response.failed" || event.type === "response.incomplete")
      throw new ProviderError(
        "Generation did not finish. Check model access and usage limits or simplify the request.",
      );
    if (event.type !== "response.completed") continue;
    const response = event.response;
    reportUsage?.({
      model: response.model,
      input: response.usage?.input_tokens,
      output: response.usage?.output_tokens,
    });
    const parts = response.output.flatMap((item) => (item.type === "message" ? item.content : []));
    if (parts.some((part) => part.type === "refusal"))
      throw new ProviderError("The model declined this request. Try another description.");
    return {
      model: response.model,
      raw: parts.map((part) => (part.type === "output_text" ? part.text : "")).join(""),
      input: response.usage?.input_tokens,
      output: response.usage?.output_tokens,
    };
  }
  throw new ProviderError("The response ended before generation completed.");
}

export async function generateOpenAI(
  apiKey: string,
  model: string,
  prompt: string,
  definition: unknown,
  transport?: typeof fetch,
  reportUsage?: ReportUsage,
) {
  const reply = await respond(
    apiKey,
    model,
    { instructions: directions, content: JSON.stringify({ request: prompt, definition }), format },
    transport,
    reportUsage,
  );
  try {
    return { ...reply, definition: decode(reply.raw) };
  } catch {
    throw new ProviderError("OpenAI returned an invalid definition. Try simplifying the request.");
  }
}

/** Asks the model what a conversational request should do; returns only a validated decision. */
export async function decideOpenAI(
  apiKey: string,
  model: string,
  input: unknown,
  transport?: typeof fetch,
  reportUsage?: ReportUsage,
) {
  const reply = await respond(
    apiKey,
    model,
    {
      instructions: decision.directions,
      content: JSON.stringify(input),
      format: decision.format,
    },
    transport,
    reportUsage,
  );
  try {
    return decision.decode(reply.raw);
  } catch {
    throw new ProviderError("OpenAI returned an invalid reply. Try again.");
  }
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
