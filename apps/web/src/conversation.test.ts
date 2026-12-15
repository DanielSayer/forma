import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { render, run, type Control } from "@forma/runtime";
import { createApp, deleteApp, editApp, loadLibrary, saveLibrary, type Library } from "./library";
import { libraryKey } from "./libraryStorage";
import { respond, type Conversation, type Reply } from "./requests";

class FakeStorage {
  items = new Map<string, string>();
  failWrites = false;
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    if (this.failWrites) throw new DOMException("Quota exceeded", "QuotaExceededError");
    this.items.set(key, value);
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
}

let store: FakeStorage;
beforeEach(() => {
  store = new FakeStorage();
  vi.stubGlobal("localStorage", store);
});
afterEach(() => vi.unstubAllGlobals());

const names = ["Daniel", "Sarah", "Josh", "Emily"];

/** A generated-style scoreboard whose buttons disappear once someone wins by `margin`. */
function scoreboard(margin: number, extra: unknown[] = []) {
  const keys = names.map((n) => n.toLowerCase());
  const wins = (p: string) => [
    "and",
    ["gte", "$" + p, 100],
    keys
      .filter((q) => q !== p)
      .map((q): unknown => ["gte", ["sub", "$" + p, "$" + q], margin])
      .reduce((a, b) => ["and", a, b]),
  ];
  const over = keys.map((p): unknown => wins(p)).reduce((a, b) => ["or", a, b]);
  return {
    name: "Game night",
    state: { ...Object.fromEntries(keys.map((k) => [k, 0])), goal: 100 },
    view: [
      ...names.map((n) => ["text", ["concat", n + ": ", "$" + n.toLowerCase()]]),
      ["when", over, [["heading", "Game over"]]],
      [
        "when",
        ["not", over],
        names.map((n) => ["button", n + " +1", [["increment", n.toLowerCase(), 1]]]),
      ],
      ...extra,
    ],
  };
}

function start(...definitions: unknown[]): Conversation {
  const created = definitions.reduce<Library>((lib, d) => createApp(lib, d), {
    entries: [],
    widgets: [],
    reminders: [],
    active: null,
  });
  return { library: saveLibrary(loadLibrary(), created), context: null };
}

function flat(controls: Control[]): Control[] {
  return controls.flatMap((c) => [c, ...flat(c.children ?? [])]);
}

/** Presses a visible control in the open app and saves, as Preview does. */
function touch(current: Conversation, label: string): Conversation {
  const { library } = current;
  const entry = library.entries.find((e) => e.id === library.active)!;
  const control = flat(render(entry.app)).find((c) => c.label === label && c.actions)!;
  const app = run(entry.app, control.actions!, control.scope);
  const next = {
    ...library,
    entries: library.entries.map((e) => (e.id === entry.id ? { ...e, app } : e)),
  };
  return { ...current, library: saveLibrary(library, next) };
}

function say(current: Conversation, text: string): Reply {
  const reply = respond(text, current);
  if (!reply) throw Error(`"${text}" would reach the provider`);
  return reply;
}

function scores(current: Conversation, key = "Game night") {
  const entry = current.library.entries.find((e) => e.name === key)!;
  return entry.app.state;
}

/** Says something that must be refused without saving or changing anything. */
function refused(current: Conversation, text: string): string {
  const saved = store.getItem(libraryKey);
  const reply = say(current, text);
  expect(reply.error).toBeUndefined();
  expect(reply.library).toBe(current.library);
  expect(reply.context).toBeNull();
  expect(store.getItem(libraryKey)).toBe(saved);
  return reply.message!;
}

describe("everyone else after a named change", () => {
  test("the game-night sequence changes only the others and keeps the revision", () => {
    let talk = touch(start(scoreboard(1)), "Sarah +1");
    talk = say(talk, "Give Sarah five points");
    expect(scores(talk)).toMatchObject({ sarah: 6, daniel: 0 });
    const definition = talk.library.entries[0]!.app.definition;

    const reply = say(talk, "Give everyone else two");
    expect(reply.message).toBe("Daniel, Josh and Emily: +2 each");
    expect(scores(reply)).toEqual({
      daniel: 2,
      sarah: 6,
      josh: 2,
      emily: 2,
      goal: 100,
    });
    expect(reply.library.entries[0]).toMatchObject({ version: 1, history: [] });
    expect(reply.library.entries[0]!.app.definition).toEqual(definition);
    expect(JSON.parse(store.getItem(libraryKey)!).entries[0].state.josh).toBe(2);

    const saved = store.getItem(libraryKey);
    const answer = say(reply, "Who's winning?");
    expect(answer.message).toBe("Sarah leads by 4 with 6.");
    expect(answer.library).toBe(reply.library);
    expect(store.getItem(libraryKey)).toBe(saved);
  });

  test.each([
    "give the others 3",
    "add 3 to everybody else",
    "give 3 points to the rest",
    "Give everyone else three more points.",
  ])("%s is understood", (text) => {
    const talk = say(start(scoreboard(1)), "give josh 1");
    expect(scores(say(talk, text))).toMatchObject({
      daniel: 3,
      sarah: 3,
      josh: 1,
      emily: 3,
    });
  });

  test("a successful question keeps the target and the action then consumes it", () => {
    let talk = say(start(scoreboard(1)), "give emily 4");
    talk = say(talk, "What's the score?");
    talk = say(talk, "give everyone else 1");
    expect(scores(talk)).toMatchObject({
      daniel: 1,
      sarah: 1,
      josh: 1,
      emily: 4,
    });
    expect(refused(talk, "give everyone else 1")).toMatch(/name/i);
  });

  test("without a named change first nothing is guessed", () => {
    expect(refused(start(scoreboard(1)), "Give everyone else two")).toMatch(/name/i);
  });

  test("plain everyone is not changed one by one", () => {
    const talk = say(start(scoreboard(1)), "give sarah 1");
    expect(refused(talk, "Give everyone two")).toMatch(/one value|everyone else/i);
  });
});

describe("stale or doubtful context is refused", () => {
  const darts = {
    name: "Darts",
    state: { ann: 0, raj: 0 },
    view: [
      ["text", ["concat", "Ann: ", "$ann"]],
      ["button", "Ann +1", [["increment", "ann", 1]]],
      ["text", ["concat", "Raj: ", "$raj"]],
      ["button", "Raj +1", [["increment", "raj", 1]]],
    ],
  };

  function named() {
    const talk = start(scoreboard(1), darts);
    const game = talk.library.entries[0]!.id;
    return say({ ...talk, library: { ...talk.library, active: game } }, "give sarah 5");
  }

  test.each<[string, (c: Conversation) => Conversation]>([
    [
      "an edit of the app",
      (c) => ({
        ...c,
        library: saveLibrary(c.library, editApp(c.library, c.library.active!, scoreboard(10))),
      }),
    ],
    [
      "deleting the app",
      (c) => ({
        ...c,
        library: saveLibrary(c.library, {
          ...deleteApp(c.library, c.library.active!),
          active: null,
        }),
      }),
    ],
    ["a failed request", (c) => say(c, "give bob 5")],
    ["an ambiguous request", (c) => say(c, "Give Sarah some points")],
    ["an unsupported request", (c) => say(c, "Reset the scores")],
    ["an unanswerable question", (c) => say(c, "Who won yesterday?")],
    ["an answered question about another app", (c) => say(c, "What's the score in Darts?")],
    [
      "a changed definition at the same version",
      (c) => {
        const library = {
          ...c.library,
          entries: c.library.entries.map((e) =>
            e.id === c.library.active
              ? {
                  ...e,
                  app: {
                    ...e.app,
                    definition: { ...e.app.definition, name: "Renamed" },
                  },
                }
              : e,
          ),
        };
        expect(library.entries[0]!.version).toBe(c.library.entries[0]!.version);
        return { ...c, library: saveLibrary(c.library, library) };
      },
    ],
  ])("after %s", (_, change) => {
    const talk = change(named());
    const before = structuredClone(talk.library.entries.map((e) => e.app.state));
    const message = refused(talk, "give everyone else 2");
    expect(message).not.toMatch(/\+2/);
    expect(talk.library.entries.map((e) => e.app.state)).toEqual(before);
  });

  test("the most recent named target in another app decides who is left out", () => {
    const talk = say(named(), "give raj 1 in darts");
    const reply = say(talk, "give everyone else 2");
    expect(scores(reply, "Darts")).toEqual({ ann: 2, raj: 1 });
    expect(scores(reply)).toMatchObject({ sarah: 5, daniel: 0 });
  });

  test("returning to the same app on a new screen invalidates the target", () => {
    const talk = named();
    const home = {
      ...talk,
      library: saveLibrary(talk.library, { ...talk.library, active: null }),
    };
    expect(refused(home, "give everyone else 2")).toMatch(/name/i);
  });

  test.each([
    "Give everyone else three lives",
    "Give everyone else some lives",
    "Give everyone three lives",
  ])("%s after a named change is refused without touching anything", (text) => {
    const talk = named();
    const before = structuredClone(talk.library.entries.map((e) => e.app.state));
    expect(refused(talk, text)).not.toMatch(/each/);
    expect(talk.library.entries.map((e) => e.app.state)).toEqual(before);
  });

  test("a value with no one else beside it is refused without saving", () => {
    const water = {
      name: "Water",
      state: { glasses: 0 },
      view: [
        ["text", ["concat", "Glasses: ", "$glasses"]],
        ["button", "Glass +1", [["increment", "glasses", 1]]],
      ],
    };
    const talk = say(start(water), "Add two glasses");
    expect(scores(talk, "Water")).toEqual({ glasses: 2 });
    const message = refused(talk, "give everyone else 2");
    expect(message).toMatch(/no one else/i);
    expect(message).not.toMatch(/undefined|\+2/);
    expect(scores(talk, "Water")).toEqual({ glasses: 2 });
  });

  test("two equally large groups make everyone else ambiguous", () => {
    const pairs = {
      name: "Pairs",
      state: { a: 0, b: 0, c: 0, d: 0 },
      view: [
        ...["a", "b"].map((k) => ["button", k + " +1", [["increment", k, 1]]]),
        ...["c", "d"].map((k) => ["button", k + " +2", [["increment", k, 2]]]),
      ],
    };
    const talk = say(start(pairs), "give a 1");
    expect(refused(talk, "give everyone else 2")).toMatch(/can't tell/i);
  });
});

describe("group changes are all or nothing", () => {
  test("a member losing its control partway leaves every value and the save untouched", () => {
    // Josh's button only shows while Daniel has nothing, so Daniel's change removes it.
    const fragile = {
      name: "Game night",
      state: { sarah: 0, daniel: 0, josh: 0 },
      view: [
        ["text", ["concat", "Sarah: ", "$sarah"]],
        ["button", "Sarah +1", [["increment", "sarah", 1]]],
        ["text", ["concat", "Daniel: ", "$daniel"]],
        ["button", "Daniel +1", [["increment", "daniel", 1]]],
        ["text", ["concat", "Josh: ", "$josh"]],
        ["when", ["lt", "$daniel", 1], [["button", "Josh +1", [["increment", "josh", 1]]]]],
      ],
    };
    const talk = say(start(fragile), "give sarah 1");
    const message = refused(talk, "give everyone else 2");
    expect(message).toMatch(/nothing changed/);
    expect(scores(talk)).toEqual({ sarah: 1, daniel: 0, josh: 0 });
  });

  test("a member without a usable button is refused before anything runs", () => {
    const steps = {
      name: "Game night",
      state: { sarah: 0, daniel: 0, josh: 0 },
      view: [
        ["text", ["concat", "Sarah: ", "$sarah"]],
        ["button", "Sarah +2", [["increment", "sarah", 2]]],
        ["text", ["concat", "Daniel: ", "$daniel"]],
        ["button", "Daniel +2", [["increment", "daniel", 2]]],
        ["text", ["concat", "Josh: ", "$josh"]],
        ["button", "Josh +2", [["increment", "josh", 2]]],
      ],
    };
    const talk = say(start(steps), "give sarah 2");
    expect(refused(talk, "give everyone else 3")).toMatch(/\+2/);
  });

  test("the total number of presses is bounded across the group", () => {
    const talk = say(start(scoreboard(1)), "give sarah 1");
    expect(refused(talk, "give everyone else 40")).toMatch(/100 presses/);
    expect(scores(say(talk, "give everyone else 33"))).toMatchObject({
      daniel: 33,
      emily: 33,
    });
  });

  test("a failed save keeps the old data and forgets the target", () => {
    const talk = say(start(scoreboard(1)), "give sarah 5");
    store.failWrites = true;
    const reply = say(talk, "give everyone else 2");
    expect(reply.error).toMatch(/couldn’t save/);
    expect(reply.library).toBe(talk.library);
    expect(reply.context).toBeNull();
    store.failWrites = false;
    expect(refused(reply, "give everyone else 2")).toMatch(/name/i);
  });

  test("a failed single save does not leave a target behind", () => {
    const talk = start(scoreboard(1));
    store.failWrites = true;
    const reply = say(talk, "give sarah 5");
    expect(reply.error).toBeDefined();
    expect(reply.context).toBeNull();
  });
});

describe("reading after the buttons disappear", () => {
  function finished() {
    let talk = say(start(scoreboard(10)), "give daniel 90");
    talk = say(talk, "give sarah 100");
    talk = { ...talk, context: null };
    const entry = talk.library.entries[0]!;
    expect(flat(render(entry.app)).some((c) => c.kind === "button")).toBe(false);
    return talk;
  }

  test("scores and the leader are still answered without saving", () => {
    const talk = finished();
    const saved = store.getItem(libraryKey);
    expect(say(talk, "What's the score?").message).toBe("Daniel 90, Sarah 100, Josh 0, Emily 0");
    expect(say(talk, "Who's winning?").message).toBe("Sarah leads by 10 with 100.");
    expect(store.getItem(libraryKey)).toBe(saved);
  });

  test("hidden controls are never pressed", () => {
    const talk = finished();
    expect(refused(talk, "give sarah 5")).toMatch(/no button/);
    expect(scores(talk).sarah).toBe(100);
  });

  test("a setting that is not on screen stays private even with a hidden button", () => {
    const settings = [
      ["when", ["eq", 1, 2], [["button", "Goal +10", [["increment", "goal", 10]]]]],
    ];
    const withGoal = start(scoreboard(10, settings));
    expect(say(withGoal, "How many goals?").message).toBe(`I couldn't find "goals".`);
    expect(say(withGoal, "What's the score?").message).toBe("Daniel 0, Sarah 0, Josh 0, Emily 0");
  });
});

describe("a household pantry uses the same mechanisms", () => {
  const items = ["Milk", "Eggs", "Rolls"];
  const pantry = {
    name: "Pantry",
    state: { milk: 1, eggs: 6, rolls: 4, budget: 30, done: false },
    view: [
      ["checkbox", "Shopping done", "done"],
      ...items.map((n) => ["text", ["concat", n + ": ", "$" + n.toLowerCase()]]),
      [
        "when",
        ["not", "$done"],
        [
          ...items.flatMap((n) => [
            ["button", n + " +1", [["increment", n.toLowerCase(), 1]]],
            ["button", n + " -1", [["decrement", n.toLowerCase(), 1]]],
          ]),
          ["when", false, [["button", "Budget +5", [["increment", "budget", 5]]]]],
        ],
      ],
    ],
  };

  test("restocking the rest after one item, then reading once the buttons are gone", () => {
    let talk = say(start(pantry), "Add 2 to milk");
    expect(talk.message).toBe("Milk: 1 → 3");
    talk = say(talk, "add one to everything else");
    expect(scores(talk, "Pantry")).toMatchObject({
      milk: 3,
      eggs: 7,
      rolls: 5,
    });
    expect(talk.library.entries[0]!.version).toBe(1);

    const entry = talk.library.entries[0]!;
    const done = run(entry.app, [["set", "done", true]]);
    talk = {
      context: null,
      library: saveLibrary(talk.library, {
        ...talk.library,
        entries: [{ ...entry, app: done }],
      }),
    };
    expect(say(talk, "How many eggs?").message).toBe("Eggs: 7");
    expect(say(talk, "How much budget?").message).not.toContain("30");
    expect(say(talk, "How many budgets?").message).toBe(`I couldn't find "budgets".`);
    expect(refused(talk, "take 1 from eggs")).toMatch(/no button/);
  });
});

test.each([
  "Add a win-by-ten rule",
  "Actually, win by ten",
  "Make a scoreboard for Daniel and Sarah",
  "Create a new app for tasks",
  "Give each player a reset button",
  "Add two buttons",
  "add a reset button",
])("%s still reaches the generator", (text) => {
  const talk = say(start(scoreboard(1)), "give sarah 1");
  expect(respond(text, talk)).toBeNull();
});
