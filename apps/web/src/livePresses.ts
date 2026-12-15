import { run, type App } from "@forma/runtime";
import { exposed, type Value } from "./liveValues";

/** Largest change and number of button presses one sentence may cause, across all values. */
export const MAX_AMOUNT = 1000;
export const MAX_PRESSES = 100;

export function signed(n: number): string {
  return n > 0 ? `+${n}` : String(n);
}

/** Why `amount` cannot be requested at all, or null. */
export function badAmount(amount: number | null): string | null {
  if (amount === null || !Number.isInteger(amount) || amount === 0)
    return "Say a whole number to add or take away.";
  if (Math.abs(amount) > MAX_AMOUNT)
    return `I can change a value by at most ${MAX_AMOUNT} at once.`;
  return null;
}

/** The presses that change `value` by `amount` with its buttons on screen, or why not. */
export function plan(value: Value, name: string, amount: number): number[] | string {
  if (!value.steps.length) return `${name} has no button I can use to change it.`;
  const found = presses(
    value.steps.map((s) => s.amount),
    amount,
  );
  if (!found) {
    const steps = [...new Set(value.steps.map((s) => signed(s.amount)))].join(", ");
    return `${name} only has ${steps} buttons, so I can't change it by ${signed(amount)}.`;
  }
  return found;
}

/**
 * Presses the planned buttons in order, finding each one on screen again first, so a press that
 * hides a button stops the replay. Returns the changed app, or why it stopped.
 */
export function replay(app: App, key: string, steps: number[], name: string): App | string {
  for (const step of steps) {
    const button = exposed(app)
      .get(key)
      ?.steps.find((s) => s.amount === step);
    if (!button) return `${name} stopped accepting changes, so nothing changed.`;
    app = run(app, button.actions, button.scope);
  }
  return app;
}

/** Fewest presses of the available steps that add up to `amount`, or null. */
function presses(steps: number[], amount: number): number[] | null {
  const usable = [...new Set(steps)].filter((s) => Math.sign(s) === Math.sign(amount));
  const total = Math.abs(amount);
  const count = [0];
  const last: number[] = [];
  for (let n = 1; n <= total; n++) {
    count[n] = Infinity;
    for (const step of usable) {
      const rest = n - Math.abs(step);
      if (rest >= 0 && count[rest]! + 1 < count[n]!) {
        count[n] = count[rest]! + 1;
        last[n] = step;
      }
    }
  }
  if (count[total] === Infinity) return null;
  const found: number[] = [];
  for (let n = total; n > 0; n -= Math.abs(last[n]!)) found.push(last[n]!);
  return found;
}
