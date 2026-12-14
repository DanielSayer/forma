import { expect, test } from "vitest";
import { createApp } from "./library";
import { resolveRequest } from "./requests";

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
