import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import { loadEnv } from "vite";
import { start } from "../../../eval/src/endpoint.ts";
import { parseOptions } from "../../../eval/src/plan.ts";
import { fatal } from "../../../eval/src/score.ts";
import { usage } from "../../../eval/src/usage.ts";
import { percentile } from "../../../eval/src/stats.ts";
import { fixtures } from "../e2e/evaluation/fixtures.ts";
import { measure, type Measurement } from "../e2e/evaluation/measure.ts";
import { scenarios } from "../e2e/evaluation/scenarios.ts";
import { apiModel } from "../server/apiModel.ts";

const { values: args } = parseArgs({
  options: {
    "allow-paid": { type: "boolean" },
    fixture: { type: "boolean" },
    "max-requests": { type: "string" },
    "input-usd-per-mtok": { type: "string" },
    "output-usd-per-mtok": { type: "string" },
    repeats: { type: "string", default: "1" },
  },
});
const { maxRequests, rates, repeats } = parseOptions({ ...args, provider: "openai", retries: "0" });
if (!!args.fixture === !!args["allow-paid"]) throw Error("Choose either --fixture or --allow-paid");
if (!args.fixture && !maxRequests) throw Error("Set --max-requests for billed conversations");
const repo = resolve(import.meta.dirname, "../../..");
const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
const dirty = !!git("status", "--porcelain", "--", "apps/web", "packages", "eval");
if (!args.fixture && dirty) throw Error("Commit changes before measuring live conversations");
const env = loadEnv("development", join(repo, "apps/web"), ["OPENAI_", "FORMA_OPENAI_"]);
if (!args.fixture && !env.OPENAI_API_KEY) throw Error("Missing OPENAI_API_KEY");
const runId = "conversation-" + new Date().toISOString().replace(/[:.]/g, "-");
const out = join(repo, "eval/results", runId);
mkdirSync(join(repo, "eval/results"), { recursive: true });
mkdirSync(out);
const viewport = { width: 1024, height: 600 };
const meta = {
  runId,
  commit: git("rev-parse", "HEAD"),
  dirty,
  provider: args.fixture ? "fixture" : "openai",
  model: args.fixture ? "fixture" : env.FORMA_OPENAI_MODEL || apiModel,
  viewport,
  repeats,
  maxRequests,
  node: process.version,
  platform: process.platform,
};
const save = (name: string, value: unknown) =>
  writeFileSync(join(out, name), JSON.stringify(value, null, 2));
save("meta.json", meta);
console.log(out, meta.provider, meta.model);
const budget = { remaining: maxRequests ?? Number.MAX_SAFE_INTEGER };
const turns: Measurement[] = [];
const trials: { id: string; repeat: number; error?: string }[] = [];
const endpoint = await start(repo);
try {
  const browser = await chromium.launch();
  try {
    runs: for (let repeat = 1; repeat <= repeats; repeat++) {
      for (const scenario of scenarios) {
        const trial: { id: string; repeat: number; error?: string } = { id: scenario.id, repeat };
        trials.push(trial);
        const page = await browser.newPage({ viewport });
        page.setDefaultTimeout(8000);
        try {
          if (args.fixture) await fixtures(page);
          const turn = await measure(page, budget, (result) => {
            turns.push(result);
            appendFileSync(
              join(out, "turns.jsonl"),
              JSON.stringify({ ...trial, ...result }) + "\n",
            );
            console.log(
              trial.id,
              result.kind,
              result.elapsedMs,
              result.calls.length,
              result.error ?? "pass",
            );
          });
          await page.goto(endpoint.origin, { timeout: 30000 });
          await scenario.run(page, turn);
        } catch (e) {
          trial.error = String(e).slice(0, 1500);
          console.error(trial.id, trial.error);
          process.exitCode = 1;
          if (fatal({ status: 502, body: { error: trial.error }, wallMs: 0 }) || !budget.remaining)
            break runs;
        } finally {
          await page.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
} finally {
  await endpoint.close();
  const byKind = Object.fromEntries(
    [...new Set(turns.map((t) => t.kind))].map((kind) => {
      const group = turns.filter((t) => t.kind === kind);
      const times = group.flatMap((t) =>
        !t.error && t.elapsedMs !== undefined ? [t.elapsedMs] : [],
      );
      return [
        kind,
        {
          attempted: group.length,
          passed: times.length,
          medianMs: percentile(times, 50),
          p95Ms: percentile(times, 95),
        },
      ];
    }),
  );
  const summary = {
    ...meta,
    planned: repeats * scenarios.length,
    trials,
    byKind,
    usage: usage(
      turns.flatMap((t) => t.calls),
      args.fixture ? undefined : rates,
    ),
  };
  save("summary.json", summary);
  console.log(JSON.stringify(summary, null, 2));
}
