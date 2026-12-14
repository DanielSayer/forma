import type { Seed } from "../src/types.ts";

// Hand-written starting apps for edit cases. Live values differ from defaults so a model
// that resets data, or a runtime that prefers generated defaults, is caught.

export const counter: Seed = {
  definition: {
    name: "Glasses",
    state: { count: 0 },
    view: [
      ["text", ["concat", "Glasses: ", "$count"]],
      ["button", "+1", [["increment", "count", 1]]],
    ],
  },
  state: { count: 5 },
};

export const scoreboard: Seed = {
  definition: {
    name: "Scoreboard",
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
    ],
  },
  state: { coral: 7, blue: 4 },
};

export const race: Seed = {
  definition: {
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
      ["when", ["gt", "$coral", 99], [["heading", "Coral wins!"]]],
      ["when", ["gt", "$blue", 99], [["heading", "Blue wins!"]]],
    ],
  },
  state: { coral: 95, blue: 92 },
};

export const players: Seed = {
  definition: {
    name: "Game night",
    state: { sarah: 0, tom: 0, mia: 0, leo: 0 },
    view: [
      [
        "grid",
        [
          ["text", ["concat", "Sarah: ", "$sarah"]],
          ["button", "+1", [["increment", "sarah", 1]]],
          ["text", ["concat", "Tom: ", "$tom"]],
          ["button", "+1", [["increment", "tom", 1]]],
          ["text", ["concat", "Mia: ", "$mia"]],
          ["button", "+1", [["increment", "mia", 1]]],
          ["text", ["concat", "Leo: ", "$leo"]],
          ["button", "+1", [["increment", "leo", 1]]],
        ],
      ],
    ],
  },
  state: { sarah: 12, tom: 8, mia: 14, leo: 3 },
};

export const packing: Seed = {
  definition: {
    name: "Packing list",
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
      ["repeat", "items", [["row", [["text", "$item"]]]]],
    ],
  },
  state: { items: ["Socks", "Charger"], draft: "" },
};

export const packingWithRemove: Seed = {
  definition: {
    name: "Packing list",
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
  state: { items: ["Socks", "Charger", "Hat"], draft: "" },
};

export const water: Seed = {
  definition: {
    name: "Water",
    state: { glasses: 0, goal: 8 },
    view: [
      ["text", ["concat", ["concat", "$glasses", " of "], "$goal"]],
      ["progress", "$glasses", "$goal"],
      ["button", "Add glass", [["increment", "glasses", 1]]],
    ],
  },
  state: { glasses: 3, goal: 8 },
};

export const chores: Seed = {
  definition: {
    name: "Dishes rota",
    state: { people: ["Ana", "Ben", "Cy"], turn: 0 },
    view: [
      ["heading", ["concat", "Turn: ", ["at", "$people", "$turn"]]],
      ["button", "Next", [["set", "turn", ["if", ["eq", "$turn", 2], 0, ["add", "$turn", 1]]]]],
    ],
  },
  state: { people: ["Ana", "Ben", "Cy"], turn: 1 },
};

export const shopping: Seed = {
  definition: {
    name: "Shopping",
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
      ["repeat", "items", [["checkbox", "$item", "$item"]]],
    ],
  },
  state: { items: ["Milk", "Eggs", "Bread"], draft: "" },
  checked: { items: [0] },
};

export const laundry: Seed = {
  definition: {
    name: "Laundry",
    state: { loads: 0 },
    view: [
      ["text", ["concat", "Loads: ", "$loads"]],
      ["progress", "$loads", 4],
      ["button", "Washed a load", [["increment", "loads", 1]]],
    ],
  },
  state: { loads: 3 },
};

export const guests: Seed = {
  definition: {
    name: "Guests",
    state: { guests: [], draft: "" },
    view: [
      [
        "row",
        [
          ["input", "Name", "draft"],
          [
            "button",
            "Add",
            [
              ["append", "guests", "$draft"],
              ["set", "draft", ""],
            ],
          ],
        ],
      ],
      ["repeat", "guests", [["text", "$item"]]],
    ],
  },
  state: { guests: ["Priya", "Sam", "Jo"], draft: "" },
};
