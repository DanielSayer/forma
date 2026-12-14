import { drive, type Runtime } from "./drive.ts";
import type { Case, Provider, Reply, Score } from "./types.ts";

// Matches the server message for an OpenAI response that failed schema decoding.
const decodeFailure = /invalid definition/i;

// Mirrors Prototype.submit: a decoded definition wins, otherwise the raw text is parsed.
function extract(provider: Provider, reply: Reply): { definition: unknown } | Score {
  const { status, body } = reply;
  if (status !== 200) {
    const decode = provider !== "ollama" && decodeFailure.test(body.error ?? "");
    return { valid: false, failed: decode ? "parse" : "transport", reason: body.error };
  }
  if (body.definition !== undefined) return { definition: body.definition };
  try {
    return { definition: JSON.parse(body.raw ?? "") };
  } catch {
    return { valid: false, failed: "parse", reason: "Response is not JSON" };
  }
}

export function score(
  rt: Runtime & { parseDefinition(input: unknown): unknown },
  test: Case,
  provider: Provider,
  reply: Reply,
): Score {
  const extracted = extract(provider, reply);
  if (!("definition" in extracted)) return extracted;
  let definition;
  try {
    definition = rt.parseDefinition(extracted.definition);
  } catch (e) {
    return { valid: false, failed: "structure", reason: (e as Error).message };
  }
  let app;
  try {
    app = rt.openApp(definition, test.seed?.state, test.seed?.checked);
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
