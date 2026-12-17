import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { openApp, render, run } from "../packages/runtime/src/execute.ts";
import * as definitions from "../packages/runtime/src/definition.ts";
import { suite } from "./cases/index.ts";
import { references } from "./cases/references.ts";
import type { Runtime } from "./src/drive.ts";
import { checkLimit, parseOptions, plannedRequests } from "./src/plan.ts";
import { write, type Meta } from "./src/report.ts";
import { trials, type Plan } from "./src/trials.ts";
import type { Attempt, Reply } from "./src/types.ts";

const parseDefinition =
  (definitions as Record<string, unknown>).parseGeneratedDefinition ?? definitions.parseDefinition;
const runtime = { openApp, render, run, parseDefinition } as unknown as Runtime & {
  parseDefinition(input: unknown): unknown;
};
const ids = ["water-goal", "two-teams", "packing-list"];
const selected = suite.filter(({ test }) => ids.includes(test.id));
const plan = (over: Partial<Plan> = {}): Plan => ({
  runId: "r",
  provider: "openai",
  selected,
  repeats: 1,
  retries: 0,
  maxRequests: 100,
  ...over,
});
const reply = (status: number, body: Reply["body"]): Reply => ({ status, body, wallMs: 5 });
// A passing reply for whichever case the prompt belongs to.
const pass = (prompt: string) => {
  const id = selected.find(({ test }) => test.prompt === prompt)!.test.id;
  return reply(200, { definition: references[id], input: 1000, output: 200 });
};
const scripted = (...replies: ((prompt: string) => Reply | Promise<Reply>)[]) => {
  let sent = 0;
  return async (prompt: string) => replies[sent++](prompt);
};
const credentials = () =>
  reply(502, { error: "OpenAI rejected the credentials. Reconnect or check the API key." });
const quota = () =>
  reply(502, { error: "OpenAI usage or rate limit reached. Check usage before retrying." });

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));
function report(meta: Partial<Meta>, attempts: Attempt[]) {
  const dir = mkdtempSync(join(tmpdir(), "forma-eval-"));
  dirs.push(dir);
  const base = { runId: "r", provider: "openai", model: "m", commit: "abc1234", sources: "s" };
  write(dir, { ...base, dirty: false, ...meta }, attempts);
  return {
    json: JSON.parse(readFileSync(join(dir, "summary.json"), "utf8")),
    markdown: readFileSync(join(dir, "summary.md"), "utf8"),
  };
}

describe("aborting a run", () => {
  test("stops at rejected credentials and reports earlier results with lower-bound cost", async () => {
    const result = await trials(plan({ repeats: 2 }), runtime, scripted(pass, credentials));
    expect(result).toMatchObject({
      requests: 2,
      abort: { kind: "auth", case: "two-teams", repeat: 0, attempt: 1, status: 502 },
    });
    expect(result.attempts.map((a) => [a.case, a.valid])).toEqual([["water-goal", true]]);

    const rates = { inputUsdPerMTok: 2, outputUsdPerMTok: 10 };
    const { json, markdown } = report({ rates, abort: result.abort }, result.attempts);
    expect(json.groups.all).toMatchObject({ trials: 1, firstPassValid: 1 });
    expect(json.usage).toEqual({
      requests: 2,
      reported: 1,
      unreported: 1,
      tokens: { input: 1000, output: 200 },
      rates,
      estimatedUsd: 0.004,
      lowerBound: true,
    });
    expect(markdown).toContain(
      "**Aborted** after 2 requests (auth): OpenAI rejected the credentials",
    );
    expect(markdown).toContain("Estimated cost $0.0040");
    expect(markdown).toContain("a lower bound because 1 request reported no usage");
  });

  test("quota during a retry leaves the unfinished trial out of rates but not usage", async () => {
    const invalid = () => reply(200, { definition: { name: "x" }, input: 900, output: 50 });
    const result = await trials(plan({ retries: 1 }), runtime, scripted(pass, invalid, quota));
    expect(result.abort).toMatchObject({ kind: "quota", case: "two-teams", attempt: 2 });
    expect(result.attempts).toHaveLength(2);

    const { json, markdown } = report({ abort: result.abort }, result.attempts);
    expect(json.groups.all).toMatchObject({ trials: 1, attempts: 1, validWithinRetries: 1 });
    expect(json.usage).toMatchObject({ requests: 3, reported: 2, unreported: 1 });
    expect(json.usage.tokens).toEqual({ input: 1900, output: 250 });
    expect(json.usage.estimatedUsd).toBeUndefined();
    expect(markdown).toContain("excluding 1 earlier attempt");
    expect(markdown).toContain("Cost not estimated");
    expect(markdown).not.toMatch(/\| two-teams/);
  });

  test("tokens reported by the aborting reply still count toward usage", async () => {
    const billed = () => ({ ...quota(), body: { ...quota().body, input: 300, output: 0 } });
    const result = await trials(plan(), runtime, scripted(pass, billed));
    const { json } = report({ abort: result.abort }, result.attempts);
    expect(json.usage).toMatchObject({ requests: 2, reported: 2, lowerBound: false });
    expect(json.usage.tokens).toEqual({ input: 1300, output: 200 });
  });

  test("a request that throws, such as a timeout, aborts with earlier attempts intact", async () => {
    const timeout = () => Promise.reject(Error("The operation was aborted due to timeout"));
    const result = await trials(plan(), runtime, scripted(pass, pass, timeout));
    expect(result.abort).toMatchObject({ kind: "error", case: "packing-list", requests: 3 });
    expect(result.attempts).toHaveLength(2);
  });

  test("failures limited to one reply are scored and the run continues", async () => {
    const decode = () =>
      reply(502, { error: "OpenAI returned an invalid definition. Try simplifying the request." });
    const network = () =>
      reply(502, { error: "OpenAI request failed. Check your connection and try again." });
    const result = await trials(plan(), runtime, scripted(decode, network, pass));
    expect(result.abort).toBeUndefined();
    expect(result.attempts.map((a) => a.failed)).toEqual(["parse", "transport", undefined]);
  });

  test("never sends more than the approved request count", async () => {
    let sent = 0;
    const result = await trials(plan({ maxRequests: 2 }), runtime, async (prompt) => {
      sent++;
      return pass(prompt);
    });
    expect(sent).toBe(2);
    expect(result.abort).toMatchObject({ kind: "limit", case: "packing-list", requests: 2 });
    expect(report({ abort: result.abort }, result.attempts).json.usage.requests).toBe(2);
  });
});

test("reports written before usage accounting still summarise, with usage marked unknown", () => {
  const old = {
    run: "r",
    case: "water-goal",
    split: "dev",
    category: "create",
    edit: false,
    gap: false,
    repeat: 0,
    attempt: 1,
    provider: "openai",
    status: 502,
    wallMs: 10,
    valid: false,
    failed: "transport",
  } as Attempt;
  const { json, markdown } = report({}, [old, { ...old, case: "two-teams", input: 5, output: 7 }]);
  expect(json.groups.all).toMatchObject({ trials: 2, failures: { transport: 2 } });
  expect(json.usage).toMatchObject({ requests: 2, reported: 1, unreported: 1, lowerBound: true });
  expect(markdown).not.toContain("Aborted");
});

describe("preflight", () => {
  const options = { repeats: "1", retries: "0", provider: "openai" };

  test("counts every retry toward the maximum and requires approval of at least that many", () => {
    expect(plannedRequests(3, 2, 1)).toBe(12);
    expect(() => checkLimit(12, undefined)).toThrow("Pass --max-requests 12");
    expect(() => checkLimit(12, 11)).toThrow("above --max-requests 11");
    expect(() => checkLimit(12, 12)).not.toThrow();
  });

  test("accepts token rates for the API only, in pairs, as non-negative dollars", () => {
    const rated = { ...options, "input-usd-per-mtok": "0.4", "output-usd-per-mtok": "1.6" };
    expect(parseOptions(rated).rates).toEqual({ inputUsdPerMTok: 0.4, outputUsdPerMTok: 1.6 });
    expect(() => parseOptions({ ...options, "input-usd-per-mtok": "1" })).toThrow("both");
    expect(() => parseOptions({ ...rated, "output-usd-per-mtok": "-1" })).toThrow("non-negative");
    expect(() => parseOptions({ ...rated, "input-usd-per-mtok": "abc" })).toThrow("non-negative");
    expect(() => parseOptions({ ...rated, provider: "chatgpt" })).toThrow(
      "only to --provider openai",
    );
    for (const bad of ["0", "1.5", "-2", "ten"])
      expect(() => parseOptions({ ...options, "max-requests": bad })).toThrow("--max-requests");
  });

  const cli = (...args: string[]) =>
    spawnSync(process.execPath, [resolve(import.meta.dirname, "run.ts"), ...args], {
      encoding: "utf8",
    });

  test("a dry run prints the maximum request count without approval or requests", () => {
    const result = cli(
      "--dry-run",
      "--cases",
      "water-goal,two-teams",
      "--repeats",
      "2",
      "--retries",
      "1",
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      "Up to 8 generation requests: 2 cases × 2 repeats × 2 attempts",
    );
  });

  test("a paid run stops before starting when the approved maximum is too low", () => {
    const args = ["--allow-paid", "--cases", "water-goal", "--retries", "1"];
    expect(cli(...args).stderr).toContain("Pass --max-requests 2 to approve");
    const low = cli(...args, "--max-requests", "1");
    expect(low.status).not.toBe(0);
    expect(low.stderr).toContain("above --max-requests 1");
  });
});
