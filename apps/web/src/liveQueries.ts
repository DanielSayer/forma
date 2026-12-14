import { normalize } from "./commands";
import type { Entry, Library } from "./library";
import {
  appsNamed,
  choice,
  describe,
  exposed,
  inScope,
  same,
  values,
  words,
  type Candidate,
  type Value,
} from "./liveValues";

type Query = { kind: "lead" | "score" } | { kind: "count"; target: string };

const IN_APP = String.raw`(?: (?:in|on) (?:the )?(.+?)(?: app)?)?$`;
const LEAD = new RegExp(
  String.raw`^who(?:'s|s| is) (?:winning|ahead|leading|in the lead)` + IN_APP,
);
const SCORE = new RegExp(
  String.raw`^(?:what(?:'s|s| is| are)|tell me|show me) the scores?` + IN_APP,
);
// "how many glasses", "how many glasses have i had today"
const COUNT = new RegExp(
  String.raw`^how many ([a-z]+)(?: (?:have|has|had|did|do|does|are|is|were)\b.*?)?(?: today| so far| now)?` +
    IN_APP,
);
// Apps keep only the current number, so a question about another time has no honest answer.
const PAST =
  /^how many .*\b(?:yesterday|ago|last|previous|before|earlier|since|week|month|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/;

/**
 * Answers questions about the numbers an app shows, such as "Who's winning?", from current
 * state without changing it. Only values the household can change by touch are read, so hidden
 * state and settings such as a goal stay private. `null` means the text is not such a question.
 */
export function resolveQuery(text: string, library: Library): { message: string } | null {
  const input = normalize(text);
  if (PAST.test(input)) return { message: "I can't see past totals yet, only the current count." };
  const [query, app] = parse(input);
  if (!query) return null;

  let named: Entry[] | null = null;
  if (app) {
    named = appsNamed(app, library);
    if (!named.length) return { message: `I couldn't find an app called "${app}".` };
    if (named.length > 1) return { message: `More than one app is called "${named[0]!.name}".` };
  }
  const entries = inScope(named, library);
  return query.kind === "count"
    ? count(query.target, entries, library)
    : compare(query.kind, entries, library);
}

function parse(input: string): [Query | null, string | undefined] {
  const lead = LEAD.exec(input);
  if (lead) return [{ kind: "lead" }, lead[1]];
  const score = SCORE.exec(input);
  if (score) return [{ kind: "score" }, score[1]];
  const many = COUNT.exec(input);
  if (many) return [{ kind: "count", target: many[1]! }, many[2]];
  return [null, undefined];
}

function count(target: string, entries: Entry[], library: Library): { message: string } {
  const query = words(target);
  // Answer with the name that matched, since a counter's button may say "Drink".
  const found: Candidate[] = entries.flatMap((entry) =>
    values(entry).flatMap((value) => {
      const name = value.names.find((n) => same(words(n), query));
      if (!value.steps.length || !name) return [];
      return [
        {
          entry,
          value: {
            ...value,
            label: name.replace(/^\w/, (c) => c.toUpperCase()),
          },
        },
      ];
    }),
  );
  if (!found.length) return { message: `I couldn't find "${target}".` };
  const names = found.map((c) => describe(c, library));
  if (found.length > 1) return { message: `Which one: ${choice(names)}?` };
  const { entry, value } = found[0]!;
  return { message: `${names[0]}: ${entry.app.state[value.key]}` };
}

/**
 * The players of an app: touchable values sharing the most common set of buttons, so a goal or
 * round counter with different controls is left out. Empty when two sets are equally common.
 */
function players(entry: Entry): Value[] {
  const groups = new Map<string, Value[]>();
  for (const value of exposed(entry.app).values()) {
    const buttons = [...new Set(value.steps.map((s) => s.amount))].sort((a, b) => a - b).join();
    groups.set(buttons, [...(groups.get(buttons) ?? []), value]);
  }
  const sizes = [...groups.values()].map((g) => g.length).sort((a, b) => b - a);
  if (sizes[0] === sizes[1]) return [];
  return [...groups.values()].find((g) => g.length === sizes[0]) ?? [];
}

function compare(kind: "lead" | "score", entries: Entry[], library: Library): { message: string } {
  const games = entries
    .map((entry) => ({ entry, players: players(entry) }))
    .filter((g) => g.players.length > 1);
  if (!games.length) {
    const verb = kind === "lead" ? "compare" : "read";
    if (entries.length === 1)
      return { message: `${entries[0]!.name} has no scores I can ${verb}.` };
    return { message: `I couldn't find scores I can ${verb}.` };
  }
  if (games.length > 1) return { message: `Which app: ${choice(games.map((g) => g.entry.name))}?` };

  const { entry, players: found } = games[0]!;
  const scores = found.map((v) => ({
    name: v.label,
    score: Number(entry.app.state[v.key]),
  }));
  const open = entry.id === library.active;
  if (kind === "score") {
    const list = scores.map((s) => `${s.name} ${s.score}`).join(", ");
    return { message: open ? list : `${entry.name}: ${list}` };
  }
  const prefix = open ? "" : `In ${entry.name}, `;

  const top = Math.max(...scores.map((s) => s.score));
  const leaders = scores.filter((s) => s.score === top).map((s) => s.name);
  if (leaders.length > 1) {
    const all = leaders.length === scores.length;
    return {
      message: `${prefix}${and(leaders)} are tied${all ? "" : " for the lead"} with ${top}.`,
    };
  }
  const next = Math.max(...scores.filter((s) => s.score !== top).map((s) => s.score));
  return {
    message: `${prefix}${leaders[0]} leads by ${top - next} with ${top}.`,
  };
}

function and(names: string[]): string {
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
