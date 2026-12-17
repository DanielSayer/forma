import type { Rates } from "./usage.ts";

export type Options = {
  repeats: string;
  retries: string;
  provider: string;
  "max-requests"?: string;
  "input-usd-per-mtok"?: string;
  "output-usd-per-mtok"?: string;
};

const count = (text: string) => (/^\d+$/.test(text) ? Number(text) : NaN);

function rate(name: string, text: string): number {
  const value = Number(text);
  if (!text.trim() || !Number.isFinite(value) || value < 0)
    throw Error(`--${name} must be a non-negative number of US dollars`);
  return value;
}

// Validates options that need no cases, before anything is selected or started.
export function parseOptions(options: Options) {
  if (!["0", "1"].includes(options.retries)) throw Error("Choose zero or one retry");
  const repeats = count(options.repeats);
  if (!Number.isSafeInteger(repeats) || repeats < 1)
    throw Error("Expected a positive repeat count");
  const provider = options.provider;
  if (provider !== "openai" && provider !== "chatgpt") throw Error("Unknown provider");
  const limit = options["max-requests"];
  const maxRequests = limit === undefined ? undefined : count(limit);
  if (maxRequests !== undefined && !(Number.isSafeInteger(maxRequests) && maxRequests > 0))
    throw Error("--max-requests must be a positive whole number");
  const input = options["input-usd-per-mtok"];
  const output = options["output-usd-per-mtok"];
  let rates: Rates | undefined;
  if ((input === undefined) !== (output === undefined))
    throw Error("Pass both --input-usd-per-mtok and --output-usd-per-mtok, or neither");
  if (input !== undefined && output !== undefined) {
    // Plan calls draw on subscription limits, so per-token prices would invent a cost.
    if (provider !== "openai") throw Error("Token rates apply only to --provider openai");
    rates = {
      inputUsdPerMTok: rate("input-usd-per-mtok", input),
      outputUsdPerMTok: rate("output-usd-per-mtok", output),
    };
  }
  return { repeats, retries: Number(options.retries), provider, maxRequests, rates };
}

// Each trial sends one request plus at most one retry.
export const plannedRequests = (cases: number, repeats: number, retries: number) =>
  cases * repeats * (retries + 1);

export function checkLimit(planned: number, maxRequests: number | undefined) {
  if (maxRequests === undefined)
    throw Error(
      `This run can send up to ${planned} generation requests. Pass --max-requests ${planned} to approve.`,
    );
  if (maxRequests < planned)
    throw Error(
      `This run can send up to ${planned} generation requests, above --max-requests ${maxRequests}. Select fewer cases, repeats or retries.`,
    );
}

export function preflight(planned: number, cases: number, repeats: number, retries: number) {
  return `Up to ${planned} generation requests: ${cases} cases × ${repeats} repeats × ${retries + 1} attempts. Output tokens are not capped, so cost cannot be bounded in advance.`;
}
