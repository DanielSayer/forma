import { normalize } from "./commands";
import type { Entry, Library } from "./library";
import {
  appsNamed,
  choice,
  counted,
  describe,
  inScope,
  players,
  same,
  values,
  words,
  type Candidate,
} from "./liveValues";

/** `about` is the id of the app an answer read. `speech` says an answer aloud naturally. */
export type Answer = { message: string; answered?: true; about?: string; speech?: string };
type Query = { kind: "lead" | "score" } | { kind: "count"; target: string };

const IN_APP = String.raw`(?: (?:in|on) (?:the )?(.+?)(?: app)?)?$`;
const LEAD = new RegExp(
  String.raw`^who(?:'s|s| is) (?:winning|ahead|leading|in the lead)` + IN_APP,
);
const SCORE = new RegExp(
  String.raw`^(?:what(?:'s|s| is| are)|tell me|show me) the scores?` + IN_APP,
);
// "how many glasses", "how many glasses of water have I had today"
const COUNT = new RegExp(
  String.raw`^how many ([a-z]+(?: of [a-z]+(?: [a-z]+)*?)?)(?: (?:have|has|had|did|do|does|are|is|were)\b.*?)?(?: today| so far| now)?` +
    IN_APP,
);
// Apps keep only the current number, so a question about another time has no honest answer.
const PAST =
  /^how many .*\b(?:yesterday|ago|last|previous|before|earlier|since|week|month|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/;

/**
 * Answers questions about the numbers an app shows, such as "Who's winning?", from current
 * state without changing it. Only numbers on screen that touch can change, now or once a hidden
 * button returns, are read, so hidden state and settings such as a goal stay private.
 * `null` means the text is not such a question. Refusals have no `answered` flag.
 */
export function resolveQuery(text: string, library: Library): Answer | null {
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

function count(target: string, entries: Entry[], library: Library): Answer {
  const query = words(target);
  const [unit, ...rest] = target.split(" of ");
  const subject = rest.join(" of ");
  // Answer with the name that matched, since a counter's button may say "Drink".
  const found: Candidate[] = entries.flatMap((entry) =>
    values(entry).flatMap((value) => {
      if (!value.readable) return [];
      let name = value.names.find((n) => same(words(n), query));
      if (!name && subject && same(words(entry.name.replace(/ tracker$/i, "")), words(subject))) {
        name = value.names.find((n) => same(words(n), words(unit)));
      }
      if (!name) return [];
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
  const where = entry.id === library.active ? "" : ` in ${entry.name}`;
  return {
    message: `${names[0]}: ${entry.app.state[value.key]}`,
    answered: true,
    about: entry.id,
    speech: subject
      ? `${counted(entry.app.state[value.key], unit)} of ${subject}.`
      : `${counted(entry.app.state[value.key], value.label.toLowerCase())}${where}.`,
  };
}

function compare(kind: "lead" | "score", entries: Entry[], library: Library): Answer {
  const games = entries
    .map((entry) => ({ entry, players: players(entry.app) }))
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
    const each = scores.map((s) => `${s.name} ${s.score}`);
    const list = each.join(", ");
    return {
      message: open ? list : `${entry.name}: ${list}`,
      answered: true,
      about: entry.id,
      speech: `${open ? "" : `In ${entry.name}, `}${choice(each, "and")}.`,
    };
  }
  const prefix = open ? "" : `In ${entry.name}, `;

  const top = Math.max(...scores.map((s) => s.score));
  const leaders = scores.filter((s) => s.score === top).map((s) => s.name);
  if (leaders.length > 1) {
    const all = leaders.length === scores.length;
    const message = `${prefix}${choice(leaders, "and")} are tied${all ? "" : " for the lead"} with ${top}.`;
    return { message, answered: true, about: entry.id, speech: message };
  }
  const next = Math.max(...scores.filter((s) => s.score !== top).map((s) => s.score));
  return {
    message: `${prefix}${leaders[0]} leads by ${top - next} with ${top}.`,
    answered: true,
    about: entry.id,
    speech: `${leaders[0]} leads by ${top - next}.`,
  };
}
