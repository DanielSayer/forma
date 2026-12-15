import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { suite } from "./cases/index.ts";
import { revision, start } from "./src/endpoint.ts";
import { table, write, type Meta } from "./src/report.ts";
import { score } from "./src/score.ts";
import type { Attempt } from "./src/types.ts";

// Re-applies the current checks to stored outputs without generating again. Use it after
// fixing a check, never to change which attempts were retried.
const here = dirname(fileURLToPath(import.meta.url));
const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: { repo: { type: "string", default: resolve(here, "..") } },
});
const dir = resolve(positionals[0] ?? "");
const meta: Meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"));
const attempts: Attempt[] = readFileSync(join(dir, "attempts.jsonl"), "utf8")
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line));

const repo = resolve(args.repo);
const current = revision(repo);
// The runtime decides validity, so rescoring with another runtime would mix two systems.
if (current.sources !== meta.sources)
  console.warn(`Runtime sources ${current.sources} differ from the run's ${meta.sources}.`);

const endpoint = await start(repo);
const cases = new Map(suite.map(({ test }) => [test.id, test]));
const rescored = attempts.map((a) => {
  const test = cases.get(a.case);
  if (!test) throw Error("Case no longer exists: " + a.case);
  const body = a.status === 200 ? { definition: a.decoded } : { error: a.reason };
  // Only historical local runs stored runtime definitions as raw JSON.
  if (a.provider === "ollama" && a.status === 200 && a.raw) {
    try {
      body.definition = JSON.parse(a.raw);
    } catch {
      // Leave the definition missing so the scorer records a parse failure.
    }
  }
  // Drop every previous score field so none survives when the new score omits it.
  const unscored: Partial<Attempt> = { ...a };
  for (const key of ["valid", "failed", "reason", "preserved", "behaved", "failedStep"] as const)
    delete unscored[key];
  return {
    ...unscored,
    ...score(endpoint.runtime, test, { status: a.status, body, wallMs: a.wallMs }),
  } as Attempt;
});
await endpoint.close();

writeFileSync(
  join(dir, "attempts.jsonl"),
  rescored.map((a) => JSON.stringify(a)).join("\n") + "\n",
);
const updated = { ...meta, rescoredAt: new Date().toISOString(), rescoredWith: current };
writeFileSync(join(dir, "meta.json"), JSON.stringify(updated, null, 2));
console.log(table(write(dir, updated, rescored)));
