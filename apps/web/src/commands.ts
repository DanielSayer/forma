import type { Library } from "./library";

type Size = "small" | "medium" | "large";
type Direction = "first" | "last" | "left" | "right";

export type Command =
  | { type: "open" | "pin" | "unpin" | "undo" | "cancel"; id: string }
  | { type: "home" }
  | { type: "resize"; id: string; size: Size }
  | { type: "move"; id: string; to: Direction }
  | { type: "schedule"; id: string; day: number; minute: number }
  | { type: "error"; message: string };

type Failure = Extract<Command, { type: "error" }>;
type Parser = (input: string, library: Library) => Command | null;

/**
 * Recognises app-management phrases. `null` means the text is not a command and
 * should go to the generation provider as a create or edit request.
 */
export function parseCommand(text: string, library: Library): Command | null {
  const input = normalize(text);
  if (!input) return null;
  for (const parse of parsers) {
    const command = parse(input, library);
    if (command) return command;
  }
  const removal = /^(?:delete|remove|erase|destroy) (.+)$/.exec(input);
  if (removal && (/\bapps?\b/.test(removal[1]) || resolve(removal[1], library, { strong: false })))
    return error("Use Manage in Library to delete an app.");
  return null;
}

const HOME = String.raw`(?:the |my )?home(?: ?screen)?`;
const DAY = String.raw`(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tues?|wed|thu|thurs?|fri|sat)s?`;
const TIME = String.raw`(noon|midnight|\d{1,2}(?::\d{2})? ?(?:am|pm)?)(?: o'?clock)?`;
const SHOW = String.raw`^(show(?: me)?|open|launch|schedule|bring up|pull up|pop up)`;
const RECUR = String.raw`(?:every|each|on|for)`;
const UNSUPPORTED_RECUR = String.raw`(?:every day|each day|daily|every weekday|on weekdays|weekdays|every weekend|on weekends|weekends|every morning|every evening|every night|every week|weekly)`;
const DEICTIC =
  /^(?:this|it|that|this app|that app|the app|current app|the current app|this widget|that widget|the widget)$/;
const SIZES: Size[] = ["small", "medium", "large"];
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/(\d|\s)([ap])\.m\.?/g, "$1$2m")
    .replace(/,/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.!?]+$/, "")
    .replace(/^(?:hey |ok |okay |please |(?:can|could|would|will) you (?:please )?)+/, "")
    .replace(/ please$/, "")
    .trim();
}

function error(message: string): Failure {
  return { type: "error", message };
}

function cleanName(name: string): string {
  const words = name
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  while (words.length > 1 && ["the", "my"].includes(words[0]!)) words.shift();
  while (words.length > 1 && ["app", "widget"].includes(words.at(-1)!)) words.pop();
  return words.join(" ");
}

function looksLikeName(phrase: string): boolean {
  return phrase.split(" ").length <= 4 && !/^(?:a|an|new|some|another)\b/.test(phrase);
}

function nameOf(library: Library, id: string): string {
  return library.entries.find((e) => e.id === id)?.name ?? "That app";
}

type Lookup = {
  /** Report a missing name as an error instead of handing the text to the provider. */
  strong: boolean;
  /** Accept a unique whole-word part of a name. Never used for destructive commands. */
  partial?: boolean;
};

function resolve(phrase: string, library: Library, lookup: Lookup): string | Failure | null {
  if (DEICTIC.test(phrase)) return library.active ?? error("Open an app first, or name the app.");
  const query = cleanName(phrase);
  if (!query) return null;
  const live = library.entries.filter((e) => !e.deleted);
  const exact = live.filter((e) => cleanName(e.name) === query);
  if (exact.length === 1) return exact[0]!.id;
  if (exact.length > 1) return error(`More than one app is called "${exact[0]!.name}".`);
  if (lookup.partial) {
    const close = live.filter((e) => ` ${cleanName(e.name)} `.includes(` ${query} `));
    if (close.length === 1) return close[0]!.id;
    if (close.length > 1 && lookup.strong) {
      return error(`Which app: ${close.map((e) => e.name).join(", ")}?`);
    }
  }
  if (!lookup.strong || !looksLikeName(phrase)) return null;
  const deleted = library.entries.find((e) => e.deleted && cleanName(e.name) === query);
  return error(deleted ? `"${deleted.name}" was deleted.` : `No app called "${phrase}".`);
}

function withTarget(
  phrase: string,
  library: Library,
  lookup: Lookup,
  build: (id: string) => Command | null,
): Command | null {
  const found = resolve(phrase, library, lookup);
  if (found === null || typeof found !== "string") return found;
  return build(found);
}

function widgetOf(library: Library, id: string) {
  return library.widgets.find((w) => w.id === id);
}

const HOME_PHRASE = new RegExp(
  String.raw`^(?:home|go home|go back|back|go back home|back home|home ?screen|(?:go |take me )?(?:back )?to ${HOME}|(?:show|open)(?: me)? ${HOME}|close(?: this| the| it)?(?: app)?|exit(?: this)?(?: app)?)$`,
);

const parseHome: Parser = (input) => (HOME_PHRASE.test(input) ? { type: "home" } : null);

const parseUndo: Parser = (input, library) => {
  if (
    /^(?:undo|revert)(?: (?:that|it|this|(?:the |my )?(?:last )?(?:change|edit)))?$/.test(input)
  ) {
    if (!library.active) return error("Open an app to undo its last change.");
    return { type: "undo", id: library.active };
  }
  const named =
    /^(?:undo|revert) (?:the |my )?(?:last )?(?:changes?|edits?) (?:to|in|on|for) (.+)$/.exec(
      input,
    );
  if (named)
    return withTarget(named[1]!, library, { strong: true }, (id) => ({ type: "undo", id }));
  const bare = /^undo (.+)$/.exec(input);
  if (bare) return withTarget(bare[1]!, library, { strong: false }, (id) => ({ type: "undo", id }));
  return null;
};

const STOP = String.raw`(?:cancel|remove|delete|clear|stop|turn off|disable|end)`;

const parseCancel: Parser = (input, library) => {
  const cancel = (id: string): Command => ({ type: "cancel", id });
  const unscheduleThis = new RegExp(
    `^${STOP} (?:the |this |that |its |my )?(?:schedule|scheduling)$`,
  );
  if (unscheduleThis.test(input) || input === "unschedule" || input === "unschedule this") {
    if (!library.active) return error("Open an app or name the app whose schedule to cancel.");
    return cancel(library.active);
  }
  const named =
    new RegExp(`^${STOP} (?:the )?schedule (?:for|of|on) (.+)$`).exec(input) ??
    new RegExp(`^${STOP} (.+?)(?:'s|s')? schedule$`).exec(input) ??
    /^unschedule (.+)$/.exec(input);
  if (named) return withTarget(named[1]!, library, { strong: true }, cancel);
  const stopShowing =
    /^(?:stop (?:showing|opening|scheduling)|(?:don't|do not) (?:show|open)) (.+?)(?: (?:every|each|on) .+| anymore| any more| automatically)?$/.exec(
      input,
    );
  if (stopShowing) return withTarget(stopShowing[1]!, library, { strong: false }, cancel);
  return null;
};

function parseTime(raw: string): number | Failure {
  if (raw === "noon") return 720;
  if (raw === "midnight") return 0;
  const [, hourText, minuteText, meridiem] = /^(\d{1,2})(?::(\d{2}))? ?(am|pm)?$/.exec(raw)!;
  const hour = Number(hourText);
  const minute = Number(minuteText ?? 0);
  const invalid = error(`"${raw}" isn't a valid time.`);
  if (minute > 59) return invalid;
  if (meridiem) {
    if (hour < 1 || hour > 12) return invalid;
    return ((hour % 12) + (meridiem === "pm" ? 12 : 0)) * 60 + minute;
  }
  if (hour > 23) return invalid;
  const twentyFourHour = hour >= 13 || hourText!.startsWith("0");
  if (!twentyFourHour) return error(`Did you mean ${hour}am or ${hour}pm?`);
  return hour * 60 + minute;
}

const SCHEDULE_DAY_FIRST = new RegExp(`${SHOW} (.+?) (?:${RECUR} )?${DAY} (?:at )?${TIME}$`);
const SCHEDULE_TIME_FIRST = new RegExp(`${SHOW} (.+?) (?:at )?${TIME} (?:${RECUR} )?${DAY}$`);
const SCHEDULE_UNSUPPORTED = new RegExp(`${SHOW} (.+?) ${UNSUPPORTED_RECUR}(?: at ${TIME})?$`);
const SCHEDULE_NO_TIME = new RegExp(`${SHOW} (.+?) ${RECUR} ${DAY}$`);
const SCHEDULE_NO_DAY = new RegExp(`${SHOW} (.+?) at ${TIME}$`);

const parseSchedule: Parser = (input, library) => {
  const dayFirst = SCHEDULE_DAY_FIRST.exec(input);
  const timeFirst = dayFirst ? null : SCHEDULE_TIME_FIRST.exec(input);
  if (dayFirst || timeFirst) {
    const [, verb, phrase, day, time] = dayFirst ?? [
      ...timeFirst!.slice(0, 3),
      timeFirst![4],
      timeFirst![3],
    ];
    return withTarget(phrase!, library, { strong: verb === "schedule" }, (id) => {
      const minute = parseTime(time!);
      if (typeof minute !== "number") return minute;
      return { type: "schedule", id, day: DAYS.indexOf(day!.slice(0, 3)), minute };
    });
  }
  const incomplete: [RegExp, string][] = [
    [SCHEDULE_UNSUPPORTED, 'Schedules repeat on one weekday, like "every Friday at 5pm".'],
    [SCHEDULE_NO_TIME, 'Add a time, like "every Friday at 5pm".'],
    [SCHEDULE_NO_DAY, 'Add a weekday, like "every Friday at 5pm".'],
  ];
  for (const [pattern, message] of incomplete) {
    const match = pattern.exec(input);
    if (!match) continue;
    return withTarget(match[2]!, library, { strong: match[1] === "schedule" }, () =>
      error(message),
    );
  }
  return null;
};

function stripHome(input: string, joiners: string): { body: string; home: boolean } {
  const body = input.replace(new RegExp(` (?:${joiners}) ${HOME}$`), "");
  return { body, home: body !== input };
}

const parseUnpin: Parser = (input, library) => {
  const unpin = (id: string): Command => {
    if (widgetOf(library, id)) return { type: "unpin", id };
    return error(`"${nameOf(library, id)}" isn't pinned.`);
  };
  const { body } = stripHome(input, "from|off|off of");
  const direct = /^unpin(?: (.+))?$/.exec(body);
  if (direct) return withTarget(direct[1] ?? "this", library, { strong: true }, unpin);
  const fromHome = new RegExp(`^(?:remove|take|drop) (.+?) (?:from|off|off of) ${HOME}$`).exec(
    input,
  );
  if (fromHome) return withTarget(fromHome[1]!, library, { strong: true }, unpin);
  const widget = /^(?:remove|delete|hide) (.+ widget)$/.exec(input);
  if (widget) return withTarget(widget[1]!, library, { strong: library.active === null }, unpin);
  return null;
};

const parsePin: Parser = (input, library) => {
  const pin = (id: string): Command => {
    if (widgetOf(library, id)) return error(`"${nameOf(library, id)}" is already pinned.`);
    return { type: "pin", id };
  };
  const { body, home } = stripHome(input, "to|on|onto");
  const direct = /^pin(?: (.+))?$/.exec(body);
  const toHome = new RegExp(`^(?:add|put|send) (.+?) (?:to|on|onto) ${HOME}$`).exec(input);
  const asWidget = /^(?:add|make|turn|save) (.+?) (?:as |into )?(?:a )?widget$/.exec(input);
  const strong = home || Boolean(toHome) || library.active === null;
  const phrase = direct ? (direct[1] ?? "this") : (toHome ?? asWidget)?.[1];
  if (!phrase) return null;
  return withTarget(phrase, library, { strong, partial: strong }, pin);
};

const RESIZE =
  /^(?:make|set|resize|change|turn|switch) (.+?) (?:(?:to|into) )?(?:(?:a|the) )?(?:size )?(small|medium|large|big|bigger|larger|smaller|tiny|huge)(?: (?:size|sized|widget))?$/;
const MOVE =
  /^(?:move|put|shift|drag|place) (.+?) (?:(?:to|at|on|towards) )?(?:the )?(?:very )?(left|right|front|start|beginning|first|top|end|last|back|bottom)(?: (?:of|on) (?:the |my )?(?:list|row|widgets|home(?: ?screen)?))?$/;

/** Inside an app, size and position words usually describe the app's content, so need "widget". */
function widgetLookup(input: string, library: Library): Lookup | null {
  const named = /\bwidget\b/.test(input);
  if (!named && library.active !== null) return null;
  return { strong: named, partial: true };
}

function resize(current: Size, word: string, name: string): Size | Failure {
  if (word === "big" || word === "huge") return "large";
  if (word === "tiny") return "small";
  if (word !== "bigger" && word !== "larger" && word !== "smaller") return word as Size;
  const next = SIZES[SIZES.indexOf(current) + (word === "smaller" ? -1 : 1)];
  return next ?? error(`"${name}" is already ${current}.`);
}

const parseResize: Parser = (input, library) => {
  const match = RESIZE.exec(input);
  const lookup = match && widgetLookup(input, library);
  if (!match || !lookup) return null;
  return withTarget(match[1]!, library, lookup, (id) => {
    const widget = widgetOf(library, id);
    if (!widget) return error(`"${nameOf(library, id)}" isn't pinned.`);
    const size = resize(widget.size, match[2]!, nameOf(library, id));
    return typeof size === "string" ? { type: "resize", id, size } : size;
  });
};

const DIRECTIONS: Record<string, Direction> = {
  left: "left",
  right: "right",
  front: "first",
  start: "first",
  beginning: "first",
  first: "first",
  top: "first",
  end: "last",
  last: "last",
  back: "last",
  bottom: "last",
};

const parseMove: Parser = (input, library) => {
  const match = MOVE.exec(input);
  const lookup = match && widgetLookup(input, library);
  if (!match || !lookup) return null;
  return withTarget(match[1]!, library, lookup, (id) => {
    if (!widgetOf(library, id)) return error(`"${nameOf(library, id)}" isn't pinned.`);
    return { type: "move", id, to: DIRECTIONS[match[2]!]! };
  });
};

const parseOpen: Parser = (input, library) => {
  const open = (id: string): Command => ({ type: "open", id });
  const strong = /^(?:open|launch|switch to|fire up) (?:up )?(.+)$/.exec(input);
  if (strong) return withTarget(strong[1]!, library, { strong: true, partial: true }, open);
  const weak = /^(?:show(?: me)?|go to|bring up|pull up|take me to|run) (.+)$/.exec(input);
  if (!weak && DEICTIC.test(input)) return null;
  return withTarget(weak?.[1] ?? input, library, { strong: false }, open);
};

const parsers: Parser[] = [
  parseHome,
  parseUndo,
  parseCancel,
  parseSchedule,
  parseUnpin,
  parsePin,
  parseResize,
  parseMove,
  parseOpen,
];
