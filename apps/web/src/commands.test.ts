import { describe, expect, test } from "vitest";
import { parseCommand } from "./commands";
import type { Library } from "./library";

function app(id: string, name: string, deleted = false) {
  return { id, name, deleted } as Library["entries"][number];
}

const home: Library = {
  entries: [
    app("timer", "Timer"),
    app("budget", "Budget Tracker"),
    app("notes", "Notes"),
    app("work", "Work Notes"),
    app("habit-1", "Habit Log"),
    app("habit-2", "Habit Log"),
    app("old", "Old Quiz", true),
  ],
  widgets: [
    { id: "timer", size: "small" },
    { id: "notes", size: "medium" },
  ],
  reminders: [],
  active: null,
};
const inBudget: Library = { ...home, active: "budget" };
const inTimer: Library = { ...home, active: "timer" };

const fails = expect.objectContaining({ type: "error" });

describe("open and home", () => {
  test.each([
    ["Open Timer", "timer"],
    ["launch the timer app", "timer"],
    ["show me Notes", "notes"],
    ["Notes", "notes"],
    ["open budget", "budget"],
    ["Could you switch to work notes please?", "work"],
  ])("%s", (text, id) => {
    expect(parseCommand(text, inTimer)).toEqual({ type: "open", id });
  });

  test.each(["home", "Go home!", "back to the home screen", "close this app"])("%s", (text) => {
    expect(parseCommand(text, inBudget)).toEqual({ type: "home" });
  });

  test("names must identify one live app", () => {
    expect(parseCommand("open habit log", home)).toEqual(fails);
    expect(parseCommand("open old quiz", home)).toEqual({
      type: "error",
      message: '"Old Quiz" was deleted.',
    });
    expect(parseCommand("open timr", home)).toEqual({
      type: "error",
      message: 'No app called "timr".',
    });
    expect(parseCommand("open notes", home)).toEqual({ type: "open", id: "notes" });
  });
});

describe("schedules", () => {
  test.each([
    ["show Timer every Friday at 5pm", home, "timer", 5, 17 * 60],
    ["Schedule this for Mondays at 9:30 a.m.", inBudget, "budget", 1, 9 * 60 + 30],
    ["open notes at 17:00 on sundays", home, "notes", 0, 17 * 60],
    ["show me budget tracker each wed at noon", home, "budget", 3, 12 * 60],
    ["pop up Timer at 12am every Saturday", home, "timer", 6, 0],
  ])("%s", (text, library, id, day, minute) => {
    expect(parseCommand(text, library)).toEqual({ type: "schedule", id, day, minute });
  });

  test.each([
    ["show Timer every day at 5pm", "one weekday"],
    ["show Timer every Friday at 5", "5am or 5pm"],
    ["show Timer every Friday", "Add a time"],
    ["open Timer at 5pm", "Add a weekday"],
    ["show Timer every Friday at 13pm", "valid time"],
    ["schedule Timr every Friday at 5pm", 'No app called "timr"'],
  ])("rejects %s", (text, message) => {
    expect(parseCommand(text, home)).toEqual({
      type: "error",
      message: expect.stringContaining(message),
    });
  });

  test("schedule-shaped feature requests reach the provider", () => {
    expect(parseCommand("show a reminder every Friday at 5pm", inBudget)).toBeNull();
    expect(parseCommand("show the weekly total every Friday at 5pm", inBudget)).toBeNull();
  });

  test("cancels the current or named app's schedule", () => {
    expect(parseCommand("cancel schedule", inBudget)).toEqual({ type: "cancel", id: "budget" });
    expect(parseCommand("Cancel the schedule for Timer", home)).toEqual({
      type: "cancel",
      id: "timer",
    });
    expect(parseCommand("cancel timer's schedule", home)).toEqual({ type: "cancel", id: "timer" });
    expect(parseCommand("stop showing Notes every Friday", home)).toEqual({
      type: "cancel",
      id: "notes",
    });
  });

  test("schedule cancellation needs an exact target", () => {
    expect(parseCommand("cancel schedule", home)).toEqual(fails);
    expect(parseCommand("unschedule budget", home)).toEqual(fails);
    expect(parseCommand("stop showing the total", inBudget)).toBeNull();
  });
});

describe("widgets", () => {
  test("pins the current or named app", () => {
    expect(parseCommand("pin this", inBudget)).toEqual({ type: "pin", id: "budget" });
    expect(parseCommand("add Budget Tracker to my home screen", home)).toEqual({
      type: "pin",
      id: "budget",
    });
    expect(parseCommand("pin timer", home)).toEqual({
      type: "error",
      message: '"Timer" is already pinned.',
    });
  });

  test("unpins only pinned apps named exactly", () => {
    expect(parseCommand("unpin timer", home)).toEqual({ type: "unpin", id: "timer" });
    expect(parseCommand("remove Notes from the home screen", home)).toEqual({
      type: "unpin",
      id: "notes",
    });
    expect(parseCommand("unpin", inTimer)).toEqual({ type: "unpin", id: "timer" });
    expect(parseCommand("unpin", home)).toEqual(fails);
    expect(parseCommand("unpin Budget Tracker", home)).toEqual({
      type: "error",
      message: '"Budget Tracker" isn\'t pinned.',
    });
    expect(parseCommand("unpin work", home)).toEqual(fails);
  });

  test("resizes named widgets", () => {
    expect(parseCommand("make timer large", home)).toEqual({
      type: "resize",
      id: "timer",
      size: "large",
    });
    expect(parseCommand("make the notes widget bigger", inBudget)).toEqual({
      type: "resize",
      id: "notes",
      size: "large",
    });
    expect(parseCommand("resize this widget to medium", inTimer)).toEqual({
      type: "resize",
      id: "timer",
      size: "medium",
    });
    expect(parseCommand("make timer smaller", home)).toEqual({
      type: "error",
      message: '"Timer" is already small.',
    });
    expect(parseCommand("make the budget widget small", home)).toEqual(fails);
  });

  test("moves named widgets", () => {
    expect(parseCommand("move notes to the front", home)).toEqual({
      type: "move",
      id: "notes",
      to: "first",
    });
    expect(parseCommand("move the timer widget right", inBudget)).toEqual({
      type: "move",
      id: "timer",
      to: "right",
    });
    expect(parseCommand("put Timer at the end of the list", home)).toEqual({
      type: "move",
      id: "timer",
      to: "last",
    });
  });
});

test("library deletion never goes to generation", () => {
  expect(parseCommand("delete this app", inBudget)).toEqual(fails);
  expect(parseCommand("delete Timer", home)).toEqual(fails);
});
describe("undo", () => {
  test("undoes the current or named app", () => {
    expect(parseCommand("undo", inBudget)).toEqual({ type: "undo", id: "budget" });
    expect(parseCommand("Undo that.", inBudget)).toEqual({ type: "undo", id: "budget" });
    expect(parseCommand("undo the last change to Timer", home)).toEqual({
      type: "undo",
      id: "timer",
    });
  });

  test("needs a target", () => {
    expect(parseCommand("undo", home)).toEqual(fails);
    expect(parseCommand("undo changes to budget", home)).toEqual(fails);
  });
});

describe("create and edit requests reach the provider", () => {
  test.each([
    "make a timer app",
    "open a new budget planner",
    "show me a chart of spending by month",
    "add a button that resets the timer",
    "delete the completed tasks",
    "pin the header to the top",
    "make the title bigger",
    "make timer large",
    "move the button to the left",
    "remove the clock widget",
    "undo the colour change",
    "this",
    "",
  ])("%s", (text) => {
    expect(parseCommand(text, inBudget)).toBeNull();
  });
});
