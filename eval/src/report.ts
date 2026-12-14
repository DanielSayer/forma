import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { summarise, type Summary } from "./stats.ts";
import type { Attempt } from "./types.ts";

export type Groups = Record<string, Summary>;

// Gap cases probe unsupported capabilities, so they never count toward headline rates.
export function group(attempts: Attempt[]): Groups {
  const core = attempts.filter((a) => !a.gap);
  const groups: Record<string, Attempt[]> = {
    all: core,
    dev: core.filter((a) => a.split === "dev"),
    heldout: core.filter((a) => a.split === "heldout"),
    create: core.filter((a) => !a.edit),
    edit: core.filter((a) => a.edit),
    gap: attempts.filter((a) => a.gap),
  };
  return Object.fromEntries(
    Object.entries(groups)
      .filter(([, list]) => list.length)
      .map(([name, list]) => [name, summarise(list)]),
  );
}

const pct = (n?: number) => (n === undefined ? "–" : `${Math.round(n * 100)}%`);
const sec = (n?: number) => (n === undefined ? "–" : `${(n / 1000).toFixed(1)}s`);
const num = (n?: number) => (n === undefined ? "–" : String(Math.round(n * 100) / 100));

export function table(groups: Groups): string {
  const rows: [string, (s: Summary) => string][] = [
    ["Trials", (s) => String(s.trials)],
    ["First-pass structural", (s) => pct(s.firstPassStructural)],
    ["First-pass valid", (s) => pct(s.firstPassValid)],
    ["Valid within retries", (s) => pct(s.validWithinRetries)],
    ["First-pass behaviour", (s) => pct(s.firstPassBehaviour)],
    ["Behaviour within retries", (s) => pct(s.behaviour)],
    ["Preservation (valid edits)", (s) => pct(s.preservation)],
    ["Mean attempts", (s) => num(s.meanAttempts)],
    ["Latency median (first attempt)", (s) => sec(s.latencyMs.median)],
    ["Latency p95 (first attempt)", (s) => sec(s.latencyMs.p95)],
    ["Time to valid median", (s) => sec(s.timeToValidMs.median)],
    ["Time to valid p95", (s) => sec(s.timeToValidMs.p95)],
    ["Output tokens median", (s) => num(s.tokens.outputMedian)],
    ["Output tokens p95", (s) => num(s.tokens.outputP95)],
    ["Total tokens in / out", (s) => `${s.tokens.input} / ${s.tokens.output}`],
    [
      "First-attempt failures",
      (s) =>
        Object.entries(s.failures)
          .map(([k, v]) => `${k} ${v}`)
          .join(", ") || "none",
    ],
  ];
  const names = Object.keys(groups);
  return [
    `| Metric | ${names.join(" | ")} |`,
    `| --- | ${names.map(() => "---").join(" | ")} |`,
    ...rows.map(
      ([label, cell]) => `| ${label} | ${names.map((n) => cell(groups[n])).join(" | ")} |`,
    ),
  ].join("\n");
}

// One line per case: passes per repeat, so flaky and consistently failing cases stand out.
export function cases(attempts: Attempt[]): string {
  const byCase = new Map<string, Attempt[]>();
  for (const a of attempts) byCase.set(a.case, [...(byCase.get(a.case) ?? []), a]);
  const lines = [
    "| Case | Split | Trials | Valid | Behaved | First failure |",
    "| --- | --- | --- | --- | --- | --- |",
  ];
  for (const [id, list] of byCase) {
    const repeats = new Set(list.map((a) => a.repeat));
    const final = [...repeats].map((r) => {
      const trial = list.filter((a) => a.repeat === r).sort((a, b) => a.attempt - b.attempt);
      return trial.find((a) => a.valid) ?? trial[trial.length - 1];
    });
    const failure = final.find((a) => a.failed);
    const reason = failure
      ? `${failure.failed}: ${(failure.reason ?? "").split("\n")[0].slice(0, 90)}`
      : "";
    lines.push(
      `| ${id}${list[0].gap ? " (gap)" : ""} | ${list[0].split} | ${final.length} | ${final.filter((a) => a.valid).length} | ${final.filter((a) => a.behaved).length} | ${reason.replaceAll("|", "\\|")} |`,
    );
  }
  return lines.join("\n");
}

export type Meta = {
  runId: string;
  provider: string;
  model?: string;
  commit: string;
  sources: string;
  dirty: boolean;
  [key: string]: unknown;
};

export function write(out: string, meta: Meta, attempts: Attempt[]) {
  const groups = group(attempts);
  writeFileSync(join(out, "summary.json"), JSON.stringify({ meta, groups }, null, 2));
  const heading = `${meta.provider} ${meta.model} at ${meta.commit.slice(0, 7)} (sources ${meta.sources}${meta.dirty ? ", dirty" : ""})`;
  const markdown = `# Evaluation ${meta.runId}\n\n${heading}\n\n${table(groups)}\n\n${cases(attempts)}\n`;
  writeFileSync(join(out, "summary.md"), markdown);
  return groups;
}
