import { describe, expect, test } from "vitest";
import { render, run, type App, type Control } from "@forma/runtime";
import { createApp, type Library } from "./library";
import { resolveAction } from "./liveActions";

const empty: Library = { entries: [], widgets: [], reminders: [], active: null };
const players = ["sarah", "daniel", "josh", "emily"];

// Layout from the four-player reference: "Name: score" text beside +5 and +1 buttons.
const gameNight = {
  name: "Game night",
  state: Object.fromEntries(players.map((p) => [p, 0])),
  view: players.map((p) => [
    "row",
    [
      ["text", ["concat", p[0]!.toUpperCase() + p.slice(1) + ": ", "$" + p]],
      ["button", "+5", [["increment", p, 5]]],
      ["button", "+1", [["increment", p, 1]]],
    ],
  ]),
};

function flat(controls: Control[]): Control[] {
  return controls.flatMap((c) => [c, ...flat(c.children ?? [])]);
}

/** Presses a button the way Preview does, inside the row showing `label`. */
function touch(app: App, label: string, button: string): App {
  const row = flat(render(app)).find((c) =>
    c.children?.some((child) => child.label?.startsWith(label)),
  )!;
  const control = row.children!.find((c) => c.kind === "button" && c.label === button)!;
  return run(app, control.actions!, control.scope);
}

function texts(app: App): string[] {
  return flat(render(app)).flatMap((c) =>
    c.kind === "text" || c.kind === "heading" ? [c.label!] : [],
  );
}

function withApps(...definitions: unknown[]): Library {
  return definitions.reduce<Library>((lib, d) => createApp(lib, d), empty);
}

function changed(result: ReturnType<typeof resolveAction>): Library {
  expect(result).toHaveProperty("library");
  return (result as { library: Library }).library;
}

test("a spoken change after a touch has the same effect as touching and keeps the revision", () => {
  let lib = withApps(gameNight);
  const id = lib.active!;
  const entry = lib.entries[0]!;
  lib = { ...lib, entries: [{ ...entry, app: touch(entry.app, "Sarah", "+1") }] };

  const result = resolveAction("Give Sarah five points.", lib);
  const after = changed(result).entries[0]!;

  expect(result?.message).toBe("Sarah: 1 → 6");
  expect(texts(after.app)).toEqual(["Sarah: 6", "Daniel: 0", "Josh: 0", "Emily: 0"]);
  expect(after.app.state).toEqual(touch(lib.entries[0]!.app, "Sarah", "+5").state);
  expect({ ...after, app: null }).toEqual({ ...entry, app: null });
  expect(after).toMatchObject({ id, version: 1 });
  expect(after.app.definition).toEqual(entry.app.definition);
});

describe("common generated layouts", () => {
  const stacked = {
    name: "Darts",
    state: { p1: 10, p2: 10 },
    view: [
      ["p1", "Ann"],
      ["p2", "Raj"],
    ].map(([key, name]) => [
      "stack",
      [
        ["heading", name],
        ["text", "$" + key],
        [
          "row",
          [
            ["button", "+1", [["increment", key, 1]]],
            ["button", "-1", [["decrement", key, 1]]],
          ],
        ],
      ],
    ]),
  };
  const keyed = {
    name: "Quiz",
    state: { blueTeamScore: 0, red_team_score: 0 },
    view: [
      ["text", ["concat", "$blueTeamScore", ["concat", " - ", "$red_team_score"]]],
      [
        "row",
        [
          ["button", "Blue +2", [["increment", "blueTeamScore", 2]]],
          ["button", "Red +2", [["increment", "red_team_score", 2]]],
        ],
      ],
    ],
  };
  const counter = {
    name: "Water",
    state: { glasses: 0 },
    view: [
      ["text", ["concat", "Glasses: ", "$glasses"]],
      ["button", "Drink", [["increment", "glasses", 1]]],
    ],
  };

  test.each([
    ["names in a heading above nested buttons", stacked, "Take two points from Raj", "p2", 8],
    ["names from camel case keys", keyed, "add 4 to the blue team's score", "blueTeamScore", 4],
    ["names from snake case keys", keyed, "give red team six", "red_team_score", 6],
    ["names from button labels", keyed, "give blue 2 points", "blueTeamScore", 2],
    ["a unit naming a counter", counter, "Add two glasses", "glasses", 2],
    ["the app name of a single counter", counter, "add 3 to water", "glasses", 3],
  ])("%s", (_, definition, prompt, key, expected) => {
    const lib = changed(resolveAction(prompt, withApps(definition)));
    expect(lib.entries[0]!.app.state[key]).toBe(expected);
  });
});

describe("targets", () => {
  const darts = {
    name: "Darts",
    state: { sarah: 0 },
    view: [
      ["text", ["concat", "Sarah: ", "$sarah"]],
      ["button", "+1", [["increment", "sarah", 1]]],
    ],
  };

  test("Home asks which app before changing a name two apps share", () => {
    const lib = { ...withApps(gameNight, darts), active: null };
    expect(resolveAction("give sarah 2", lib)).toEqual({
      message: "Which one: Sarah in Game night or Sarah in Darts?",
    });
  });

  test("the open app wins, and a named app overrides it", () => {
    const lib = withApps(gameNight, darts);
    const [game, dartsId] = lib.entries.map((e) => e.id);
    const open = changed(resolveAction("give sarah 2", { ...lib, active: game! }));
    expect(open.entries.map((e) => e.app.state.sarah)).toEqual([2, 0]);
    const named = changed(resolveAction("give sarah 2 points in darts", { ...lib, active: game! }));
    expect(named.entries.map((e) => e.app.state.sarah)).toEqual([0, 2]);
    expect(resolveAction("give sarah 2 points in darts", lib)?.message).toBe("Sarah: 0 → 2");
    expect(lib.active).toBe(dartsId);
  });

  test("Home acts on a unique match in any app and names the app", () => {
    const lib = { ...withApps(gameNight), active: null };
    expect(resolveAction("give josh 3", lib)?.message).toBe("Josh in Game night: 0 → 3");
  });

  test("deleted apps are ignored", () => {
    const lib = withApps(gameNight, darts);
    const hidden = {
      ...lib,
      active: null,
      entries: lib.entries.map((e, i) => (i === 1 ? { ...e, deleted: true } : e)),
    };
    expect(changed(resolveAction("give sarah 1", hidden)).entries[0]!.app.state.sarah).toBe(1);
  });
});

describe("limits", () => {
  const plusFive = {
    name: "Race",
    state: { coral: 0, shown: 3 },
    view: [
      ["text", ["concat", "Coral: ", "$coral"]],
      ["text", "$shown"],
      ["when", ["lt", "$coral", 10], [["button", "+5", [["increment", "coral", 5]]]]],
    ],
  };

  test.each([
    ["Give coral three points", "Coral only has +5 buttons, so I can't change it by +3."],
    ["take 5 from coral", "Coral only has +5 buttons, so I can't change it by -5."],
    ["give coral 15", "Coral stopped accepting changes, so nothing changed."],
    ["give coral 5000 points", "I can change a value by at most 1000 at once."],
    ["add 5 to shown", "Shown has no button I can use to change it."],
    ["give bob five points", 'I couldn\'t find "bob" to change.'],
    [
      "Give everyone else two",
      'Name who to leave out first, as in "Give Sarah five points", then ask again.',
    ],
    ["Give everyone two", "I can change one value, or everyone else after you name one."],
  ])("%s explains the limit without changing anything", (prompt, message) => {
    expect(resolveAction(prompt, withApps(plusFive))).toEqual({ message });
  });

  test("a change needing too many presses is refused", () => {
    const one = {
      name: "Tally",
      state: { n: 0 },
      view: [["button", "+1", [["increment", "n", 1]]]],
    };
    expect(resolveAction("add 101 to tally", withApps(one))?.message).toMatch(
      /more than 100 presses/,
    );
    expect(changed(resolveAction("add 100 to tally", withApps(one))).entries[0]!.app.state.n).toBe(
      100,
    );
  });

  test.each([
    "Add a win-by-ten rule",
    "Actually, win by ten",
    "Make a scoreboard for Daniel and Sarah",
    "add a reset button",
    "Give each player a reset button",
    "Give everyone else a reset button",
    "Add two buttons",
    "give the app a dark theme",
    "add 3 columns",
    "Open Game night",
  ])("%s is left for the provider", (prompt) => {
    expect(resolveAction(prompt, withApps(gameNight))).toBeNull();
  });
});

test.each([
  ["Give everyone else three lives", /lives/],
  ["Give everyone else some lives", /how much/],
  ["give the rest of them a few", /few/],
  ["Give everyone three lives", /one value/],
  ["give each player 3 lives", /one value/],
  ["Give everything else 2 lives", /lives/],
  ["Give everyone else two points in Darts", /couldn't find an app called "darts"/],
  ["Give everyone else three lives in Darts", /couldn't find an app called "darts"/],
])("the group request %s is refused locally, never left for the provider", (prompt, message) => {
  const lib = withApps(gameNight);
  const result = resolveAction(prompt, lib);
  expect(result?.message).toMatch(message);
  expect(result?.library).toBeUndefined();
});

test("a missing target in the open app never changes a different app", () => {
  const lib = withApps(gameNight, {
    name: "Steps",
    state: { n: 0 },
    view: [["button", "Walk", [["increment", "n", 1]]]],
  });
  expect(resolveAction("Give Sarah five points", lib)).toEqual({
    message: expect.stringContaining("couldn't find"),
  });
});
