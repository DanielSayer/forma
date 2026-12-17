import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { suite } from "./cases/index.ts";
import { revision, start } from "./src/endpoint.ts";
import { checkLimit, parseOptions, plannedRequests, preflight } from "./src/plan.ts";
import { write, type Meta } from "./src/report.ts";
import { trials } from "./src/trials.ts";
import type { Split } from "./src/types.ts";

const here = dirname(fileURLToPath(import.meta.url));
const { values: args } = parseArgs({
  options: {
    split: { type: "string", default: "dev" },
    cases: { type: "string" },
    limit: { type: "string" },
    repeats: { type: "string", default: "1" },
    retries: { type: "string", default: "0" },
    provider: { type: "string", default: "openai" },
    model: { type: "string" },
    commit: { type: "string" },
    "expect-commit": { type: "string" },
    "max-requests": { type: "string" },
    "input-usd-per-mtok": { type: "string" },
    "output-usd-per-mtok": { type: "string" },
    "dry-run": { type: "boolean", default: false },
    "allow-paid": { type: "boolean", default: false },
    "allow-dirty": { type: "boolean", default: false },
    repo: { type: "string", default: resolve(here, "..") },
    out: { type: "string" },
  },
});

const { repeats, retries, provider, maxRequests, rates } = parseOptions(args);
const dryRun = args["dry-run"];
// The API key path is billed per token and plan calls consume usage limits.
if (!args["allow-paid"] && !dryRun)
  throw Error(`--provider ${provider} can incur cost or use plan limits. Pass --allow-paid.`);
// Session handles stay out of argv, where process listings and shell history expose them.
const session = provider === "chatgpt" ? process.env.FORMA_EVAL_SESSION : undefined;
if (provider === "chatgpt" && !dryRun && (!session || !args.model))
  throw Error("--provider chatgpt needs FORMA_EVAL_SESSION set and --model.");

const ids = args.cases?.split(",");
const selected = suite
  .filter(({ split }) => args.split === "all" || split === (args.split as Split))
  .filter(({ test }) => !ids || ids.includes(test.id))
  .slice(0, args.limit ? Number(args.limit) : undefined);
if (!selected.length) throw Error("No cases selected");

const planned = plannedRequests(selected.length, repeats, retries);
console.log(preflight(planned, selected.length, repeats, retries));
if (dryRun) process.exit(0);
checkLimit(planned, maxRequests);

const repo = resolve(args.repo);
const source = revision(repo, args.commit);
const expected = args["expect-commit"];
// Other work can move HEAD between runs; a baseline must measure the revision it names.
if (expected && !source.commit.startsWith(expected))
  throw Error(`Expected ${expected} but ${repo} is at ${source.commit}.`);
if (source.dirty && !args["allow-dirty"])
  throw Error("Measured sources have uncommitted changes. Commit them or pass --allow-dirty.");

const runId = new Date().toISOString().replace(/[:.]/g, "-");
const out = resolve(args.out ?? join(here, "results", runId));
mkdirSync(out, { recursive: true });
const log = join(out, "attempts.jsonl");
writeFileSync(log, "", { flag: "wx" });

const endpoint = await start(repo);
const request = (prompt: string, definition?: unknown) =>
  endpoint.generate({ prompt, definition, provider, session, model: args.model });

const meta: Meta = {
  runId,
  startedAt: new Date().toISOString(),
  provider,
  model: args.model,
  ...source,
  split: args.split,
  cases: selected.map(({ test }) => test.id),
  repeats,
  retries,
  maxRequests: maxRequests!,
  rates,
  node: process.version,
};
const saveMeta = () => writeFileSync(join(out, "meta.json"), JSON.stringify(meta, null, 2));
saveMeta();
console.log(`Run ${runId}: ${selected.length} cases × ${repeats} → ${out}`);

const plan = { runId, provider, selected, repeats, retries, maxRequests: maxRequests! };
const result = await trials(plan, endpoint.runtime, request, (record) => {
  if (record.model && meta.model !== record.model) {
    meta.model = record.model;
    saveMeta();
  }
  appendFileSync(log, JSON.stringify(record) + "\n");
  const verdict = record.failed ? `${record.failed}: ${record.reason?.split("\n")[0]}` : "pass";
  if (record.split === "dev")
    console.log(
      `${record.case} r${record.repeat} a${record.attempt} ${record.wallMs}ms ${record.output ?? "?"}tok ${verdict}`,
    );
}).finally(() => endpoint.close());

if (result.abort) {
  meta.abort = result.abort;
  saveMeta();
}
console.log("\n" + write(out, meta, result.attempts));
if (result.abort) {
  console.error(
    `Aborted (${result.abort.kind}): ${result.abort.reason}. Partial results in ${out}`,
  );
  process.exitCode = 1;
}
