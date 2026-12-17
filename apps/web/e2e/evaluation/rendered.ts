import { expect, type Locator, type Page } from "@playwright/test";

// Generated names and layouts vary, so checks find text and controls by what a person sees
// rather than by exact labels or structure.

const buttons = "button, [role=button]";
const checkboxes = "input[type=checkbox], [role=checkbox], [role=switch]";

/** The only open app window. Fresh scenarios create exactly one tool. */
export function onlyWindow(page: Page) {
  return page.getByRole("region", { name: / window$/ });
}

export async function expectOneWindow(page: Page) {
  await expect(onlyWindow(page)).toHaveCount(1);
}

/** The assistant's latest reply bubble, whether a notice or an error. */
export function reply(page: Page) {
  return page.locator(".bubble-body").last();
}

export const saved = (page: Page) => page.evaluate(() => localStorage.getItem("forma.library.v1"));

/** Whole-word, case-insensitive. Playwright's text filters mishandle `\b`, so match in the page. */
export async function mentions(target: Locator, label: string) {
  return target.evaluate(
    (e, label) => new RegExp(`\\b${label}\\b`, "i").test((e as HTMLElement).innerText),
    label,
  );
}

export async function expectMentions(target: Locator, label: string, shown = true) {
  await expect.poll(() => mentions(target, label), { message: `mentions ${label}` }).toBe(shown);
}

type Kind = "plus" | "checkbox";

/**
 * Index into `selector` matches within `root` of the control for `label`: one whose own name
 * mentions it, else the nearest following the label's text, as rows and flat stacks both read.
 */
function controlIndex(root: Element, [label, selector, kind]: readonly [string, string, Kind]) {
  const named = new RegExp(`\\b${label}\\b`, "i");
  const plus = /\+|\badd\b|\bpoint|\bscore/i;
  const minus = /-|−|minus|remove|subtract|undo|reset/i;
  const text = (e: Element) => (e as HTMLElement).innerText ?? e.textContent ?? "";
  const name = (e: Element) =>
    [
      e.getAttribute("aria-label"),
      text(e),
      ...[...((e as HTMLInputElement).labels ?? [])].map(text),
    ].join(" ");
  const all = [...root.querySelectorAll(selector)];
  const fits = (e: Element) => kind === "checkbox" || (plus.test(name(e)) && !minus.test(name(e)));
  const own = all.find((e) => fits(e) && named.test(name(e)));
  if (own) return all.indexOf(own);
  const leaves = [...root.querySelectorAll("*")].filter(
    (e) =>
      !e.matches(selector) &&
      named.test(text(e)) &&
      ![...e.children].some((c) => named.test(text(c))),
  );
  for (const leaf of leaves) {
    for (let e = leaf.parentElement; e && root.contains(e); e = e.parentElement) {
      const inside = all.filter((c) => fits(c) && e.contains(c));
      if (inside.length === 1) return all.indexOf(inside[0]!);
      if (inside.length) break;
    }
    // A flat stack such as "Sarah 0 +1 Josh 0 +1" shares one parent.
    const after = all.find(
      (e) => fits(e) && leaf.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING,
    );
    if (after) return all.indexOf(after);
  }
  return -1;
}

async function control(win: Locator, label: string, selector: string, kind: Kind) {
  let index = -1;
  await expect
    .poll(
      async () => (index = await win.evaluate(controlIndex, [label, selector, kind] as const)),
      { message: `a ${kind} control for ${label}` },
    )
    .toBeGreaterThanOrEqual(0);
  return win.locator(selector).nth(index);
}

/** The control that adds to one person's value, as a person would tap it. */
export const plusFor = (win: Locator, person: string) => control(win, person, buttons, "plus");

export const checkboxFor = (win: Locator, item: string) =>
  control(win, item, checkboxes, "checkbox");

/**
 * The first unsigned number shown with `label`: climbs from the label's text to the nearest
 * ancestor that also shows a number. Signed numbers such as "+1" label controls, not values.
 */
export async function valueOf(win: Locator, label: string) {
  return win.evaluate((root, label) => {
    const named = new RegExp(`\\b${label}\\b`, "i");
    const number = /(?<![\d+\-−.])\d+(?:\.\d+)?(?![\d.])/;
    const text = (e: Element) => (e as HTMLElement).innerText ?? e.textContent ?? "";
    const leaves = [...root.querySelectorAll("*")].filter(
      (e) => named.test(text(e)) && ![...e.children].some((c) => named.test(text(c))),
    );
    for (const leaf of leaves) {
      for (let e: Element | null = leaf; e && root.contains(e); e = e.parentElement) {
        const after = text(e).split(named).slice(1).join(" ");
        const found = number.exec(after) ?? number.exec(text(e));
        if (found) return Number(found[0]);
      }
    }
    return undefined;
  }, label);
}

export async function expectValue(win: Locator, label: string, value: number) {
  await expect.poll(() => valueOf(win, label), { message: `${label} shows ${value}` }).toBe(value);
}

/** A count such as "3 packed" or "3 of 3". A total like "2/3" or "2 of 3" does not count as 3. */
export async function expectNumber(win: Locator, value: number) {
  const shown = () =>
    win.evaluate(
      (e, value) =>
        new RegExp(`(?<![\\d+\\-−./]|of )${value}(?![\\d.])`).test((e as HTMLElement).innerText),
      value,
    );
  await expect.poll(shown, { message: `shows ${value}` }).toBe(true);
}

/** A refusal or clarifying question: the assistant replied and nothing saved changed. */
export async function expectNothingChanged(page: Page, before: string | null) {
  await expect(reply(page)).toBeVisible();
  await expect(reply(page)).not.toHaveText("");
  expect(await saved(page)).toBe(before);
}
