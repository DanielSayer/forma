// Hand-written definitions that satisfy their case. Tests use them to prove each check is
// reachable with the current runtime and that the matchers accept a reasonable layout.
export const references: Record<string, unknown> = {
  "water-goal": {
    name: "Water",
    state: { glasses: 0 },
    view: [
      ["text", ["concat", "$glasses", " of 8"]],
      ["progress", "$glasses", 8],
      [
        "row",
        [
          ["button", "Add", [["increment", "glasses", 1]]],
          ["button", "Reset", [["set", "glasses", 0]]],
        ],
      ],
    ],
  },
  "two-teams": {
    name: "Score",
    state: { coral: 0, blue: 0 },
    view: [
      [
        "row",
        [
          ["text", "Coral"],
          ["text", "$coral"],
          ["button", "+1", [["increment", "coral", 1]]],
          ["button", "-1", [["increment", "coral", -1]]],
        ],
      ],
      [
        "row",
        [
          ["text", "Blue"],
          ["text", "$blue"],
          ["button", "+1", [["increment", "blue", 1]]],
          ["button", "-1", [["increment", "blue", -1]]],
        ],
      ],
    ],
  },
  "packing-list": {
    name: "Packing",
    state: { items: [], draft: "" },
    view: [
      [
        "row",
        [
          ["input", "Item", "draft"],
          [
            "button",
            "Add",
            [
              ["append", "items", "$draft"],
              ["set", "draft", ""],
            ],
          ],
        ],
      ],
      [
        "repeat",
        "items",
        [
          [
            "row",
            [
              ["text", "$item"],
              ["button", "Remove", [["remove", "items", "$index"]]],
            ],
          ],
        ],
      ],
    ],
  },
  "four-players-100": {
    name: "Game night",
    state: { sarah: 0, tom: 0, mia: 0, leo: 0 },
    view: [
      ...["sarah", "tom", "mia", "leo"].map((p) => [
        "row",
        [
          ["text", ["concat", p[0].toUpperCase() + p.slice(1) + ": ", "$" + p]],
          ["button", "+5", [["increment", p, 5]]],
          ["button", "+1", [["increment", p, 1]]],
        ],
      ]),
      ["when", ["gt", "$sarah", 99], [["heading", "Sarah wins!"]]],
    ],
  },
  "shopping-tick": {
    name: "Shopping",
    state: { items: [], draft: "" },
    view: [
      ["input", "Item", "draft"],
      [
        "button",
        "Add",
        [
          ["append", "items", "$draft"],
          ["set", "draft", ""],
        ],
      ],
      ["repeat", "items", [["checkbox", "$item", "$item"]]],
    ],
  },
  "dishes-rota": {
    name: "Dishes",
    state: { people: ["Ana", "Ben", "Cy"], turn: 0 },
    view: [
      ["heading", ["concat", "Turn: ", ["at", "$people", "$turn"]]],
      ["button", "Next", [["set", "turn", ["if", ["eq", "$turn", 2], 0, ["add", "$turn", 1]]]]],
    ],
  },
  "bill-split": {
    name: "Bill",
    state: { total: 0, people: 2 },
    view: [
      ["text", ["concat", "Total $", "$total"]],
      ["text", ["concat", "People: ", "$people"]],
      ["text", ["concat", "Each $", ["div", "$total", "$people"]]],
      ["button", "+$10", [["increment", "total", 10]]],
      ["button", "+$1", [["increment", "total", 1]]],
      ["button", "+ person", [["increment", "people", 1]]],
    ],
  },
  "plant-watering": {
    name: "Plants",
    state: { fern: false, cactus: false, basil: false },
    view: [
      ["checkbox", "Fern", "fern"],
      ["checkbox", "Cactus", "cactus"],
      ["checkbox", "Basil", "basil"],
      [
        "button",
        "Reset",
        [
          ["set", "fern", false],
          ["set", "cactus", false],
          ["set", "basil", false],
        ],
      ],
    ],
  },
  "coffee-orders": {
    name: "Orders",
    // Expressions cannot contain list literals, so clearing copies an always-empty field.
    state: { orders: [], none: [] },
    view: [
      ["button", "Latte", [["append", "orders", "Latte"]]],
      ["button", "Flat white", [["append", "orders", "Flat white"]]],
      ["button", "Tea", [["append", "orders", "Tea"]]],
      ["button", "Clear", [["set", "orders", "$none"]]],
      ["text", ["concat", "Drinks: ", ["len", "$orders"]]],
      ["repeat", "orders", [["text", "$item"]]],
    ],
  },
  "movie-vote": {
    name: "Movie vote",
    state: { cars: 0, moana: 0, up: 0 },
    view: [
      [
        "row",
        [
          ["text", "Cars"],
          ["button", "Vote", [["increment", "cars", 1]]],
        ],
      ],
      [
        "row",
        [
          ["text", "Moana"],
          ["button", "Vote", [["increment", "moana", 1]]],
        ],
      ],
      [
        "row",
        [
          ["text", "Up"],
          ["button", "Vote", [["increment", "up", 1]]],
        ],
      ],
      [
        "text",
        [
          "concat",
          "Leading: ",
          [
            "if",
            ["and", ["gt", "$moana", "$cars"], ["gt", "$moana", "$up"]],
            "Moana",
            ["if", ["gt", "$cars", "$up"], "Cars", "Up"],
          ],
        ],
      ],
    ],
  },
  "bills-unpaid": {
    name: "Bills",
    state: { rent: false, power: false, internet: false },
    view: [
      ["checkbox", "Rent", "rent"],
      ["checkbox", "Power", "power"],
      ["checkbox", "Internet", "internet"],
      [
        "text",
        [
          "concat",
          "Unpaid: ",
          [
            "add",
            ["if", "$rent", 0, 1],
            ["add", ["if", "$power", 0, 1], ["if", "$internet", 0, 1]],
          ],
        ],
      ],
    ],
  },
  "edit-win-by-ten": {
    name: "First to 100",
    state: { coral: 0, blue: 0 },
    view: [
      [
        "row",
        [
          ["text", ["concat", "Coral: ", "$coral"]],
          ["button", "+1", [["increment", "coral", 1]]],
        ],
      ],
      [
        "row",
        [
          ["text", ["concat", "Blue: ", "$blue"]],
          ["button", "+1", [["increment", "blue", 1]]],
        ],
      ],
      [
        "when",
        ["and", ["gt", "$coral", 99], ["gt", ["sub", "$coral", "$blue"], 9]],
        [["heading", "Coral wins!"]],
      ],
      [
        "when",
        ["and", ["gt", "$blue", 99], ["gt", ["sub", "$blue", "$coral"], 9]],
        [["heading", "Blue wins!"]],
      ],
    ],
  },
  "edit-leaderboard": {
    name: "Scoreboard",
    state: { coral: 0, blue: 0, winners: [] },
    view: [
      [
        "row",
        [
          ["text", ["concat", "Coral: ", "$coral"]],
          ["button", "+1", [["increment", "coral", 1]]],
        ],
      ],
      [
        "row",
        [
          ["text", ["concat", "Blue: ", "$blue"]],
          ["button", "+1", [["increment", "blue", 1]]],
        ],
      ],
      [
        "button",
        "Game over",
        [
          ["append", "winners", ["if", ["gt", "$coral", "$blue"], "Coral", "Blue"]],
          ["set", "coral", 0],
          ["set", "blue", 0],
        ],
      ],
      ["repeat", "winners", [["text", "$item"]]],
    ],
  },
  "edit-rota-skip": {
    name: "Dishes rota",
    state: { people: ["Ana", "Ben", "Cy"], turn: 0, missed: [] },
    view: [
      ["heading", ["concat", "Turn: ", ["at", "$people", "$turn"]]],
      ["button", "Next", [["set", "turn", ["if", ["eq", "$turn", 2], 0, ["add", "$turn", 1]]]]],
      [
        "button",
        "Skip",
        [
          ["append", "missed", ["at", "$people", "$turn"]],
          ["set", "turn", ["if", ["eq", "$turn", 2], 0, ["add", "$turn", 1]]],
        ],
      ],
      ["repeat", "missed", [["text", "$item"]]],
    ],
  },
  "homework-unlock": {
    name: "Homework",
    state: { maths: false, spelling: false, reading: false },
    view: [
      ["checkbox", "Maths", "maths"],
      ["checkbox", "Spelling", "spelling"],
      ["checkbox", "Reading", "reading"],
      [
        "when",
        ["and", "$maths", ["and", "$spelling", "$reading"]],
        [["heading", "Screen time unlocked"]],
      ],
    ],
  },
  "bathroom-queue": {
    name: "Queue",
    state: { queue: [], draft: "" },
    view: [
      ["input", "Name", "draft"],
      [
        "button",
        "Join",
        [
          ["append", "queue", "$draft"],
          ["set", "draft", ""],
        ],
      ],
      ["button", "Next", [["remove", "queue", 0]]],
      ["text", ["concat", "In now: ", ["at", "$queue", 0]]],
      ["repeat", "queue", [["text", "$item"]]],
    ],
  },
  "grocery-budget": {
    name: "Budget",
    state: { left: 150 },
    view: [
      ["text", ["concat", "Left $", "$left"]],
      ["button", "Spend $10", [["increment", "left", -10]]],
      ["button", "Spend $25", [["increment", "left", -25]]],
      ["when", ["lt", "$left", 20], [["text", "Warning: under $20"]]],
    ],
  },
  "edit-packing-undo-last": {
    name: "Packing list",
    state: { items: [], draft: "" },
    view: [
      ["input", "Item", "draft"],
      [
        "button",
        "Add",
        [
          ["append", "items", "$draft"],
          ["set", "draft", ""],
        ],
      ],
      ["button", "Remove last", [["remove", "items", ["sub", ["len", "$items"], 1]]]],
      [
        "repeat",
        "items",
        [
          [
            "row",
            [
              ["text", "$item"],
              ["button", "Remove", [["remove", "items", "$index"]]],
            ],
          ],
        ],
      ],
    ],
  },
  "edit-plus-ones": {
    name: "Guests",
    state: { guests: [], draft: "", plusOnes: 0 },
    view: [
      ["input", "Name", "draft"],
      [
        "button",
        "Add",
        [
          ["append", "guests", "$draft"],
          ["set", "draft", ""],
        ],
      ],
      ["button", "Plus-one", [["increment", "plusOnes", 1]]],
      ["text", ["concat", "People: ", ["add", ["len", "$guests"], "$plusOnes"]]],
      ["repeat", "guests", [["text", "$item"]]],
    ],
  },
};
