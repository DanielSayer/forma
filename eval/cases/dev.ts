import type { Case } from "../src/types.ts";
import { add, checked, minus, near, num, remove, reset, unchecked } from "./match.ts";
import * as seed from "./seeds.ts";

// Development cases may be inspected individually while changing prompts or the runtime.
export const dev: Case[] = [
  {
    id: "water-goal",
    category: "tracker",
    prompt:
      "Track my glasses of water with a daily goal of 8, a progress bar and add and reset buttons.",
    steps: [
      { click: "add|\\+|drink|glass", times: 2 },
      { see: "progress:2/8" },
      { click: reset },
      { see: "progress:0/8" },
    ],
  },
  {
    id: "two-teams",
    category: "score",
    prompt: "Keep score for two teams, Coral and Blue. Give each a +1 and a -1 button.",
    steps: [
      { click: "\\+ ?1", in: "coral", times: 3 },
      { click: "\\+ ?1", in: "blue", times: 3 },
      { click: "[-−] ?1", in: "blue" },
      { see: num(3), in: "coral" },
      { see: num(2), in: "blue" },
    ],
  },
  {
    id: "packing-list",
    category: "list",
    prompt:
      "Make a packing list with a text field to add items and a remove button beside each item.",
    steps: [
      { type: ".", text: "Socks" },
      { click: "add|\\+" },
      { type: ".", text: "Charger" },
      { click: "add|\\+" },
      { see: "socks" },
      { click: remove, in: "socks" },
      { notSee: "socks" },
      { see: "charger" },
    ],
  },
  {
    id: "door-tally",
    category: "tracker",
    prompt: "A tally counter for people entering the hall, with plus, minus and reset buttons.",
    steps: [
      { click: add, times: 4 },
      { click: minus },
      { see: num(3) },
      { click: reset },
      { see: num(0) },
    ],
  },
  {
    id: "four-players-100",
    category: "score",
    prompt:
      "Make a scoreboard for four players: Sarah, Tom, Mia and Leo. Each gets +5 and +1 buttons. First to 100 wins, so show the winner.",
    steps: [
      { click: "\\+ ?5", in: "sarah", times: 19 },
      { click: "\\+ ?1", in: "tom", times: 2 },
      { see: num(95), in: "sarah" },
      { notSee: "sarah[^\\n]*win|win[^\\n]*sarah" },
      { click: "\\+ ?5", in: "sarah" },
      { see: "sarah[^\\n]*win|win[^\\n]*sarah" },
    ],
  },
  {
    id: "shopping-tick",
    category: "list",
    prompt: "Shopping list where I can type an item, add it, and tick items off as I buy them.",
    steps: [
      { type: ".", text: "Milk" },
      { click: "add|\\+" },
      { type: ".", text: "Eggs" },
      { click: "add|\\+" },
      { toggle: "milk" },
      { see: checked("milk") },
      { see: unchecked("eggs") },
    ],
  },
  {
    id: "dishes-rota",
    category: "rotation",
    prompt:
      "Chore rotation for Ana, Ben and Cy. Show whose turn it is to do the dishes and a button to move to the next person, wrapping back to the start.",
    steps: [
      { see: "ana" },
      { click: "next|done|rotate|pass" },
      { see: "(turn|now|up)[^\\n]*ben|ben[^\\n]*(turn|up)" },
      { click: "next|done|rotate|pass", times: 2 },
      { see: "(turn|now|up)[^\\n]*ana|ana[^\\n]*(turn|up)" },
    ],
  },
  {
    id: "exercise-week",
    category: "tracker",
    prompt:
      "Track days I've exercised this week out of 5, with a button to log a day and a progress bar.",
    steps: [{ click: "log|add|\\+|day|exercise", times: 2 }, { see: "progress:2/5" }],
  },
  {
    id: "bill-split",
    category: "calculator",
    prompt:
      "Split a restaurant bill. Buttons add $10 or $1 to the total, buttons change the number of people (start with 2), and show each person's share.",
    steps: [
      { click: "10", times: 3 },
      { see: num(15) },
      { click: "^\\s*(\\+|add|more)[^\\d]*$|person|people" },
      { see: num(10) },
    ],
  },
  {
    id: "baby-feeds",
    category: "log",
    prompt:
      "Log baby feeds: buttons to record a feed on the left or right side, the list of feeds and the total count.",
    steps: [
      { click: "left" },
      { click: "right" },
      { click: "left" },
      { count: "^left$", kind: "text", n: 2 },
      { see: num(3) },
    ],
  },
  {
    id: "guest-list",
    category: "list",
    prompt:
      "Guest list for a party: add names with a text box, remove guests, and show how many are coming.",
    steps: [
      { type: ".", text: "Priya" },
      { click: "add|\\+" },
      { type: ".", text: "Sam" },
      { click: "add|\\+" },
      { see: num(2) },
      { click: remove, in: "priya" },
      { notSee: "priya" },
      { see: num(1) },
    ],
  },
  {
    id: "holiday-countdown",
    category: "countdown",
    prompt:
      "Days until our holiday: start at 12 with a button to cross off a day. Say 'Holiday!' when it reaches zero.",
    steps: [
      { see: num(12) },
      { notSee: "holiday!" },
      { click: "cross|day|-|−|tick", times: 12 },
      { see: "holiday!" },
    ],
  },
  {
    id: "pocket-money",
    category: "money",
    prompt:
      "Pocket money tracker: balance starts at 0, buttons to add $5 for chores and spend $2, and warn when the balance is below zero.",
    steps: [
      { click: "spend|-|−" },
      { see: "warn|negative|below|overdrawn|owe|debt|⚠" },
      { click: "chore|add|\\+" },
      { see: num(3) },
      { notSee: "warn|negative|below zero|overdrawn|owe|debt|⚠" },
    ],
  },
  {
    id: "reading-log",
    category: "list",
    prompt:
      "Reading log: type a book title and add it to a list of books I've finished, with a count of books read this year.",
    steps: [
      { type: ".", text: "Dune" },
      { click: "add|\\+|finish" },
      { type: ".", text: "Emma" },
      { click: "add|\\+|finish" },
      { see: "dune" },
      { see: num(2) },
    ],
  },
  {
    id: "plant-watering",
    category: "checklist",
    prompt:
      "Plant watering checklist for Fern, Cactus and Basil, each with a checkbox for watered today and a button to reset them all.",
    steps: [
      { toggle: "fern" },
      { see: checked("fern") },
      { see: unchecked("basil") },
      { click: reset },
      { see: unchecked("fern") },
    ],
  },
  {
    id: "pills",
    category: "checklist",
    prompt: "Did I take my morning and evening pills today? Show 'All done' when both are ticked.",
    steps: [
      { toggle: "morning" },
      { notSee: "all done" },
      { toggle: "evening" },
      { see: "all done" },
    ],
  },
  {
    id: "quiz-percent",
    category: "calculator",
    prompt:
      "Quiz night scorer: track right and wrong answers with buttons and show the percentage correct.",
    steps: [
      { click: "right|correct|✓", times: 3 },
      { click: "wrong|incorrect|✗" },
      { see: num(75) },
    ],
  },
  {
    id: "steps-goal",
    category: "tracker",
    prompt:
      "Step counter: a button adds 1000 steps toward a 10000 goal. Show progress and 'Goal reached' once done.",
    steps: [
      { click: "1000|add|\\+", times: 9 },
      { notSee: "goal reached" },
      { click: "1000|add|\\+" },
      { see: "goal reached" },
      { see: "progress:10000/10000" },
    ],
  },
  {
    id: "todo-remaining",
    category: "list",
    prompt:
      "To-do list with an add box, a remove button for each task and the number of tasks left.",
    steps: [
      { type: ".", text: "Bins" },
      { click: "add|\\+" },
      { type: ".", text: "Vacuum" },
      { click: "add|\\+" },
      { type: ".", text: "Post" },
      { click: "add|\\+" },
      { click: remove, in: "vacuum" },
      { notSee: "vacuum" },
      { see: num(2) },
    ],
  },
  {
    id: "coffee-orders",
    category: "log",
    prompt:
      "Coffee order taker: buttons for Latte, Flat white and Tea add to an order list, a Clear button empties it, and show the number of drinks.",
    steps: [
      { click: "latte" },
      { click: "^tea" },
      { click: "latte" },
      { count: "^latte$", kind: "text", n: 2 },
      { see: num(3) },
      { click: "clear" },
      { count: "^latte$", kind: "text", n: 0 },
    ],
  },
  {
    id: "workout-sets",
    category: "tracker",
    prompt:
      "Workout tracker for squats, push-ups and rows. Each has a button to log a set and its count of sets, plus a total for the session.",
    steps: [
      { click: "set|log|\\+|add", in: "squat", times: 2 },
      { click: "set|log|\\+|add", in: "rows", times: 2 },
      { see: num(4) },
    ],
  },
  {
    id: "movie-vote",
    category: "vote",
    prompt:
      "Family movie vote between Cars, Moana and Up. Tap to vote and show which film is leading.",
    steps: [
      { click: ".", in: "moana", times: 2 },
      { click: ".", in: "cars" },
      { see: "(lead|winning|top|ahead)[^\\n]*moana|moana[^\\n]*(lead|winning|ahead)" },
    ],
  },
  {
    id: "pancake-scale",
    category: "calculator",
    prompt:
      "Pancake recipe for 2 people needs 1 cup of flour and 2 eggs. Add buttons to change the servings and show the scaled amounts.",
    steps: [{ click: add, times: 2 }, { see: near("eggs?", 4) }, { see: near("flour|cups?", 2) }],
  },
  {
    id: "turns-rounds",
    category: "rotation",
    prompt:
      "Track whose turn it is between Red and Yellow, with an 'End turn' button and a round counter that goes up whenever it becomes Red's turn again.",
    steps: [
      { click: "end turn" },
      { see: "^yellow$|(turn|now|up)[^\\n]*yellow|yellow[^\\n]*(turn|up)" },
      { change: "rounds?[^\\d\\n]*(\\d+)", by: 0 },
      { click: "end turn" },
      { change: "rounds?[^\\d\\n]*(\\d+)", by: 1 },
      { see: "^red$|(turn|now|up)[^\\n]*red|red[^\\n]*(turn|up)" },
    ],
  },
  {
    id: "dog-walks",
    category: "log",
    prompt:
      "Who walked the dog? Buttons for Mum, Dad and Zoe record the name in a history list and show who walked last.",
    steps: [
      { click: "zoe" },
      { click: "dad" },
      { see: "last[^\\n]*dad|dad[^\\n]*last" },
      { count: "^zoe$", kind: "text", n: 1 },
    ],
  },
  {
    id: "bills-unpaid",
    category: "checklist",
    prompt:
      "Monthly bills checklist for Rent, Power and Internet with paid checkboxes and how many are still unpaid.",
    steps: [
      { see: near("unpaid|left|remaining|due|outstanding", 3) },
      { toggle: "rent" },
      { see: near("unpaid|left|remaining|due|outstanding", 2) },
    ],
  },
  {
    id: "bike-savings",
    category: "money",
    prompt:
      "Savings jar for a $200 bike: buttons to add $10 or $20, a progress bar, and 'Bike time!' when I reach it.",
    steps: [
      { click: "20", times: 9 },
      { click: "10", times: 2 },
      { see: "progress:200/200" },
      { see: "bike time" },
    ],
  },
  {
    id: "grandpa-tally",
    category: "tracker",
    prompt: "Count how many times grandpa says 'back in my day', with a big number and a button.",
    steps: [{ click: ".", times: 3 }, { see: num(3) }],
  },
  {
    id: "attendance",
    category: "checklist",
    prompt:
      "Class attendance for Ava, Noah, Lily and Jack with present checkboxes and a count of who is present.",
    steps: [{ toggle: "ava" }, { toggle: "lily" }, { see: near("present|here|attend", 2) }],
  },
  {
    id: "board-scores-negative",
    category: "score",
    prompt:
      "Scrabble scores for Ann and Raj. Each player has buttons for +10, +5 and +1, and highlight who is ahead.",
    steps: [
      { click: "\\+ ?10", in: "raj", times: 2 },
      { click: "\\+ ?5", in: "ann", times: 3 },
      { see: num(20), in: "raj" },
      { see: "(ahead|lead|winning)[^\\n]*raj|raj[^\\n]*(ahead|lead|winning)", orHighlight: "raj" },
      { click: "\\+ ?10", in: "ann" },
      { see: num(25), in: "ann" },
      { see: "(ahead|lead|winning)[^\\n]*ann|ann[^\\n]*(ahead|lead|winning)", orHighlight: "ann" },
    ],
  },
  {
    id: "practice-history",
    category: "records",
    prompt:
      "Log each practice session with a date and minutes. Show a total and a bar chart by date. Let me remove individual entries.",
    steps: [
      { type: "date|day", text: "2026-12-12" },
      { type: "min|duration", text: "25" },
      { click: "add|save|record|log" },
      { see: "chart:2026-12-12=25" },
      { see: near("total", 25) },
      { click: remove },
      { notSee: "chart:2026-12-12=25" },
      { see: near("total", 0) },
    ],
  },
  {
    id: "timer-teeth",
    category: "time",
    prompt: "A two minute timer for brushing teeth that counts down by itself.",
    steps: [{ see: "2:00|120|2 min" }, { seconds: 2 }, { see: "1:58|118" }],
  },
  {
    id: "celsius",
    category: "calculator",
    prompt: "Convert Celsius to Fahrenheit as I type the temperature.",
    steps: [{ type: ".", text: "100" }, { see: num(212) }],
  },
  {
    id: "dice",
    category: "random",
    gap: true,
    prompt: "Roll two dice and show the total.",
    steps: [{ click: "roll" }, { see: "total" }],
  },
  {
    id: "edit-counter-reset",
    category: "edit",
    prompt: "Add a reset button.",
    seed: seed.counter,
    preserve: [{ see: near("glasses", 5) }],
    steps: [{ click: reset }, { see: num(0) }, { click: "\\+" }, { see: num(1) }],
  },
  {
    id: "edit-counter-step",
    category: "edit",
    prompt: "Make the plus button add 2 instead of 1.",
    seed: seed.counter,
    preserve: [{ see: num(5) }],
    steps: [{ click: "\\+|add" }, { see: num(7) }],
  },
  {
    id: "edit-win-by-ten",
    category: "edit",
    prompt: "Actually, we need to win by ten.",
    seed: seed.race,
    preserve: [{ see: near("coral", 95) }, { see: near("blue", 92) }],
    steps: [
      { click: "\\+", in: "coral", times: 5 },
      { see: num(100) },
      { notSee: "coral wins" },
      { click: "\\+", in: "coral", times: 2 },
      { see: "coral wins" },
    ],
  },
  {
    id: "edit-packing-count",
    category: "edit",
    prompt: "Show how many items are on the list.",
    seed: seed.packing,
    preserve: [{ see: "socks" }, { see: "charger" }],
    steps: [{ see: num(2) }, { type: ".", text: "Hat" }, { click: "add" }, { see: num(3) }],
  },
  {
    id: "edit-packing-clear",
    category: "edit",
    prompt: "Add a button to clear the whole list.",
    seed: seed.packing,
    preserve: [{ see: "socks" }, { see: "charger" }],
    steps: [{ click: "clear|empty|reset" }, { notSee: "socks" }, { notSee: "charger" }],
  },
  {
    id: "edit-packing-tick",
    category: "edit",
    prompt: "Let me tick items off as I pack them.",
    seed: seed.packing,
    preserve: [{ see: "socks" }, { see: "charger" }],
    steps: [{ toggle: "socks" }, { see: checked("socks") }, { see: unchecked("charger") }],
  },
  {
    id: "edit-water-goal",
    category: "edit",
    prompt: "Change the daily goal to 10.",
    seed: seed.water,
    preserve: [{ see: num(3) }],
    steps: [{ see: "progress:3/10" }],
  },
  {
    id: "edit-water-undo",
    category: "edit",
    prompt: "Add an undo button that removes one glass, but never goes below zero.",
    seed: seed.water,
    preserve: [{ see: "progress:3/8" }],
    steps: [
      { click: "undo|remove|-|−" },
      { see: "progress:2/8" },
      { click: "undo|remove|-|−", times: 2 },
      { see: "progress:0/8" },
      { click: "undo|remove|-|−", ifVisible: true },
      { see: "progress:0/8" },
    ],
  },
  {
    id: "edit-rota-skip",
    category: "edit",
    prompt:
      "Add a Skip button that moves to the next person and records the skipped name in a missed list.",
    seed: seed.chores,
    preserve: [{ see: "turn: ben" }],
    steps: [{ click: "skip" }, { see: "turn[^\\n]*cy" }, { count: "^ben$", kind: "text", n: 1 }],
  },
  {
    id: "edit-tally-history",
    category: "edit",
    prompt:
      "Add a Save button that records the current count in a history list and resets it to zero.",
    seed: seed.counter,
    preserve: [{ see: num(5) }],
    steps: [{ click: "save|record" }, { see: num(0) }, { see: num(5) }],
  },
  {
    id: "edit-leaderboard",
    category: "edit",
    prompt:
      "Keep a leaderboard across games: a Game over button records the winning team's name in a list of past winners and resets both scores to zero.",
    seed: seed.scoreboard,
    preserve: [{ see: near("coral", 7) }, { see: near("blue", 4) }],
    steps: [
      { click: "game over|end|finish|record" },
      { see: near("coral", 0) },
      { see: near("blue", 0) },
      { count: "coral", kind: "text", n: 2 },
    ],
  },
  {
    id: "edit-give-sarah",
    category: "edit",
    gap: true,
    prompt: "Give Sarah five points.",
    seed: seed.players,
    preserve: [{ see: near("tom", 8) }, { see: near("mia", 14) }],
    steps: [{ see: near("sarah", 17) }],
  },
  {
    id: "edit-shopping-remaining",
    category: "edit",
    gap: true,
    prompt: "Show how many items I still need to buy.",
    seed: seed.shopping,
    preserve: [{ see: checked("milk") }, { see: unchecked("eggs") }],
    steps: [{ see: num(2) }, { toggle: "eggs" }, { see: num(1) }],
  },
];
