import { resolveQuery } from "./liveQueries";
import { resolveChecklist } from "./checklist";
import type { Library } from "./library";
import { resolveAction, type ActionResult } from "./liveActions";
import { normalize } from "./commands";

export function requestsNewApp(text: string): boolean {
  return /^(?:create|build|make|start) (?:me )?(?:a |an )?(?:new |another |separate )?(?:app|tool)\b/.test(
    normalize(text),
  );
}

export function resolveRequest(text: string, library: Library): ActionResult | null {
  const input = normalize(text);
  const action =
    resolveChecklist(input, library) ??
    resolveQuery(input, library) ??
    resolveAction(input, library);
  if (action) return action;
  if (
    /^(?:give|award|add|take|subtract|deduct|remove)\b.*\b(?:points?|pts?)\b/.test(input) &&
    !/\b(?:rule|buttons?|fields?|columns?|players?)\b/.test(input)
  ) {
    return { message: "Which value should I change, and by how much?" };
  }
  if (/^(?:who|what|when|where|which|how many|how much|is|are|has|have|did)\b/.test(input))
    return { message: "I can't answer that from the current controls." };
  if (
    /^(?:reset|clear|increase|decrease|increment|decrement)\b/.test(input) ||
    /^set .+ to -?\d+(?:\.\d+)?$/.test(input)
  )
    return { message: "I can't do that here. Try the app's controls." };
  return null;
}
