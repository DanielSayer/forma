import type { Shape } from "../../packages/runtime/src/defaults.ts";
import { drive, type Runtime } from "./drive.ts";
import type { Case, Reply, Score } from "./types.ts";

// Matches the server message for an OpenAI response that failed schema decoding.
const decodeFailure = /invalid definition/i;
// Match server messages for failures that every later request would repeat.
const authFailure =
  /rejected the credentials|reconnect chatgpt|set openai_api_key|plan access was not granted|cannot use the selected model|choose an available chatgpt model/i;
const quotaFailure = /usage or rate limit/i;

export type Fatal = "auth" | "quota";

export function fatal({ status, body }: Reply): Fatal | undefined {
  if (status === 200) return undefined;
  if (quotaFailure.test(body.error ?? "")) return "quota";
  if (status === 401 || status === 403 || authFailure.test(body.error ?? "")) return "auth";
  return undefined;
}

function extract(reply: Reply): { definition: unknown } | Score {
  const { status, body } = reply;
  if (status !== 200) {
    const decode = decodeFailure.test(body.error ?? "");
    return { valid: false, failed: decode ? "parse" : "transport", reason: body.error };
  }
  if (body.definition !== undefined) return { definition: body.definition };
  return { valid: false, failed: "parse", reason: "Missing decoded definition" };
}

export function score(
  rt: Runtime & { parseDefinition(input: unknown): unknown },
  test: Case,
  reply: Reply,
): Score {
  const extracted = extract(reply);
  if (!("definition" in extracted)) return extracted;
  let definition;
  try {
    definition = rt.parseDefinition(extracted.definition);
  } catch (e) {
    return { valid: false, failed: "structure", reason: (e as Error).message };
  }
  const seed = test.seed;
  let app;
  try {
    app =
      seed && rt.openEditedApp
        ? rt.openEditedApp(rt.openApp(seed.definition, seed.state, seed.checked), definition)
        : rt.openApp(definition, seed?.state, seed?.checked);
    // Use the measured checkout's edit semantics. Seeds express changed fields via non-default values.
    if (seed && rt.reviseDefaults) {
      const state = rt.reviseDefaults(seed.definition as Shape, app.definition, app.state, []);
      app = rt.openApp(app.definition, state, app.checked);
    }
  } catch (e) {
    return { valid: false, failed: "semantic", reason: (e as Error).message };
  }
  // Preservation and behaviour are scored independently so both rates stay meaningful.
  const kept = test.seed ? drive(rt, app, test.preserve ?? []) : undefined;
  const outcome = drive(rt, app, test.steps);
  const preserved = kept?.ok;
  const behaved = outcome.ok;
  if (kept && !kept.ok)
    return {
      valid: true,
      preserved,
      behaved,
      failed: "preserve",
      failedStep: kept.step,
      reason: kept.reason,
    };
  if (!outcome.ok)
    return {
      valid: true,
      preserved,
      behaved,
      failed: "behaviour",
      failedStep: outcome.step,
      reason: outcome.reason,
    };
  return { valid: true, preserved, behaved };
}
