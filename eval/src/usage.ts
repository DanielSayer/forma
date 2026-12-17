import type { Attempt } from "./types.ts";

export type Rates = { inputUsdPerMTok: number; outputUsdPerMTok: number };

export type Usage = {
  requests: number;
  // Requests whose reply reported both input and output token counts.
  reported: number;
  // Failed, aborted or timed-out requests may still have consumed tokens.
  unreported: number;
  tokens: { input: number; output: number };
  rates?: Rates;
  // Covers reported tokens only, so it is a lower bound whenever `unreported` is positive.
  estimatedUsd?: number;
  lowerBound: boolean;
};

type Spent = Pick<Attempt, "input" | "output">;
const known = (a: Spent) => typeof a.input === "number" && typeof a.output === "number";

// `unrecorded` holds sent requests that left no attempt, such as the one that aborted a run.
export function usage(attempts: Spent[], rates?: Rates, unrecorded: Spent[] = []): Usage {
  const sent = [...attempts, ...unrecorded];
  const reported = sent.filter(known);
  const tokens = {
    input: reported.reduce((t, a) => t + a.input!, 0),
    output: reported.reduce((t, a) => t + a.output!, 0),
  };
  const requests = sent.length;
  const unreported = requests - reported.length;
  const estimatedUsd = rates
    ? (tokens.input * rates.inputUsdPerMTok + tokens.output * rates.outputUsdPerMTok) / 1e6
    : undefined;
  return {
    requests,
    reported: reported.length,
    unreported,
    tokens,
    rates,
    estimatedUsd,
    lowerBound: unreported > 0,
  };
}

const usd = (n: number) => `$${n < 1 ? n.toFixed(4) : n.toFixed(2)}`;

export function describeUsage(u: Usage): string {
  const lines = [
    `${u.requests} generation requests: ${u.reported} reported ${u.tokens.input} input / ${u.tokens.output} output tokens, ${u.unreported} with unknown usage.`,
  ];
  if (u.rates && u.estimatedUsd !== undefined) {
    const at = `${usd(u.rates.inputUsdPerMTok)} input / ${usd(u.rates.outputUsdPerMTok)} output per million tokens`;
    const bound = u.lowerBound
      ? `, a lower bound because ${u.unreported} request${u.unreported === 1 ? "" : "s"} reported no usage`
      : "";
    lines.push(
      `Estimated cost ${usd(u.estimatedUsd)} at user-supplied ${at}${bound}. Cached input discounts are not applied. Check the provider's billing for actual charges.`,
    );
  } else lines.push("Cost not estimated: no token rates were supplied.");
  return lines.join(" ");
}
