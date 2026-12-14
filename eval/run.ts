import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { suite } from "./cases/index.ts";
import { revision, start } from "./src/endpoint.ts";
import { table, write } from "./src/report.ts";
import { score } from "./src/score.ts";
import type { Attempt, Provider, Split } from "./src/types.ts";

const here = dirname(fileURLToPath(import.meta.url));
const { values: args } = parseArgs({
  options: {
    split: { type: "string", default: "dev" },
    cases: { type: "string" },
    limit: { type: "string" },
    repeats: { type: "string", default: "1" },
    retries: { type: "string", default: "0" },
    provider: { type: "string", default: "ollama" },
    model: { type: "string" },
    commit: { type: "string" },
    "expect-commit": { type: "string" },
    "allow-paid": { type: "boolean", default: false },
    "allow-dirty": { type: "boolean", default: false },
    repo: { type: "string", default: resolve(here, "..") },
    out: { type: "string" },
  },
});

if (!["0", "1"].includes(args.retries)) throw Error("Choose zero or one retry");
if (!Number.isSafeInteger(Number(args.repeats)) || Number(args.repeats) < 1)
  throw Error("Expected a positive repeat count");
const provider = args.provider as Provider;
if (!["ollama", "openai", "chatgpt"].includes(provider)) throw Error("Unknown provider");
// The API key path is billed per token and plan calls consume usage limits.
if (provider !== "ollama" && !args["allow-paid"])
  throw Error(`--provider ${provider} can incur cost or use plan limits. Pass --allow-paid.`);
// Session handles stay out of argv, where process listings and shell history expose them.
const session = provider === "chatgpt" ? process.env.FORMA_EVAL_SESSION : undefined;
if (provider === "chatgpt" && (!session || !args.model))
  throw Error("--provider chatgpt needs FORMA_EVAL_SESSION set and --model.");

const ids = args.cases?.split(",");
const selected = suite
  .filter(({ split }) => args.split === "all" || split === (args.split as Split))
  .filter(({ test }) => !ids || ids.includes(test.id))
  .slice(0, args.limit ? Number(args.limit) : undefined);
if (!selected.length) throw Error("No cases selected");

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
const { runtime } = endpoint;
const request = (prompt: string, definition?: unknown) =>
  endpoint.generate({ prompt, definition, provider, session, model: args.model });

// Loading weights dominates the first local request, so it is timed but never scored.
const warm =
  provider === "ollama" ? await request("Make a counter with a plus button.") : undefined;
const meta = {
  runId,
  startedAt: new Date().toISOString(),
  provider,
  model: warm?.body.model ?? args.model,
  ...source,
  split: args.split,
  cases: selected.map(({ test }) => test.id),
  repeats: Number(args.repeats),
  retries: Number(args.retries),
  warmupMs: warm?.wallMs,
  node: process.version,
};
writeFileSync(join(out, "meta.json"), JSON.stringify(meta, null, 2));
console.log(`Run ${runId}: ${selected.length} cases × ${meta.repeats} → ${out}`);
if (warm) console.log(`Warm-up ${warm.status} in ${warm.wallMs} ms`);

const attempts: Attempt[] = [];
for (let repeat = 0; repeat < meta.repeats; repeat++) {
  for (const { split, test } of selected) {
    // Sends the compiled definition, exactly as the browser sends app.definition.
    const definition =
      test.seed && runtime.openApp(test.seed.definition, test.seed.state).definition;
    for (let attempt = 1; attempt <= meta.retries + 1; attempt++) {
      const reply = await request(test.prompt, definition);
      const result = score(runtime, test, provider, reply);
      const record: Attempt = {
        ...result,
        run: runId,
        case: test.id,
        split,
        category: test.category,
        edit: Boolean(test.seed),
        gap: Boolean(test.gap),
        repeat,
        attempt,
        provider,
        model: reply.body.model,
        status: reply.status,
        input: reply.body.input,
        output: reply.body.output,
        serverMs: reply.body.ms,
        wallMs: reply.wallMs,
        raw: reply.body.raw,
        // OpenAI paths decode server-side, so their raw text alone cannot be rescored.
        decoded: provider === "ollama" ? undefined : reply.body.definition,
      };
      attempts.push(record);
      appendFileSync(log, JSON.stringify(record) + "\n");
      const verdict = result.failed ? `${result.failed}: ${result.reason?.split("\n")[0]}` : "pass";
      if (split === "dev")
        console.log(
          `${test.id} r${repeat} a${attempt} ${reply.wallMs}ms ${record.output ?? "?"}tok ${verdict}`,
        );
      // Retry only failures detected before the app would be installed.
      if (result.valid) break;
    }
  }
}
await endpoint.close();

console.log("\n" + table(write(out, meta, attempts)));
