import { describe, expect, test } from "vitest";
import { createApp, deleteApp, type Library } from "./library";
import { resolveAction } from "./liveActions";
import { resolveQuery } from "./liveQueries";

const empty: Library = {
  entries: [],
  widgets: [],
  reminders: [],
  active: null,
};

function game(name: string, players: string[], extra: unknown[] = []) {
  return {
    name,
    state: { ...Object.fromEntries(players.map((p) => [p, 0])), goal: 100 },
    view: [
      ["text", ["concat", "First to ", "$goal"]],
      ...players.map((p) => [
        "row",
        [
          ["text", ["concat", p[0]!.toUpperCase() + p.slice(1) + ": ", "$" + p]],
          ["button", "+5", [["increment", p, 5]]],
          ["button", "+1", [["increment", p, 1]]],
        ],
      ]),
      ...extra,
    ],
  };
}

const gameNight = game("Game night", ["sarah", "daniel", "josh", "emily"]);
const darts = game("Darts", ["ann", "raj"]);
const water = {
  name: "Water",
  state: { glasses: 3 },
  view: [
    ["text", ["concat", "Glasses: ", "$glasses"]],
    ["button", "Drink", [["increment", "glasses", 1]]],
  ],
};

function withApps(...definitions: unknown[]): Library {
  return definitions.reduce<Library>((lib, d) => createApp(lib, d), empty);
}

/** Applies spoken changes through the real action path, as a household would. */
function say(lib: Library, ...prompts: string[]): Library {
  return prompts.reduce((current, prompt) => {
    const result = resolveAction(prompt, current);
    if (!result || !("library" in result)) throw Error(`"${prompt}" changed nothing`);
    return result.library;
  }, lib);
}

/** Asks a question and checks it answered without changing anything. */
function ask(text: string, lib: Library): string | undefined {
  const before = structuredClone(lib);
  const result = resolveQuery(text, lib);
  expect(lib).toEqual(before);
  if (result) expect(Object.keys(result)).toEqual(["message"]);
  return result?.message;
}

describe("who is winning", () => {
  test.each(["Who is winning?", "Who's winning?", "who’s winning", "Who's in the lead?"])(
    "%s names the leader and margin",
    (prompt) => {
      const lib = say(withApps(gameNight), "give sarah 5", "give daniel 1", "give josh 1");
      expect(ask(prompt, lib)).toBe("Sarah leads by 4 with 5.");
    },
  );

  test("a tie names every leader and their score", () => {
    const lib = withApps(gameNight);
    expect(ask("Who's winning?", lib)).toBe("Sarah, Daniel, Josh and Emily are tied with 0.");
    const two = say(lib, "give sarah 3", "give emily 3", "give josh 1");
    expect(ask("Who's winning?", two)).toBe("Sarah and Emily are tied for the lead with 3.");
  });

  test("a goal with its own buttons is not a player", () => {
    const adjustable = game(
      "Race",
      ["ann", "raj"],
      [["button", "Goal +10", [["increment", "goal", 10]]]],
    );
    const lib = say(withApps(adjustable), "give ann 2");
    expect(ask("Who's winning?", lib)).toBe("Ann leads by 2 with 2.");
    expect(ask("What's the score?", lib)).toBe("Ann 2, Raj 0");
  });

  test("an app without comparable players is not guessed at", () => {
    const mixed = {
      name: "Mixed",
      state: { a: 1, b: 2 },
      view: [
        ["button", "+1", [["increment", "a", 1]]],
        ["button", "+2", [["increment", "b", 2]]],
      ],
    };
    expect(ask("Who's winning?", withApps(mixed))).toBe("Mixed has no scores I can compare.");
    expect(ask("Who's winning?", withApps(water))).toBe("Water has no scores I can compare.");
  });
});

describe("reading values", () => {
  test("the score lists visible players but not hidden settings", () => {
    const lib = say(withApps(gameNight), "give sarah 6", "give josh 2");
    expect(ask("What's the score?", lib)).toBe("Sarah 6, Daniel 0, Josh 2, Emily 0");
  });

  test("how many reads a single counter by its name", () => {
    const lib = withApps(water);
    expect(ask("How many glasses?", lib)).toBe("Glasses: 3");
    expect(ask("How many glasses have I had today?", say(lib, "add two glasses"))).toBe(
      "Glasses: 5",
    );
    expect(ask("how many glasses", { ...lib, active: null })).toBe("Glasses in Water: 3");
  });

  test.each(["How many glasses did I have yesterday?", "how many glasses last week"])(
    "%s is refused rather than answered with today's count",
    (prompt) => {
      const message = ask(prompt, withApps(water));
      expect(message).toMatch(/can't/);
      expect(message).not.toContain("3");
    },
  );

  test("hidden numbers cannot be read", () => {
    expect(ask("How many goals?", withApps(gameNight))).toBe(`I couldn't find "goals".`);
  });
});

describe("targets", () => {
  test("Home answers from the only app that can answer and names it", () => {
    const lib = {
      ...say(withApps(water, gameNight), "give josh 2"),
      active: null,
    };
    expect(ask("Who's winning?", lib)).toBe("In Game night, Josh leads by 2 with 2.");
    expect(ask("What's the score?", lib)).toBe("Game night: Sarah 0, Daniel 0, Josh 2, Emily 0");
  });

  test("Home asks which app when two could answer", () => {
    const lib = { ...withApps(gameNight, darts), active: null };
    expect(ask("Who's winning?", lib)).toBe("Which app: Game night or Darts?");
  });

  test("the open app wins, and a named app overrides it", () => {
    let lib = withApps(gameNight, darts);
    lib = say({ ...lib, active: lib.entries[1]!.id }, "give raj 1");
    lib = say({ ...lib, active: lib.entries[0]!.id }, "give emily 1");
    expect(ask("Who's winning?", lib)).toBe("Emily leads by 1 with 1.");
    expect(ask("Who's winning in darts?", lib)).toBe("In Darts, Raj leads by 1 with 1.");
    expect(ask("Who's winning in chess?", lib)).toBe(`I couldn't find an app called "chess".`);
  });

  test("deleted apps are ignored", () => {
    const lib = withApps(gameNight, darts);
    const hidden = { ...deleteApp(lib, lib.entries[1]!.id), active: null };
    expect(ask("Who's winning?", hidden)).toBe(
      "In Game night, Sarah, Daniel, Josh and Emily are tied with 0.",
    );
  });
});

test.each([
  "Give Sarah five points",
  "Add a win-by-ten rule",
  "Make a scoreboard for Daniel and Sarah",
  "How many players can I add?",
  "Who made this?",
])("%s is not a question about values", (prompt) => {
  expect(ask(prompt, withApps(gameNight))).toBeUndefined();
});
