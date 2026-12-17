import type { Page } from "@playwright/test";
import { prompts } from "./scenarios.ts";

const players = ["Sarah", "Josh"];
function game(margin: number) {
  const wins = (p: string, q: string) => [
    "and",
    ["gte", "$" + p, 20],
    ["gte", ["sub", "$" + p, "$" + q], margin],
  ];
  const sarah = wins("Sarah", "Josh");
  return {
    name: "Game",
    state: { Sarah: 0, Josh: 0 },
    view: [
      ...players.map((p) => ["text", p + ": $" + p]),
      [
        "when",
        ["or", sarah, wins("Josh", "Sarah")],
        [["heading", ["if", sarah, "Sarah wins", "Josh wins"]]],
        players.map((p) => ["button", p + " +1", [["increment", p, 1]]]),
      ],
    ],
  };
}
function beach(edited: boolean) {
  const items = ["towel", "sunscreen", "hat"];
  const view: unknown[] = items.map((item) => ["checkbox", item, item]);
  const count = items
    .map<unknown>((item) => ["if", "$" + item, 1, 0])
    .reduce((a, b) => ["add", a, b]);
  if (edited) view.push(["text", ["concat", "Packed: ", count]]);
  return { name: "Beach", state: { towel: false, sunscreen: false, hat: false }, view };
}

export async function fixtures(page: Page) {
  const score = prompts["score-two-players"];
  const list = prompts["beach-packing-list"];
  await page.route("**/api/generate", (route) => {
    const { prompt, definition } = route.request().postDataJSON();
    const isGame = prompt === score.create || prompt === score.edit;
    return route.fulfill({
      json: { definition: isGame ? game(definition ? 2 : 1) : beach(!!definition) },
    });
  });
  await page.route("**/api/decide", (route) => {
    const { input } = route.request().postDataJSON();
    const { request, apps, observations, afterAction } = input;
    const id = apps[0]?.id;
    const respond = (json: object) => route.fulfill({ json });
    if (request === score.create || request === list.create)
      return respond({ tool: "create", instruction: request });
    if (request === score.edit || request === list.edit)
      return respond({ tool: "edit", id, instruction: request });
    if (request === score.ambiguous)
      return respond({ tool: "clarify", message: "Which player should get the points?" });
    if (request === score.unsupported || request === list.unsupported)
      return respond({ tool: "clarify", message: "I can't send texts or book parking." });
    const read = request === score.question || request === list.question;
    if (!observations[id])
      return respond({ tool: "inspect", ids: [id], intent: read ? "read" : "act" });
    if (read || afterAction)
      return respond({
        tool: "answer",
        id,
        message: read
          ? request === score.question
            ? "Sarah leads by six."
            : "Only the hat is left."
          : "Done.",
      });
    const playing = request === score.action;
    const target = observations[id].controls.find(
      (c: { label?: string }) => c.label === (playing ? "Sarah +1" : "sunscreen"),
    );
    return respond({
      tool: "act",
      id,
      steps: [{ control: target.id, value: playing ? "" : "true", times: playing ? 5 : 1 }],
    });
  });
}
