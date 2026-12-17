import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, test } from "vitest";
import { suite } from "./cases/index.ts";
import { references } from "./cases/references.ts";
import { counter } from "./cases/seeds.ts";
import type { Runtime } from "./src/drive.ts";
import { score } from "./src/score.ts";
import { percentile, summarise } from "./src/stats.ts";
import type { Attempt, Case, Reply } from "./src/types.ts";

// FORMA_EVAL_RUNTIME points at another revision's packages/runtime/src, e.g. a baseline snapshot.
const dir = pathToFileURL(
  resolve(import.meta.dirname, process.env.FORMA_EVAL_RUNTIME ?? "../packages/runtime/src"),
).href;
const { openApp, render, run } = await import(/* @vite-ignore */ `${dir}/execute.ts`);
const definitions = await import(/* @vite-ignore */ `${dir}/definition.ts`);
const parseDefinition = definitions.parseGeneratedDefinition ?? definitions.parseDefinition;
const { reviseDefaults, openEditedApp } = await import(/* @vite-ignore */ `${dir}/index.ts`);
const runtime = {
  openApp,
  render,
  run,
  parseDefinition,
  reviseDefaults,
  openEditedApp,
} as unknown as Runtime & {
  parseDefinition(input: unknown): unknown;
};
const byId = new Map(suite.map(({ test }) => [test.id, test]));
const find = (id: string) => byId.get(id)!;
const ok = (definition: unknown): Reply => ({
  status: 200,
  body: { definition },
  wallMs: 1,
});

describe("evaluation CLI", () => {
  test.each([
    [[], "--provider openai can incur cost"],
    [["--provider", "chatgpt"], "--provider chatgpt can incur cost"],
    [["--provider", "ollama", "--allow-paid"], "Unknown provider"],
  ] as const)(
    "rejects unsafe or retired provider options %j before selecting cases",
    (args, message) => {
      const result = spawnSync(
        process.execPath,
        [resolve(import.meta.dirname, "run.ts"), ...args, "--cases", "nonexistent"],
        { encoding: "utf8" },
      );
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain(message);
    },
  );
});

describe("suite", () => {
  test("has 50 to 100 uniquely named cases with a held-out share", () => {
    const ids = suite.map(({ test }) => test.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(50);
    expect(ids.length).toBeLessThanOrEqual(100);
    expect(suite.filter((c) => c.split === "heldout").length).toBeGreaterThanOrEqual(15);
  });

  // A broken seed or preservation check would blame every model for the harness's mistake.
  test.each(suite.filter(({ test }) => test.seed).map(({ test }) => [test.id, test] as const))(
    "seed for %s installs and its preservation checks pass before any edit",
    (_, test) => {
      const result = score(runtime, { ...test, steps: [] }, ok(test.seed!.definition));
      expect(result).toMatchObject({ valid: true, preserved: true, behaved: true });
    },
  );

  test.each(Object.entries(references))("reference app satisfies %s", (id, definition) => {
    const result = score(runtime, find(id), ok(definition));
    expect(result).toMatchObject({ valid: true, behaved: true });
    expect(result.reason).toBeUndefined();
  });
});

describe("scoring", () => {
  test.skipIf(!definitions.parseGeneratedDefinition)(
    "scores generated labels as the browser displays them",
    () => {
      const test: Case = {
        id: "counter",
        category: "create",
        prompt: "Count cups",
        steps: [{ click: "Pour" }, { see: "Cups: 1" }],
      };
      const reply = ok({
        name: "Tea",
        state: { cups: 0 },
        view: [
          ["text", "Cups: $cups"],
          ["button", "Pour", [["increment", "cups", 1]]],
        ],
      });
      expect(score(runtime, test, reply)).toMatchObject({ valid: true, behaved: true });
    },
  );

  test("a valid app whose minus button adds is a behaviour failure, not a validity failure", () => {
    const wrong = structuredClone(references["two-teams"]) as { view: unknown[][] };
    const blue = wrong.view[1][1] as unknown[][];
    blue[3] = ["button", "-1", [["increment", "blue", 1]]];
    expect(score(runtime, find("two-teams"), ok(wrong))).toMatchObject({
      valid: true,
      behaved: false,
      failed: "behaviour",
      failedStep: 4,
    });
  });

  test("an edit that drops a live field fails as semantic, keeping the reason", () => {
    const edit: Case = { id: "x", category: "edit", prompt: "", seed: counter, steps: [] };
    const result = score(
      runtime,
      edit,
      ok({ name: "New", state: { n: 0 }, view: [["text", "$n"]] }),
    );
    expect(result).toMatchObject({ valid: false, failed: "semantic" });
    expect(result.reason).toMatch(/count/);
  });

  test("an edit that keeps the field but hides its value fails preservation", () => {
    const test = find("edit-counter-reset");
    const hidden = {
      name: "Glasses",
      state: { count: 0 },
      view: [
        ["button", "+1", [["increment", "count", 1]]],
        ["button", "Reset", [["set", "count", 0]]],
      ],
    };
    expect(score(runtime, test, ok(hidden))).toMatchObject({
      valid: true,
      preserved: false,
      failed: "preserve",
    });
  });

  test("unknown references fail structure before rendering", () => {
    const result = score(
      runtime,
      find("water-goal"),
      ok({ name: "W", state: {}, view: [["text", "$x"]] }),
    );
    expect(result).toMatchObject({ valid: false, failed: "structure" });
  });

  test("a live response needs a decoded definition even if its raw text looks installable", () => {
    const body = { raw: JSON.stringify(references["water-goal"]) };
    expect(score(runtime, find("water-goal"), { status: 200, body, wallMs: 1 }).failed).toBe(
      "parse",
    );
  });

  test("decoded responses and provider errors", () => {
    const test = find("water-goal");
    const reply = (status: number, body: Reply["body"]): Reply => ({ status, body, wallMs: 1 });
    expect(score(runtime, test, reply(200, { raw: "Sure! {" })).failed).toBe("parse");
    expect(
      score(
        runtime,
        test,
        reply(502, {
          error: "OpenAI returned an invalid definition. Try simplifying the request.",
        }),
      ).failed,
    ).toBe("parse");
    expect(
      score(runtime, test, reply(502, { error: "OpenAI usage or rate limit reached." })).failed,
    ).toBe("transport");
    // OpenAI paths return a decoded definition; the raw text is the schema form, not tuples.
    expect(
      score(
        runtime,
        test,
        reply(200, { raw: '{"state":[]}', definition: references["water-goal"] }),
      ),
    ).toMatchObject({ valid: true, behaved: true });
  });
});

describe("statistics", () => {
  test("median averages the middle pair and p95 uses nearest rank", () => {
    const values = Array.from({ length: 20 }, (_, i) => i + 1);
    expect(percentile(values, 50)).toBe(10.5);
    expect(percentile(values, 95)).toBe(19);
    expect(percentile([7], 95)).toBe(7);
    expect(percentile([], 50)).toBeUndefined();
  });

  test("retries count toward time to valid but not first-pass rates", () => {
    const base = {
      run: "r",
      split: "dev",
      category: "c",
      gap: false,
      provider: "openai",
      status: 200,
    } as const;
    const attempt = (over: Partial<Attempt>): Attempt =>
      ({
        ...base,
        case: "a",
        edit: false,
        repeat: 0,
        attempt: 1,
        wallMs: 1000,
        output: 100,
        ...over,
      }) as Attempt;
    const summary = summarise([
      attempt({ valid: false, failed: "structure", wallMs: 4000 }),
      attempt({ attempt: 2, valid: true, behaved: true, wallMs: 3000 }),
      attempt({
        case: "b",
        edit: true,
        valid: true,
        preserved: false,
        behaved: false,
        failed: "preserve",
      }),
      attempt({ case: "c", edit: true, valid: false, failed: "semantic" }),
      attempt({ case: "c", edit: true, attempt: 2, valid: false, failed: "semantic" }),
    ]);
    expect(summary).toMatchObject({
      trials: 3,
      attempts: 5,
      firstPassStructural: 2 / 3,
      firstPassValid: 1 / 3,
      validWithinRetries: 2 / 3,
      behaviour: 1 / 3,
      firstPassBehaviour: 0,
      preservation: 0,
      failures: { structure: 1, semantic: 1, preserve: 1 },
      latencyMs: { median: 1000, p95: 4000 },
      timeToValidMs: { median: 4000, p95: 7000 },
    });
  });
});

test.skipIf(Boolean(process.env.FORMA_EVAL_RUNTIME))(
  "timers must tick and chart values must come from records",
  () => {
    const timer = { name: "Timer", state: { n: 120 }, view: [["text", "$n"]] };
    const measure = (id: string, definition: unknown) =>
      score(runtime, find(id), ok(definition)).behaved;
    expect(measure("timer-teeth", timer)).toBe(false);
    expect(
      measure("timer-teeth", {
        ...timer,
        schedules: [{ everySeconds: 1, actions: [["increment", "n", -1]] }],
      }),
    ).toBe(true);
    const log = {
      name: "Practice",
      state: { day: "", minutes: "", entries: [] },
      collections: { entries: { day: "string", minutes: "number" } },
      view: [
        ["date", "Day", "day"],
        ["input", "Minutes", "minutes"],
        [
          "button",
          "Log",
          [["insert", "entries", { day: "$day", minutes: ["number", "$minutes"] }]],
        ],
        ["chart", "entries", ["day", "minutes"]],
        ["text", ["concat", "Total ", ["sum", "entries", "minutes"]]],
        ["repeat", "entries", [["button", "Delete", [["delete", "entries"]]]]],
      ],
    };
    expect(measure("practice-history", log)).toBe(true);
    expect(
      measure("practice-history", { ...log, view: log.view.filter(([kind]) => kind !== "chart") }),
    ).toBe(false);
  },
);

describe("rendered group selection", () => {
  test("repeated buttons belong to the section under each heading", () => {
    const section = (name: string) => [
      ["heading", name],
      ["text", "$" + name],
      [
        "row",
        [
          ["button", "+1", [["increment", name, 1]]],
          ["button", "-1", [["decrement", name, 1]]],
        ],
      ],
    ];
    const reply = ok({
      name: "Teams",
      state: { Coral: 0, Blue: 0 },
      view: [["stack", [...section("Coral"), ...section("Blue")]]],
    });
    expect(score(runtime, find("two-teams"), reply)).toMatchObject({ behaved: true });
  });

  test("a labelled value takes precedence over a row of buttons or another player's value", () => {
    const check: Case = {
      id: "values",
      category: "score",
      prompt: "Show the two totals",
      steps: [{ see: "95", in: "Sarah" }],
    };
    const reply = (points: number) =>
      ok({
        name: "Scores",
        state: { points },
        view: [
          [
            "stack",
            [
              ["text", "Sarah: $points"],
              ["text", "Mike: 95"],
              [
                "row",
                [
                  ["button", "Sarah +1", [["increment", "points", 1]]],
                  ["button", "Sarah +5", [["increment", "points", 5]]],
                ],
              ],
            ],
          ],
        ],
      });
    expect(score(runtime, check, reply(95))).toMatchObject({ behaved: true });
    expect(score(runtime, check, reply(0))).toMatchObject({ failed: "behaviour" });
  });
});

describe("interactions with changing controls", () => {
  test("a repeated tap follows the replacement button at each turn", () => {
    const trial: Case = {
      id: "cycle",
      category: "rotation",
      prompt: "Advance twice",
      steps: [{ click: "next", times: 2 }, { see: "Finished" }],
    };
    const result = score(
      runtime,
      trial,
      ok({
        name: "Cycle",
        state: { next: false, done: false },
        view: [
          ["when", ["not", "$next"], [["button", "Next", [["set", "next", true]]]]],
          ["when", "$next", [["button", "Next", [["set", "done", true]]]]],
          ["when", "$done", [["text", "Finished"]]],
        ],
      }),
    );
    expect(result).toMatchObject({ behaved: true });
  });

  test("a hidden undo protects zero, but an available undo must not go negative", () => {
    const edit = (guard: boolean) => {
      const undo = ["button", "Undo", [["decrement", "glasses", 1]]];
      return score(
        runtime,
        find("edit-water-undo"),
        ok({
          name: "Water",
          state: { glasses: 0, goal: 8 },
          view: [
            ["progress", "$glasses", "$goal"],
            guard ? ["when", ["gt", "$glasses", 0], [undo]] : undo,
          ],
        }),
      );
    };
    expect(edit(true)).toMatchObject({ behaved: true });
    expect(edit(false)).toMatchObject({ failed: "behaviour" });
  });

  test("a repeated checkbox can be identified by its neighbouring item name", () => {
    const result = score(
      runtime,
      find("edit-packing-tick"),
      ok({
        name: "Packing",
        state: { items: [], draft: "" },
        view: [
          [
            "repeat",
            "items",
            [
              [
                "row",
                [
                  ["text", "$item"],
                  ["checkbox", "Packed", "$item"],
                ],
              ],
            ],
          ],
        ],
      }),
    );
    expect(result).toMatchObject({ behaved: true });
  });
});

test("an order log counts duplicate lines and clears every entry", () => {
  const log = (clear: string) =>
    ok({
      name: "Orders",
      state: { drinks: "", total: 0 },
      view: [
        ["text", "$drinks"],
        ["text", "$total"],
        ...["Tea", "Latte"].map((drink) => [
          "button",
          drink,
          [
            ["set", "drinks", ["concat", "$drinks", drink + "\n"]],
            ["increment", "total", 1],
          ],
        ]),
        ["button", "Clear", [["set", "drinks", clear]]],
      ],
    });
  expect(score(runtime, find("coffee-orders"), log(""))).toMatchObject({ behaved: true });
  expect(score(runtime, find("coffee-orders"), log("Latte"))).toMatchObject({
    failed: "behaviour",
  });
});

test("a highlight follows the new leader and cannot remain on the same player", () => {
  const result = (fixed: boolean) =>
    score(
      runtime,
      find("board-scores-negative"),
      ok({
        name: "Game",
        state: { ann: 0, raj: 0 },
        view: ["ann", "raj"].map((person) => [
          "tone",
          fixed ? person === "raj" : ["gt", "$" + person, person === "raj" ? "$ann" : "$raj"],
          [
            [
              "row",
              [
                ["text", person + ": $" + person],
                ...[10, 5, 1].map((n) => ["button", "+" + n, [["increment", person, n]]]),
              ],
            ],
          ],
        ]),
      }),
    );
  expect(result(false)).toMatchObject({ behaved: true });
  expect(result(true)).toMatchObject({ failed: "behaviour" });
});

test("a round advances on return to the first player regardless of its starting number", () => {
  const cycle = (round: number, amount: number) =>
    score(
      runtime,
      find("turns-rounds"),
      ok({
        name: "Turns",
        state: { round, red: true },
        view: [
          ["text", ["if", "$red", "Red's turn", "Yellow's turn"]],
          ["text", "Round: $round"],
          [
            "button",
            "End turn",
            [
              ["toggle", "red"],
              ["increment", "round", ["if", "$red", amount, 0]],
            ],
          ],
        ],
      }),
    );
  expect(cycle(0, 1)).toMatchObject({ behaved: true });
  expect(cycle(1, 1)).toMatchObject({ behaved: true });
  expect(cycle(2, 0)).toMatchObject({ failed: "behaviour" });
});

test("a turn shown as a standalone heading must switch back after a full round", () => {
  const result = (alternate: boolean) =>
    score(
      runtime,
      find("turns-rounds"),
      ok({
        name: "Turn tracker",
        state: { turn: "Red", round: 1 },
        view: [
          ["heading", "$turn"],
          ["text", "Round $round"],
          [
            "button",
            "End turn",
            [
              ["increment", "round", ["if", ["eq", "$turn", "Yellow"], 1, 0]],
              [
                "set",
                "turn",
                ["if", ["eq", "$turn", "Red"], "Yellow", alternate ? "Red" : "Yellow"],
              ],
            ],
          ],
        ],
      }),
    );
  expect(result(true)).toMatchObject({ behaved: true });
  expect(result(false)).toMatchObject({ failed: "behaviour" });
});
