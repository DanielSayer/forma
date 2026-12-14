import type { Case } from "../src/types.ts";
import { add, checked, minus, near, num, remove, reset, unchecked } from "./match.ts";
import * as seed from "./seeds.ts";

// Held-out cases measure generalisation. Read only aggregate results while iterating on
// prompts or the runtime; inspecting individual outputs turns them into development cases.
export const heldout: Case[] = [
  {
    id: "fridge-list",
    category: "list",
    prompt: "List of what's in the fridge with an add box and a remove button for each thing.",
    steps: [
      { type: ".", text: "Eggs" },
      { click: "add|\\+" },
      { type: ".", text: "Jam" },
      { click: "add|\\+" },
      { click: remove, in: "eggs" },
      { notSee: "eggs" },
      { see: "jam" },
    ],
  },
  {
    id: "laundry-goal",
    category: "tracker",
    prompt:
      "Laundry loads tracker: count loads washed this week toward 4, with a progress bar and reset.",
    steps: [
      { click: "load|wash|add|\\+", times: 3 },
      { see: "progress:3/4" },
      { click: reset },
      { see: "progress:0/4" },
    ],
  },
  {
    id: "homework-unlock",
    category: "checklist",
    prompt:
      "Homework checklist for Maths, Spelling and Reading. When all three are done show 'Screen time unlocked'.",
    steps: [
      { toggle: "maths" },
      { toggle: "spelling" },
      { notSee: "screen time unlocked" },
      { toggle: "reading" },
      { see: "screen time unlocked" },
    ],
  },
  {
    id: "carpool",
    category: "rotation",
    prompt:
      "Carpool rota between the Smiths, Lees and Patels with a Next week button showing whose turn it is to drive.",
    steps: [
      { click: "next" },
      { see: "(turn|driv|week)[^\\n]*lees|lees[^\\n]*(turn|driv)" },
      { click: "next", times: 2 },
      { see: "(turn|driv|week)[^\\n]*smiths|smiths[^\\n]*(turn|driv)" },
    ],
  },
  {
    id: "pushup-challenge",
    category: "tracker",
    prompt: "Push-up challenge: log reps in sets of 10 toward 100 and show how many reps are left.",
    steps: [{ click: "10|log|set|add|\\+", times: 3 }, { see: near("left|remain|to go", 70) }],
  },
  {
    id: "bake-sale",
    category: "money",
    prompt:
      "Bake sale till: buttons for cupcake $2, cookie $1 and brownie $3, with total takings and the number of items sold.",
    steps: [
      { click: "cupcake", times: 2 },
      { click: "brownie" },
      { see: num(7) },
      { see: near("sold|items", 3) },
    ],
  },
  {
    id: "gift-ideas",
    category: "list",
    prompt:
      "Gift ideas: type an idea and add it, tick off the ones I've bought, and remove ones I've changed my mind about.",
    steps: [
      { type: ".", text: "Scarf" },
      { click: "add|\\+" },
      { type: ".", text: "Book" },
      { click: "add|\\+" },
      { toggle: "scarf" },
      { see: checked("scarf") },
      { click: remove, in: "book" },
      { notSee: "book" },
    ],
  },
  {
    id: "sleep-hours",
    category: "tracker",
    prompt: "Track hours of sleep with +1 and -1 hour buttons, and say 'Well rested' at 8 or more.",
    steps: [
      { click: "\\+", times: 8 },
      { see: "well rested" },
      { click: "-|−" },
      { notSee: "well rested" },
    ],
  },
  {
    id: "cat-fed",
    category: "checklist",
    prompt:
      "Has someone fed the cat this morning and this evening? Two checkboxes and a reset for tomorrow.",
    steps: [
      { toggle: "morning" },
      { see: checked("morning") },
      { click: reset + "|tomorrow" },
      { see: unchecked("morning") },
    ],
  },
  {
    id: "volleyball",
    category: "score",
    prompt: "Volleyball score for Home and Away, first to 25 wins, show the winner.",
    steps: [
      { click: add + "|\\+ ?1|point", in: "home", times: 24 },
      { notSee: "home[^\\n]*win|win[^\\n]*home" },
      { click: add + "|\\+ ?1|point", in: "home" },
      { see: "home[^\\n]*win|win[^\\n]*home" },
    ],
  },
  {
    id: "reward-stars",
    category: "score",
    prompt:
      "Reward chart for Mia and Leo. Each has an add star button, and at 10 stars show 'Treat earned!' for that child.",
    steps: [
      { click: "star|add|\\+", in: "mia", times: 10 },
      { see: "treat earned" },
      { see: "mia" },
    ],
  },
  {
    id: "bathroom-queue",
    category: "list",
    prompt:
      "Bathroom queue: add names, and a Next button removes the first person and shows who's in now.",
    steps: [
      { type: ".", text: "Ana" },
      { click: "add|\\+|join" },
      { type: ".", text: "Bo" },
      { click: "add|\\+|join" },
      { type: ".", text: "Cy" },
      { click: "add|\\+|join" },
      { click: "next" },
      { notSee: "ana" },
      { see: "bo" },
    ],
  },
  {
    id: "grocery-budget",
    category: "money",
    prompt:
      "Weekly grocery budget of $150: buttons to spend $10 or $25, show what's left and a warning under $20.",
    steps: [
      { click: "25", times: 5 },
      { see: num(25) },
      { notSee: "warn|low|careful|⚠" },
      { click: "10" },
      { see: num(15) },
      { see: "warn|low|careful|⚠|under" },
    ],
  },
  {
    id: "lap-counter",
    category: "tracker",
    prompt:
      "Swimming lap counter with a big tap-to-count button, an undo and the distance in metres for a 25 m pool.",
    steps: [{ click: "lap|tap|count|\\+", times: 4 }, { click: minus }, { see: num(75) }],
  },
  {
    id: "tv-limit",
    category: "time",
    gap: true,
    prompt: "Limit TV to 2 hours a day, counting down automatically while it's on.",
    steps: [{ click: "start|on" }, { see: "1:59|119" }],
  },
  {
    id: "edit-laundry-goal",
    category: "edit",
    prompt: "Change the goal to 6 loads.",
    seed: seed.laundry,
    preserve: [{ see: near("loads", 3) }],
    steps: [{ see: "progress:3/6" }],
  },
  {
    id: "edit-plus-ones",
    category: "edit",
    prompt: "Add a counter for plus-ones and show the total number of people coming.",
    seed: seed.guests,
    preserve: [{ see: "priya" }, { see: "jo" }],
    steps: [{ click: "plus|\\+" }, { see: num(4) }],
  },
  {
    id: "edit-score-minus",
    category: "edit",
    prompt: "Add a minus button for each team to fix mistakes.",
    seed: seed.scoreboard,
    preserve: [{ see: near("coral", 7) }, { see: near("blue", 4) }],
    steps: [
      { click: "-|−|minus", in: "coral" },
      { see: near("coral", 6) },
      { see: near("blue", 4) },
    ],
  },
  {
    id: "edit-goal-met",
    category: "edit",
    prompt: "Show 'Goal met!' when I reach the goal.",
    seed: seed.water,
    preserve: [{ see: "progress:3/8" }],
    steps: [{ notSee: "goal met" }, { click: "add", times: 5 }, { see: "goal met" }],
  },
  {
    id: "edit-packing-remove",
    category: "edit",
    prompt: "Add a remove button next to each item.",
    seed: seed.packing,
    preserve: [{ see: "socks" }, { see: "charger" }],
    steps: [{ click: remove, in: "socks" }, { notSee: "socks" }, { see: "charger" }],
  },
  {
    id: "edit-packing-undo-last",
    category: "edit",
    prompt: "Add a button that removes the last item I added.",
    seed: seed.packingWithRemove,
    preserve: [{ see: "socks" }, { see: "hat" }],
    steps: [{ click: "last|undo" }, { notSee: "hat" }, { see: "charger" }],
  },
];
