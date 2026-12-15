import { normalize } from "./commands";
import type { Entry, Library } from "./library";
import { remember, type Context } from "./context";
import { changeOthers, OTHERS } from "./liveGroups";
import { badAmount, MAX_PRESSES, plan, replay } from "./livePresses";
import {
  GENERIC_UNITS,
  choice,
  counted,
  describe,
  inScope,
  qualify,
  same,
  values,
  words,
  type Candidate,
} from "./liveValues";

/**
 * A reply, any changed library to save, and the context to keep for the next request. `speech`
 * is a natural sentence to say aloud, set only when the request succeeded.
 */
export type ActionResult = {
  message: string;
  library?: Library;
  context?: Context;
  speech?: string;
};

type Request = {
  amount: number | null;
  target: string;
  unit?: string;
  implicit: boolean;
};

/**
 * Recognises requests to change a named number, such as "Give Sarah five points", and
 * replays the app's own +/- buttons so the result matches touching them. "Everyone else"
 * changes the values compared with the last one named in `context`. `null` means the text
 * is not such a request and may go to the provider as a create or edit request.
 */
export function resolveAction(
  text: string,
  library: Library,
  context: Context | null = null,
): ActionResult | null {
  const input = normalize(text);
  const request = parse(input);
  if (!request) return GROUP_ATTEMPT.test(input) && !STRUCTURAL.test(input) ? HOW_MUCH : null;
  const { target, unit, implicit } = request;
  const generic = !unit || GENERIC_UNITS.has(unit);
  if (!implicit && QUANTIFIER.test(target)) return group(request, generic, library, context);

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

/**
 * Every recognised request about a group ends here rather than reaching the provider, which
 * would treat it as an edit. Only "everyone else" with a plain amount changes anything.
 */
function group(
  request: Request,
  generic: boolean,
  library: Library,
  context: Context | null,
): ActionResult {
  const scoped = qualify(request.target, library);
  if ("message" in scoped) return scoped;
  const { phrase, entries } = scoped;
  const app = / (?:in|on) (?:the )?(.+?)(?: app)?$/.exec(phrase);
  if (!entries && app) return { message: `I couldn't find an app called "${app[1]}".` };
  if (!OTHERS.test(phrase))
    return { message: "I can change one value, or everyone else after you name one." };
  if (!generic)
    return {
      message: `I can't tell how ${request.unit} relate to everyone else. Say a plain amount, as in "Give everyone else two".`,
    };
  return changeOthers(request.amount, entries, context, library, request.unit);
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

  const invalid = badAmount(request.amount);
  if (invalid) return { message: invalid };
  const steps = plan(value, name, request.amount!);
  if (typeof steps === "string") return { message: steps };
  if (steps.length > MAX_PRESSES)
    return {
      message: `That needs more than ${MAX_PRESSES} presses, so I left ${name} alone.`,
    };

  let app;
  try {
    app = replay(entry.app, value.key, steps, name);
  } catch (e) {
    return {
      message: `${name} couldn't be changed: ${e instanceof Error ? e.message : e}`,
    };
  }
  if (typeof app === "string") return { message: app };
  const next: Entry = { ...entry, app };
  const changed = {
    ...library,
    entries: library.entries.map((e) => (e.id === entry.id ? next : e)),
  };
  return {
    message: `${name}: ${entry.app.state[value.key]} → ${app.state[value.key]}`,
    library: changed,
    context: remember(changed, next, value.key, request.unit),
    speech: spoken(request, value.label, app.state[value.key], entry, library),
  };
}

/** "Sarah now has 6 points.", or "That's 9 glasses." when the unit named the value. */
function spoken(
  { implicit, target, unit }: Request,
  label: string,
  now: unknown,
  entry: Entry,
  library: Library,
): string {
  const where = entry.id === library.active ? "" : ` in ${entry.name}`;
  if (implicit) return `That's ${counted(now, target)}${where}.`;
  if (!unit) return `${label} now has ${now}${where}.`;
  if (GENERIC_UNITS.has(unit)) return `${label} now has ${counted(now, unit)}.`;
  return `${label} is now ${now}${where}.`;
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
const QUANTIFIER =
  /^(?:everyone|everybody|everything|all|each|every|both|others|rest|the (?:rest|others))\b/;
// "give everyone else some lives": a group change without an amount, unless it names a control.
const GROUP_ATTEMPT =
  /^(?:give|award|add|take|subtract|remove|deduct|knock)\b.*\b(?:(?:everyone|everybody|everything|all) else|the (?:others|rest)|rest of them)\b/;
const STRUCTURAL =
  /\b(?:buttons?|fields?|columns?|rows?|rules?|timers?|counters?|trackers?|lists?|sections?|checkbox(?:es)?|labels?|settings?|options?|themes?|modes?)\b/;
const HOW_MUCH = {
  message: 'Say how much to change everyone else by, as in "Give everyone else two".',
};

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
