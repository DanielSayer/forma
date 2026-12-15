import { resolveQuery } from "./liveQueries";
import { resolveChecklist } from "./checklist";
import { saveLibrary, type Library } from "./library";
import { resolveAction, type ActionResult } from "./liveActions";
import { normalize } from "./commands";
import type { Context } from "./context";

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
    return { message: answer.message, context: kept, speech: answer.speech };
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
/** `speech` is a natural sentence to say aloud, present only when the request succeeded. */
export type Reply = Conversation & {
  message?: string;
  error?: string;
  speech?: string;
};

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
  const said = result.speech ? { speech: result.speech } : {};
  if (!result.library)
    return { library: current.library, context, message: result.message, ...said };
  try {
    const library = save(current.library, result.library);
    return { library, context, message: result.message, ...said };
  } catch (e) {
    return { library: current.library, context: null, error: reason(e) };
  }
}

const VOICE_LIMIT = "Connect to the internet or use the screen for that.";
const VOICE_FAILED = "Sorry, that didn't work. Nothing changed.";

/**
 * Offline speech fallback. Never queue an unrecognised transcript for later execution.
 */
export function respondToVoice(text: string, current: Conversation, save = saveLibrary): Reply {
  const reply = respond(transcript(text), current, save);
  if (!reply)
    return {
      library: current.library,
      context: null,
      message: VOICE_LIMIT,
      speech: VOICE_LIMIT,
      error: VOICE_LIMIT,
    };
  if (reply.error) return { ...reply, speech: VOICE_FAILED };
  return reply;
}

/**
 * Smooths what Android recognition produces: sentence punctuation between clauses, thousands
 * separators, and "whose" heard for "who's". Decimal points and apostrophes are kept.
 */
function transcript(text: string): string {
  return text
    .replace(/[’‘]/g, "'")
    .replace(/(\d),(?=\d{3}\b)/g, "$1")
    .replace(/[.!?;:]+(?=\s|$)/g, " ")
    .replace(/\bwhose (?=winning|ahead|leading|in the lead)/gi, "who's ")
    .replace(/\bwhat're\b/gi, "what are")
    .trim();
}

function reason(e: unknown): string {
  return e instanceof Error ? e.message : "Could not complete that action.";
}
