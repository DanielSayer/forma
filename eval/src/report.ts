import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { summarise, type Summary } from "./stats.ts";
import type { Abort, Attempt } from "./types.ts";
import { describeUsage, usage, type Rates } from "./usage.ts";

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
  // Absent from reports written before these fields existed.
  rates?: Rates;
  abort?: Abort;
  [key: string]: unknown;
};

function stopped(abort: Abort, excluded: number): string {
  const trial = `${abort.case} repeat ${abort.repeat}`;
  const kept = excluded
    ? `, excluding ${excluded} earlier attempt${excluded === 1 ? "" : "s"}`
    : "";
  return `**Aborted** after ${abort.requests} requests (${abort.kind}): ${abort.reason.split("\n")[0]} Results are partial. The unfinished trial ${trial} is left out of the rates${kept}.`;
}

export function write(out: string, meta: Meta, attempts: Attempt[]) {
  const { abort } = meta;
  // A trial cut short before its retries ran would understate validity within retries.
  const unfinished = (a: Attempt) => a.case === abort?.case && a.repeat === abort.repeat;
  const finished = abort ? attempts.filter((a) => !unfinished(a)) : attempts;
  const groups = group(finished);
  // The aborting request left no attempt but was still sent. A limit abort sent nothing.
  const spent = usage(attempts, meta.rates, abort && abort.kind !== "limit" ? [abort] : []);
  writeFileSync(join(out, "summary.json"), JSON.stringify({ meta, groups, usage: spent }, null, 2));
  const heading = `${meta.provider} ${meta.model} at ${meta.commit.slice(0, 7)} (sources ${meta.sources}${meta.dirty ? ", dirty" : ""})`;
  const notice = abort ? `${stopped(abort, attempts.length - finished.length)}\n\n` : "";
  const markdown = `# Evaluation ${meta.runId}\n\n${heading}\n\n${notice}${table(groups)}\n\n${describeUsage(spent)}\n\n${cases(finished)}\n`;
  writeFileSync(join(out, "summary.md"), markdown);
  return `${table(groups)}\n\n${describeUsage(spent)}`;
}
