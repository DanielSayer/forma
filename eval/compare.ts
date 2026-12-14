import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Groups } from "./src/report.ts";
import type { Summary } from "./src/stats.ts";

// Prints headline metrics for a run beside a baseline, e.g.
// node eval/compare.ts eval/results/<run> eval/baselines/74404b1-ollama-gpt-oss-20b
const [candidate, baseline] = process.argv.slice(2).map((dir) => {
  const { meta, groups } = JSON.parse(readFileSync(join(resolve(dir), "summary.json"), "utf8"));
  return { meta, groups: groups as Groups };
});
if (!candidate || !baseline) throw Error("Usage: compare.ts <run> <baseline>");

const metrics: [string, (s: Summary) => number | undefined, "rate" | "ms" | "n"][] = [
  ["First-pass structural", (s) => s.firstPassStructural, "rate"],
  ["First-pass valid", (s) => s.firstPassValid, "rate"],
  ["Valid within retries", (s) => s.validWithinRetries, "rate"],
  ["First-pass behaviour", (s) => s.firstPassBehaviour, "rate"],
  ["Behaviour within retries", (s) => s.behaviour, "rate"],
  ["Preservation", (s) => s.preservation, "rate"],
  ["Latency median", (s) => s.latencyMs.median, "ms"],
  ["Latency p95", (s) => s.latencyMs.p95, "ms"],
  ["Output tokens median", (s) => s.tokens.outputMedian, "n"],
];
const show = (v: number | undefined, kind: string) =>
  v === undefined
    ? "–"
    : kind === "rate"
      ? `${Math.round(v * 100)}%`
      : kind === "ms"
        ? `${(v / 1000).toFixed(1)}s`
        : String(v);

console.log(
  `Candidate ${candidate.meta.model} ${candidate.meta.commit.slice(0, 7)} (${candidate.meta.sources})`,
);
console.log(
  `Baseline  ${baseline.meta.model} ${baseline.meta.commit.slice(0, 7)} (${baseline.meta.sources})`,
);
if (JSON.stringify(candidate.meta.cases) !== JSON.stringify(baseline.meta.cases))
  console.warn("Case selections differ, so rates are not directly comparable.");
for (const name of ["all", "dev", "heldout", "create", "edit"]) {
  const [c, b] = [candidate.groups[name], baseline.groups[name]];
  if (!c || !b) continue;
  console.log(`\n${name}: ${c.trials} vs ${b.trials} trials`);
  for (const [label, read, kind] of metrics)
    console.log(
      `  ${label.padEnd(26)} ${show(read(c), kind).padStart(6)}  vs ${show(read(b), kind).padStart(6)}`,
    );
}
