import type { Entry, Library } from "./library";
import { recall, type Context } from "./context";
import { choice, counted, GENERIC_UNITS, players } from "./liveValues";
import { badAmount, MAX_PRESSES, plan, replay, signed } from "./livePresses";

/** "everyone else", "the others", "everything else" and similar. */
export const OTHERS =
  /^(?:(?:everyone|everybody|everything|all) else|(?:all )?(?:the )?(?:others|rest)(?: of them)?)$/;

const UNKNOWN = 'Name who to leave out first, as in "Give Sarah five points", then ask again.';

/**
 * Changes every value comparable with the last one changed by name, leaving that one out, as if
 * each button were touched. Plans the whole group first, replays it on a copy and returns a
 * library only when every member completed, so a failure never saves part of the group.
 */
export function changeOthers(
  amount: number | null,
  named: Entry[] | null,
  context: Context | null,
  library: Library,
  unit = context?.unit,
): { message: string; library?: Library; speech?: string } {
  const target = recall(context, library);
  if (!target || (named && !named.includes(target.entry))) return { message: UNKNOWN };
  const { entry, key } = target;
  const group = players(entry.app);
  const keys = group.map((v) => v.key);
  if (!keys.includes(key) || keys.join() !== target.group.join())
    return { message: `I can't tell who everyone else is in ${entry.name}.` };
  const others = group.filter((v) => v.key !== key);
  if (!others.length) return { message: `There's no one else to change in ${entry.name}.` };

  const invalid = badAmount(amount);
  if (invalid) return { message: invalid };
  const steps: number[][] = [];
  for (const value of others) {
    const found = plan(value, value.label, amount!);
    if (typeof found === "string")
      return { message: found.replace(/\.$/, ", so nothing changed.") };
    steps.push(found);
  }
  if (steps.flat().length > MAX_PRESSES)
    return { message: `That needs more than ${MAX_PRESSES} presses, so nothing changed.` };

  let app = entry.app;
  try {
    for (const [i, value] of others.entries()) {
      const next = replay(app, value.key, steps[i]!, value.label);
      if (typeof next === "string") return { message: next };
      app = next;
    }
  } catch (e) {
    return { message: `Nothing changed: ${e instanceof Error ? e.message : e}` };
  }
  const names = choice(
    others.map((v) => v.label),
    "and",
  );
  const amountSpoken =
    unit && GENERIC_UNITS.has(unit) ? counted(Math.abs(amount!), unit) : Math.abs(amount!);
  return {
    message: `${names}: ${signed(amount!)} each`,
    speech: `${amountSpoken}${amount! < 0 ? " off" : ""} each for ${names}.`,
    library: {
      ...library,
      entries: library.entries.map((e) => (e.id === entry.id ? { ...entry, app } : e)),
    },
  };
}
