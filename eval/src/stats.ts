import type { Attempt } from "./types.ts";

// Use the arithmetic median and nearest rank for the upper tail.
export function percentile(values: number[], p: number): number | undefined {
  if (!values.length) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  if (p === 50 && sorted.length % 2 === 0)
    return (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];
}

const rate = (hits: number, total: number) => (total ? hits / total : undefined);
const defined = (values: (number | undefined)[]) =>
  values.filter((v): v is number => typeof v === "number");

export type Summary = {
  trials: number;
  attempts: number;
  firstPassStructural?: number;
  firstPassValid?: number;
  validWithinRetries?: number;
  behaviour?: number;
  firstPassBehaviour?: number;
  preservation?: number;
  meanAttempts?: number;
  failures: Record<string, number>;
  latencyMs: { median?: number; p95?: number };
  timeToValidMs: { median?: number; p95?: number };
  tokens: { input?: number; output?: number; outputMedian?: number; outputP95?: number };
};

// A trial is one case at one repeat. Its final attempt is the first valid one or the last.
export function summarise(attempts: Attempt[]): Summary {
  const trials = new Map<string, Attempt[]>();
  for (const a of attempts) {
    const key = `${a.case}#${a.repeat}`;
    trials.set(key, [...(trials.get(key) ?? []), a]);
  }
  const groups = [...trials.values()].map((g) => g.sort((a, b) => a.attempt - b.attempt));
  const first = groups.map((g) => g[0]);
  const final = groups.map((g) => g.find((a) => a.valid) ?? g[g.length - 1]);
  const edits = final.filter((a) => a.edit && a.valid);
  const failures: Record<string, number> = {};
  for (const a of first) if (a.failed) failures[a.failed] = (failures[a.failed] ?? 0) + 1;
  const latency = defined(first.map((a) => a.wallMs));
  const toValid = groups
    .filter((g) => g.some((a) => a.valid))
    .map((g) => g.slice(0, g.findIndex((a) => a.valid) + 1).reduce((t, a) => t + a.wallMs, 0));
  const output = defined(attempts.map((a) => a.output));
  return {
    trials: groups.length,
    attempts: attempts.length,
    firstPassStructural: rate(
      first.filter((a) => a.valid || a.failed === "semantic").length,
      first.length,
    ),
    firstPassValid: rate(first.filter((a) => a.valid).length, first.length),
    validWithinRetries: rate(final.filter((a) => a.valid).length, final.length),
    firstPassBehaviour: rate(first.filter((a) => a.behaved).length, first.length),
    behaviour: rate(final.filter((a) => a.behaved).length, final.length),
    preservation: rate(edits.filter((a) => a.preserved).length, edits.length),
    meanAttempts: rate(attempts.length, groups.length),
    failures,
    latencyMs: { median: percentile(latency, 50), p95: percentile(latency, 95) },
    timeToValidMs: { median: percentile(toValid, 50), p95: percentile(toValid, 95) },
    tokens: {
      input: defined(attempts.map((a) => a.input)).reduce((t, n) => t + n, 0),
      output: output.reduce((t, n) => t + n, 0),
      outputMedian: percentile(output, 50),
      outputP95: percentile(output, 95),
    },
  };
}
