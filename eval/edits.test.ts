import { expect, test } from "vitest";
import { reviseDefaults } from "../packages/runtime/src/defaults.ts";
import * as definitions from "../packages/runtime/src/definition.ts";
import { openApp, render, run } from "../packages/runtime/src/execute.ts";
import { suite } from "./cases/index.ts";
import type { Runtime } from "./src/drive.ts";
import { score } from "./src/score.ts";
import type { Reply } from "./src/types.ts";

const runtime = {
  openApp,
  render,
  run,
  reviseDefaults,
  parseDefinition: definitions.parseGeneratedDefinition,
} as unknown as Runtime & { parseDefinition(input: unknown): unknown };
const goal = suite.find(({ test }) => test.id === "edit-water-goal")!.test;
const ok = (definition: unknown): Reply => ({ status: 200, body: { definition }, wallMs: 1 });
const water = (glasses: number, goal: number) => ({
  name: "Water",
  state: { glasses, goal },
  view: [
    ["text", ["concat", ["concat", "$glasses", " of "], "$goal"]],
    ["progress", "$glasses", "$goal"],
    ["button", "Add glass", [["increment", "glasses", 1]]],
  ],
});

// Scoring must install an edit the way the library does, or the eval blames the model.
test("an edit that revises an untouched default reaches the live app", () => {
  expect(score(runtime, goal, ok(water(0, 10)))).toMatchObject({
    valid: true,
    preserved: true,
    behaved: true,
  });
});

test("a revised default never replaces a live value that differs from the old one", () => {
  const result = score(runtime, { ...goal, steps: [{ see: "progress:3/8" }] }, ok(water(5, 8)));
  expect(result).toMatchObject({ preserved: true, behaved: true });
});

test("a target checkout without default merging retains its original edit behaviour", () => {
  const earlier = { ...runtime, reviseDefaults: undefined };
  expect(score(earlier, goal, ok(water(0, 10)))).toMatchObject({ preserved: true, behaved: false });
});
