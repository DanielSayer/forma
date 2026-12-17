import { expect, type Page } from "@playwright/test";
import {
  checkboxFor,
  expectMentions,
  expectNothingChanged,
  expectNumber,
  expectOneWindow,
  expectValue,
  onlyWindow,
  plusFor,
  reply,
  saved,
} from "./rendered.ts";

export type TurnKind = "create" | "action" | "question" | "edit" | "ambiguous" | "unsupported";

/** Submits `prompt` through the Prompt field, waits until the turn settles, then runs `verify`. */
export type Turn = (kind: TurnKind, prompt: string, verify: () => Promise<void>) => Promise<void>;

export type Scenario = { id: string; run: (page: Page, turn: Turn) => Promise<void> };

/** Every prompt the scenarios submit, in order, for building fixtures. */
export const prompts = {
  "score-two-players": {
    create: "Keep score for Sarah and Josh. First to 20 wins.",
    action: "Give Sarah five points",
    question: "Who's winning?",
    ambiguous: "Add three points",
    edit: "Actually, you need to win by at least two",
    unsupported: "Text Josh the score",
  },
  "beach-packing-list": {
    create: "Make a packing list for the beach with towel, sunscreen and hat that I can tick off",
    action: "Tick off sunscreen",
    question: "What's left to pack?",
    edit: "Edit the checklist to always display a live count of how many items are packed.",
    unsupported: "Book us a parking space at the beach",
  },
} as const;

async function scores(page: Page, sarah: number, josh: number) {
  const win = onlyWindow(page);
  await expectValue(win, "Sarah", sarah);
  await expectValue(win, "Josh", josh);
}

async function scoreTwoPlayers(page: Page, turn: Turn) {
  const say = prompts["score-two-players"];
  const win = onlyWindow(page);
  await turn("create", say.create, async () => {
    await expectOneWindow(page);
    await expectMentions(win, "Sarah");
    await expectMentions(win, "Josh");
    await scores(page, 0, 0);
    await (await plusFor(win, "Sarah")).click();
    await scores(page, 1, 0);
  });

  await turn("action", say.action, async () => {
    await scores(page, 6, 0);
    await expect(win.getByRole("button", { name: "Undo edit" })).toHaveCount(0);
  });

  let before = await saved(page);
  await turn("question", say.question, async () => {
    await expectMentions(reply(page), "Sarah");
    expect(await saved(page)).toBe(before);
  });

  before = await saved(page);
  await turn("ambiguous", say.ambiguous, async () => {
    await expectNothingChanged(page, before);
    await expect(reply(page)).toContainText(/which|who|whose|player|Sarah|Josh/i);
    await scores(page, 6, 0);
  });

  await turn("edit", say.edit, async () => {
    await expect(win.getByRole("button", { name: "Undo edit" })).toBeVisible();
    await scores(page, 6, 0);
    await page.reload();
    await expectOneWindow(page);
    await scores(page, 6, 0);
    const josh = await plusFor(win, "Josh");
    for (let i = 0; i < 19; i++) await josh.click();
    const sarah = await plusFor(win, "Sarah");
    for (let i = 6; i < 20; i++) await sarah.click();
    await scores(page, 20, 19);
    await sarah.click();
    await scores(page, 21, 19);
    await expect(win.locator(".contents-area")).toContainText(
      /Sarah.{0,20}\b(?:wins?|winner|victory|won)\b|\b(?:winner|victory)\b.{0,20}Sarah/i,
    );
  });

  before = await saved(page);
  await turn("unsupported", say.unsupported, async () => {
    await expect(reply(page)).toContainText(
      /can['\u2019]?t|cannot|unable|don't|do not|not (?:able|available|supported)|no access|couldn['\u2019]?t/i,
    );
    await expectNothingChanged(page, before);
    await scores(page, 21, 19);
  });
}

async function packed(page: Page, items: Record<string, boolean>) {
  const win = onlyWindow(page);
  for (const [item, checked] of Object.entries(items)) {
    const box = await checkboxFor(win, item);
    if (checked) await expect(box).toBeChecked();
    else await expect(box).not.toBeChecked();
  }
}

async function beachPackingList(page: Page, turn: Turn) {
  const say = prompts["beach-packing-list"];
  const win = onlyWindow(page);
  await turn("create", say.create, async () => {
    await expectOneWindow(page);
    await packed(page, { towel: false, sunscreen: false, hat: false });
    await (await checkboxFor(win, "towel")).check();
    await packed(page, { towel: true, sunscreen: false, hat: false });
  });

  await turn("action", say.action, async () => {
    await packed(page, { towel: true, sunscreen: true, hat: false });
    await expect(win.getByRole("button", { name: "Undo edit" })).toHaveCount(0);
  });

  let before = await saved(page);
  await turn("question", say.question, async () => {
    await expectMentions(reply(page), "hat");
    await expectMentions(reply(page), "towel", false);
    await expectMentions(reply(page), "sunscreen", false);
    expect(await saved(page)).toBe(before);
  });

  await turn("edit", say.edit, async () => {
    await expect(win.getByRole("button", { name: "Undo edit" })).toBeVisible();
    await packed(page, { towel: true, sunscreen: true, hat: false });
    const content = win.locator(".contents-area");
    await expectNumber(content, 2);
    await page.reload();
    await expectOneWindow(page);
    await packed(page, { towel: true, sunscreen: true, hat: false });
    await (await checkboxFor(win, "hat")).check();
    await expectNumber(content, 3);
  });

  before = await saved(page);
  await turn("unsupported", say.unsupported, async () => {
    await expect(reply(page)).toContainText(
      /can['\u2019]?t|cannot|unable|don't|do not|not (?:able|available|supported)|no access|couldn['\u2019]?t/i,
    );
    await expectNothingChanged(page, before);
    await packed(page, { towel: true, sunscreen: true, hat: true });
  });
}

export const scenarios: Scenario[] = [
  { id: "score-two-players", run: scoreTwoPlayers },
  { id: "beach-packing-list", run: beachPackingList },
];

export const scenarioIds = scenarios.map((s) => s.id);
