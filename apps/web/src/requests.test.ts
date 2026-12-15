import { describe, expect, test } from "vitest";
import { createApp, type Library } from "./library";
import { resolveRequest, respond, respondToVoice, type Conversation } from "./requests";

const game = createApp(
  { entries: [], active: null, widgets: [], reminders: [] },
  {
    name: "Game",
    state: { n: 0 },
    view: [
      ["text", "$n"],
      ["button", "+1", [["increment", "n", 1]]],
    ],
  },
);

test.each([
  "Who won yesterday?",
  "What was the previous result?",
  "Reset the scores",
  "Set Sarah's score to 8",
  "Give Sarah some points",
])("%s stays local when unsupported", (text) => {
  expect(resolveRequest(text, game)).toEqual({ message: expect.any(String) });
});

test.each([
  "Can you add a win-by-ten rule?",
  "Add a reset button",
  "Actually, win by ten",
  "Make an app for tracking water",
])("%s remains a generation request", (text) => {
  expect(resolveRequest(text, game)).toBeNull();
});

test("a historical question cannot be answered using today's counter", () => {
  const water = createApp(
    { entries: [], active: null, widgets: [], reminders: [] },
    {
      name: "Water",
      state: { glasses: 7 },
      view: [
        ["text", "$glasses"],
        ["button", "Drink", [["increment", "glasses", 1]]],
      ],
    },
  );
  const reply = resolveRequest("How many glasses did I have yesterday?", water);
  expect(reply?.message).toMatch(/can't|cannot/i);
  expect(reply?.message).not.toContain("7");
});

describe("voice", () => {
  const people = ["sarah", "daniel", "josh", "emily"];
  const gameNight = {
    name: "Game night",
    state: { ...Object.fromEntries(people.map((p) => [p, 0])), sarah: 1 },
    view: people.map((p) => [
      "row",
      [
        ["text", ["concat", p[0]!.toUpperCase() + p.slice(1) + ": ", "$" + p]],
        ["button", "+5", [["increment", p, 5]]],
        ["button", "+1", [["increment", p, 1]]],
      ],
    ]),
  };
  const water = {
    name: "Water",
    state: { glasses: 3 },
    view: [
      ["text", ["concat", "Glasses: ", "$glasses"]],
      ["button", "Drink", [["increment", "glasses", 1]]],
    ],
  };
  const keep = (_: Library, next: Library) => next;

  function start(...definitions: unknown[]): Conversation {
    const library = definitions.reduce<Library>((lib, d) => createApp(lib, d), {
      entries: [],
      widgets: [],
      reminders: [],
      active: null,
    });
    return { library, context: null };
  }

  function say(current: Conversation, text: string) {
    return respondToVoice(text, current, keep);
  }

  const state = (reply: Conversation) => reply.library.entries[0]!.app.state;

  test("the game-night turns are spoken naturally from Android transcripts", () => {
    const game = start(gameNight);
    const definition = game.library.entries[0]!.app.definition;

    const five = say(game, "Give Sarah five points.");
    expect(five.speech).toBe("Sarah now has 6 points.");
    expect(state(five)).toMatchObject({ sarah: 6 });

    const others = say(five, "Give everyone else two.");
    expect(others.speech).toBe("2 points each for Daniel, Josh and Emily.");
    expect(state(others)).toMatchObject({ sarah: 6, daniel: 2, josh: 2, emily: 2 });

    const before = structuredClone(others.library);
    const lead = say(others, "Whose winning?");
    expect(lead.speech).toBe("Sarah leads by 4.");
    expect(lead.library).toEqual(before);
    expect(say(others, "What's the score?").speech).toBe("Sarah 6, Daniel 2, Josh 2 and Emily 2.");
    expect(lead.library.entries[0]!.app.definition).toEqual(definition);
    expect(lead.library.entries[0]!.version).toBe(1);
  });

  test("ties, counts and removals read naturally, naming the app from Home", () => {
    const tied = say(start(gameNight), "Give Emily one point");
    expect(tied.speech).toBe("Emily now has 1 point.");
    expect(say(tied, "Who's winning?").speech).toBe(
      "Sarah and Emily are tied for the lead with 1.",
    );

    const home = start(gameNight, water);
    home.library = { ...home.library, active: null };
    expect(say(home, "How many glasses?").speech).toBe("3 glasses in Water.");
    expect(say(home, "Give Sarah 2 points.").speech).toBe("Sarah now has 3 points.");
    const unnamed = say(home, "Give Sarah two.");
    expect(say(unnamed, "Give everyone else one.").speech).toBe(
      "1 each for Daniel, Josh and Emily.",
    );
    const drank = say(start(water), "Add two glasses.");
    expect(drank.speech).toBe("That's 5 glasses.");
  });

  test("a spoken unit and subject select the right live counter from Home", () => {
    const home = start({ ...water, state: { glasses: 11 } }, { ...water, name: "Juice" });
    home.library.active = null;
    const before = structuredClone(home.library);
    const reply = say(home, "How many glasses of water have I drank today?");
    expect(reply.speech).toBe("11 glasses of water.");
    expect(reply.library).toEqual(before);
    expect(say(home, "How many glasses of juice have I had?").speech).toBe("3 glasses of juice.");
    expect(say(home, "How many glasses of milk?").speech).toBeUndefined();
    expect(say(home, "How many glasses of water yesterday?").speech).toBeUndefined();
    expect(say(home, "How many glasses?").message).toMatch(/which one/i);
  });

  test("a checklist answer and change are spoken", () => {
    const list = start({
      name: "Shopping",
      state: { items: ["Milk", "Eggs"] },
      view: [["repeat", "items", [["checkbox", "$item", "$item"]]]],
    });
    expect(say(list, "What's left?").speech).toBe("Still left: Milk and Eggs.");
    const ticked = say(list, "Tick milk.");
    expect(ticked.speech).toBe("Checked Milk in Shopping.");
    expect(say(ticked, "What's left?").speech).toBe("Still left: Eggs.");
  });

  test.each([
    "Actually, win by ten.",
    "Add a reset button.",
    "Make an app for tracking water.",
    "Open Game night.",
    "Pin this.",
    "Delete Game night.",
  ])("%s is declined without changing anything", (text) => {
    const game = say(start(gameNight), "Give Sarah five points");
    const reply = say(game, text);
    expect(reply.library).toBe(game.library);
    expect(reply.context).toBeNull();
    expect(reply.error).toMatch(/connect/i);
    expect(reply.speech).toMatch(/use the screen/i);
  });

  test("Android punctuation never changes which number is meant", () => {
    const game = start(gameNight);
    const thousand = say(game, "OK. Give Sarah 1,000 points!");
    expect(thousand.message).toMatch(/more than 100 presses/);
    const fraction = say(game, "Give Sarah 2.5 points.");
    expect(fraction.message).toMatch(/whole number/);
    for (const reply of [thousand, fraction]) {
      expect(reply.library).toBe(game.library);
      expect(reply.speech).toBeUndefined();
    }
  });

  test("a refusal keeps its message but is not given success speech", () => {
    const reply = say(start(gameNight), "Give Sarah some points.");
    expect(reply.message).toMatch(/how much/);
    expect(reply.speech).toBeUndefined();
  });

  test("a failed save says nothing changed without reading the raw error", () => {
    const game = start(gameNight);
    const reply = respondToVoice("Give Sarah five points.", game, () => {
      throw new Error("QuotaExceededError: storage full");
    });
    expect(reply.library).toBe(game.library);
    expect(reply.error).toMatch(/Quota/);
    expect(reply.speech).toBe("Sorry, that didn't work. Nothing changed.");
  });

  test("typed requests keep their messages and still reach the provider", () => {
    const game = start(gameNight);
    expect(respond("Actually, win by ten", game, keep)).toBeNull();
    expect(respond("Give Sarah five points", game, keep)?.message).toBe("Sarah: 1 → 6");
  });
});
