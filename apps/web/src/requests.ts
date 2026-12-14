import { resolveChecklist } from "./checklist";
import type { Library } from "./library";
import { resolveAction, type ActionResult } from "./liveActions";
import { normalize } from "./commands";

export function resolveRequest(text: string, library: Library): ActionResult | null {
  const input = normalize(text);
  const action = resolveChecklist(input, library) ?? resolveAction(input, library);
  if (action) return action;
  if (
    /^(?:give|award|add|take|subtract|deduct|remove)\b.*\b(?:points?|pts?)\b/.test(input) &&
    !/\b(?:rule|buttons?|fields?|columns?|players?)\b/.test(input)
  ) {
    return { message: "Which value should I change, and by how much?" };
  }
  return null;
}
