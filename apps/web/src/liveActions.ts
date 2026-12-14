import { normalize } from "./commands";
import { run } from "@forma/runtime";
import type { Entry, Library } from "./library";
import {
  GENERIC_UNITS,
  choice,
  describe,
  exposed,
  inScope,
  qualify,
  same,
  values,
  words,
  type Candidate,
} from "./liveValues";

export type ActionResult = { message: string } | { message: string; library: Library };

/** Largest change and number of button presses one sentence may cause. */
const MAX_AMOUNT = 1000;
const MAX_PRESSES = 100;

type Request = {
  amount: number | null;
  target: string;
  unit?: string;
  implicit: boolean;
};

/**
 * Recognises requests to change a named number, such as "Give Sarah five points", and
 * replays the app's own +/- buttons so the result matches touching them. `null` means the
 * text is not such a request and may go to the provider as a create or edit request.
 */
export function resolveAction(text: string, library: Library): ActionResult | null {
  const request = parse(normalize(text));
  if (!request) return null;
  const { target, unit, implicit } = request;
  const generic = !unit || GENERIC_UNITS.has(unit);
  if (!implicit && QUANTIFIER.test(target))
    return generic ? { message: "I can only change one value at a time for now." } : null;

  const scoped = qualify(target, library);
  if ("message" in scoped) return scoped;
  const { phrase, entries } = scoped;
  const query = implicit || generic ? phrase : `${phrase} ${unit}`;
  const found = find(query, entries, library);
  if (!found.length) {
    if (implicit) return null;
    if (!generic && find(phrase, entries, library).length)
      return { message: `I can't tell how ${unit} relate to "${phrase}".` };
    if (!generic || phrase.split(" ").length > 4) return null;
    return { message: `I couldn't find "${phrase}" to change.` };
  }
  return act(found, request, library);
}

function act(found: Candidate[], request: Request, library: Library): ActionResult {
  const touchable = found.filter((c) => c.value.steps.length);
  const options = touchable.length ? touchable : found;
  if (options.length > 1) {
    const names = options.map((c) => describe(c, library));
    return { message: `Which one: ${choice(names)}?` };
  }
  const { entry, value } = options[0]!;
  const name = describe(options[0]!, library);
  if (!value.steps.length) return { message: `${name} has no button I can use to change it.` };

  const { amount } = request;
  if (amount === null || !Number.isInteger(amount) || amount === 0)
    return { message: "Say a whole number to add or take away." };
  if (Math.abs(amount) > MAX_AMOUNT)
    return {
      message: `I can change a value by at most ${MAX_AMOUNT} at once.`,
    };
  const plan = presses(
    value.steps.map((s) => s.amount),
    amount,
  );
  if (plan && plan.length > MAX_PRESSES)
    return {
      message: `That needs more than ${MAX_PRESSES} presses, so I left ${name} alone.`,
    };
  if (!plan) {
    const steps = [...new Set(value.steps.map((s) => signed(s.amount)))].join(", ");
    return {
      message: `${name} only has ${steps} buttons, so I can't change it by ${signed(amount)}.`,
    };
  }

  const before = entry.app.state[value.key];
  let app = entry.app;
  try {
    for (const step of plan) {
      const button = exposed(app)
        .get(value.key)
        ?.steps.find((s) => s.amount === step);
      if (!button)
        return {
          message: `${name} stopped accepting changes, so nothing changed.`,
        };
      app = run(app, button.actions, button.scope);
    }
  } catch (e) {
    return {
      message: `${name} couldn't be changed: ${e instanceof Error ? e.message : e}`,
    };
  }
  const next = { ...entry, app };
  return {
    message: `${name}: ${before} → ${app.state[value.key]}`,
    library: {
      ...library,
      entries: library.entries.map((e) => (e.id === entry.id ? next : e)),
    },
  };
}

// ---- Language ----

const ONES =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  );
const TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const WORD_NUMBER = String.raw`(?:a |one )?hundred|(?:${TENS.join("|")})(?:[ -](?:${ONES.slice(1, 10).join("|")}))?|${ONES.join("|")}`;
const NUM = String.raw`(\d+(?:\.\d+)?|${WORD_NUMBER}|an?)`;
const MORE = String.raw`(?: more| extra)?`;
const UNIT = String.raw`(?: ([a-z]+))?`;
const QUANTIFIER = /^(?:everyone|everybody|all|each|every|both|others|the (?:rest|others))\b/;

const FORMS: {
  pattern: RegExp;
  sign: 1 | -1;
  read: (m: RegExpExecArray) => [string, string, string?];
}[] = [
  {
    // "give 5 points to sarah", "add two to the blue team"
    pattern: new RegExp(String.raw`^(?:give|add|award) ${NUM}${MORE}${UNIT} to (.+)$`),
    sign: 1,
    read: (m) => [m[1]!, m[3]!, m[2]],
  },
  {
    // "take 2 points from blue", "subtract three from sarah"
    pattern: new RegExp(
      String.raw`^(?:take away|take|subtract|remove|deduct|knock) ${NUM}${UNIT} (?:from|off|off of) (.+)$`,
    ),
    sign: -1,
    read: (m) => [m[1]!, m[3]!, m[2]],
  },
  {
    // "give sarah five points", "give sarah 2 in darts"
    pattern: new RegExp(String.raw`^(?:give|award) (.+?) ${NUM}${MORE}${UNIT}( (?:in|on) .+)?$`),
    sign: 1,
    read: (m) => [m[2]!, m[1]! + (m[4] ?? ""), m[3]],
  },
];
// "add two glasses": the unit names the value. Requires a numeral so "add a timer" stays an edit.
const IMPLICIT = new RegExp(String.raw`^(?:add|log|record) (?!an?\b)${NUM}${MORE} ([a-z]+)$`);

function parse(input: string): Request | null {
  const implicit = IMPLICIT.exec(input);
  if (implicit)
    return {
      amount: number(implicit[1]!),
      target: implicit[2]!,
      implicit: true,
    };
  for (const { pattern, sign, read } of FORMS) {
    const match = pattern.exec(input);
    if (!match) continue;
    const [amount, target, unit] = read(match);
    const value = number(amount);
    return {
      amount: value === null ? null : sign * value,
      target,
      unit,
      implicit: false,
    };
  }
  return null;
}

function number(word: string): number | null {
  if (/^\d/.test(word)) return Number(word);
  if (word === "a" || word === "an") return 1;
  if (word.endsWith("hundred")) return 100;
  const [tens, ones = "zero"] = word.split(/[ -]/);
  const ten = TENS.indexOf(tens!);
  if (ten >= 0) return (ten + 2) * 10 + ONES.indexOf(ones);
  const one = ONES.indexOf(word);
  return one >= 0 ? one : null;
}

function signed(n: number): string {
  return n > 0 ? `+${n}` : String(n);
}

// ---- Targets ----

/** Only search the whole library from Home. */
function find(phrase: string, named: Entry[] | null, library: Library): Candidate[] {
  const query = words(phrase);
  return inScope(named, library).flatMap((entry) =>
    values(entry)
      .filter((value) => value.names.some((name) => same(words(name), query)))
      .map((value) => ({ entry, value })),
  );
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
  const plan: number[] = [];
  for (let n = total; n > 0; n -= Math.abs(last[n]!)) plan.push(last[n]!);
  return plan;
}
