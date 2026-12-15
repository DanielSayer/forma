import { resolveQuery } from "./liveQueries";
import { resolveChecklist } from "./checklist";
import { saveLibrary, type Library } from "./library";
import { resolveAction, type ActionResult } from "./liveActions";
import { normalize } from "./commands";
import type { Context } from "./context";

export function requestsNewApp(text: string): boolean {
  return /^(?:create|build|make|start) (?:me )?(?:a |an )?(?:new |another |separate )?(?:app|tool)\b/.test(
    normalize(text),
  );
}

/**
 * Handles actions and questions locally. The result's `context` is what the next request may
 * rely on: a successful named change sets it, an answered question about the same app keeps it
 * and anything else clears it. `null` means the text may go to the provider.
 */
export function resolveRequest(
  text: string,
  library: Library,
  context: Context | null = null,
): ActionResult | null {
  const input = normalize(text);
  const checked = resolveChecklist(input, library);
  if (checked) return checked;
  const answer = resolveQuery(input, library);
  if (answer) {
    const kept = answer.answered && context && context.entry === answer.about ? context : undefined;
    return { message: answer.message, context: kept };
  }
  const action = resolveAction(input, library, context);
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

export type Conversation = { library: Library; context: Context | null };
export type Reply = Conversation & { message?: string; error?: string };

/**
 * One local turn: resolves the request, saves any change once and returns the library and
 * context to use next. A failed save keeps the previous library and forgets the context.
 * `null` means nothing local applies, so the caller may ask the provider and drop the context.
 */
export function respond(text: string, current: Conversation, save = saveLibrary): Reply | null {
  let result: ActionResult | null;
  try {
    result = resolveRequest(text, current.library, current.context);
  } catch (e) {
    return { library: current.library, context: null, error: reason(e) };
  }
  if (!result) return null;
  const context = result.context ?? null;
  if (!result.library) return { library: current.library, context, message: result.message };
  try {
    return { library: save(current.library, result.library), context, message: result.message };
  } catch (e) {
    return { library: current.library, context: null, error: reason(e) };
  }
}

function reason(e: unknown): string {
  return e instanceof Error ? e.message : "Could not complete that action.";
}
