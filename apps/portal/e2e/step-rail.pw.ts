import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./support/gates.js";
import { readFixtures } from "./support/fixtures.js";
import {
  KS,
  checkOption,
  chooseRadio,
  continueStep,
  enterDate,
  fillText,
  startKitchenSink,
  stepServed,
} from "./support/kitchen-sink.js";
import { fillNativeDate, submitStep } from "./support/no-js.js";
import { starveScripts } from "./support/script-starve.js";
import { waitForHydration } from "./support/hydration.js";

const WIDE = { width: 1024, height: 900 };
const NARROW = { width: 390, height: 844 };
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function expectNoAxeViolations(page: Page, label: string): Promise<void> {
  const results = await new AxeBuilder({ page })
    .exclude("nextjs-portal")
    .options({ runOnly: { type: "tag", values: TAGS } })
    .analyze();
  const summary = results.violations.map((v) => `${v.id} (${v.nodes.length})`).join(", ");
  expect(results.violations, `axe violations at "${label}": ${summary}`).toEqual([]);
  expect(results.passes.length, `axe ran no rules at "${label}"`).toBeGreaterThan(0);
}

function rail(page: Page): Locator {
  return page.getByTestId("step-rail");
}

function railItem(scope: Locator, label: string): Locator {
  return scope.locator("[data-rail-state]").filter({ hasText: label });
}

async function expectStates(scope: Locator, expected: Record<string, string>): Promise<void> {
  for (const [label, state] of Object.entries(expected)) {
    await expect(railItem(scope, label), label).toHaveAttribute("data-rail-state", state);
  }
}

/** Resolved against a probe, so a token and a painted edge are read in the same units. */
async function token(page: Page, name: string): Promise<string> {
  return page.evaluate((property) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${property})`;
    document.documentElement.append(probe);
    const painted = globalThis.getComputedStyle(probe).color;
    probe.remove();
    return painted;
  }, name);
}

async function walkToCoverHydrated(page: Page, slug: string): Promise<void> {
  await startKitchenSink(page, slug);
  await fillText(page, KS.fullName, "Ada Lovelace");
  await enterDate(page, "05171990");
  await continueStep(page);
  await chooseRadio(page, "No");
  await checkOption(page, "Breakdown");
  await continueStep(page);
}

test.describe("side rail, scripted", () => {
  test("names every step, links the completed ones, and jumps back through the cursor", async ({
    page,
  }) => {
    await page.setViewportSize(WIDE);
    const { railSlug } = readFixtures();
    await startKitchenSink(page, railSlug);

    await expect(rail(page)).toBeVisible();
    await expect(page.getByTestId("progress")).toHaveCount(0);
    await expect(page.getByTestId("step-rail-fold")).toBeHidden();
    await expectStates(rail(page), {
      "About you": "current",
      "Driving history": "ahead",
      "Your cover": "notNeeded",
    });
    await expect(railItem(rail(page), "About you")).toHaveAttribute("aria-current", "step");
    await expect(railItem(rail(page), "Your cover")).toContainText("Not needed");
    await expect(
      page.getByTestId("step-rail-list"),
      "a short list with nothing to scroll is no tab stop",
    ).not.toHaveAttribute("tabindex");

    // An edge, so the current marker is drawn in the ring token and not the brand fill.
    // The row's own fill and weight set it apart from the step ahead as well.
    const current = railItem(rail(page), "About you");
    const ahead = railItem(rail(page), "Driving history");
    const ring = await token(page, "--color-focus-ring");
    await expect(current.locator("[data-rail-marker]")).toHaveCSS("border-top-color", ring);
    await expect(ahead.locator("[data-rail-marker]")).not.toHaveCSS("border-top-color", ring);
    await expect(current).toHaveCSS("font-weight", "600");
    await expect(ahead).not.toHaveCSS("font-weight", "600");
    const fill = await token(page, "--color-ghost-active");
    await expect(current).toHaveCSS("background-color", fill);
    await expect(ahead).not.toHaveCSS("background-color", fill);
    await expect(rail(page).locator("a[data-rail-state]")).toHaveCount(0);
    await expectNoAxeViolations(page, "side rail, first step");

    await fillText(page, KS.fullName, "Ada Lovelace");
    await enterDate(page, "05171990");
    await continueStep(page);
    await chooseRadio(page, "No");
    await expectStates(rail(page), { "Your cover": "ahead" });
    await checkOption(page, "Breakdown");
    await continueStep(page);

    await expectStates(rail(page), {
      "About you": "completed",
      "Driving history": "completed",
      "Your cover": "current",
    });
    await expect(
      rail(page).locator("a:not([data-rail-state])"),
      "the rail lists steps, with no question links under the current one",
    ).toHaveCount(0);

    const served = stepServed(page);
    await rail(page)
      .getByRole("link", { name: /About you/ })
      .click();
    await served;
    await expect(page.getByRole("textbox", { name: KS.fullName })).toHaveValue("Ada Lovelace");
    await expectStates(rail(page), {
      "About you": "current",
      "Driving history": "completed",
      "Your cover": "ahead",
    });
    await expectNoAxeViolations(page, "side rail, after a back-jump");

    const forward = stepServed(page);
    await rail(page)
      .getByRole("link", { name: /Driving history/ })
      .click();
    await forward;
    await expectStates(rail(page), { "Driving history": "current", "Your cover": "ahead" });

    await chooseRadio(page, "Yes");
    await expectStates(rail(page), { "Driving history": "current", "Your cover": "notNeeded" });
    await expect(page.getByRole("textbox", { name: KS.count })).toBeVisible();
  });

  test("reaches every completed step from the keyboard", async ({ page }) => {
    await page.setViewportSize(WIDE);
    const { railSlug } = readFixtures();
    await walkToCoverHydrated(page, railSlug);

    const link = rail(page).getByRole("link", { name: /About you/ });
    await link.focus();
    await expect(link).toBeFocused();
    const served = stepServed(page);
    await page.keyboard.press("Enter");
    await served;
    await expect(railItem(rail(page), "About you")).toHaveAttribute("aria-current", "step");
  });

  test("folds into a top indicator with a disclosure below the breakpoint", async ({ page }) => {
    await page.setViewportSize(NARROW);
    const { railSlug } = readFixtures();
    await walkToCoverHydrated(page, railSlug);

    const fold = page.getByTestId("step-rail-fold");
    await expect(rail(page)).toBeHidden();
    await expect(fold).toBeVisible();
    await expect(page.getByTestId("progress-fold")).toHaveText("Step 3 of 3");
    const list = fold.getByRole("navigation", { name: "Steps" });
    await expect(list).toBeHidden();

    await fold.locator("summary").click();
    await expect(list).toBeVisible();
    await expectStates(list, {
      "About you": "completed",
      "Driving history": "completed",
      "Your cover": "current",
    });
    await expect(
      list.locator("a:not([data-rail-state])"),
      "the fold lists steps, with no question links under the current one",
    ).toHaveCount(0);
    await expectNoAxeViolations(page, "narrow fold, open");

    const served = stepServed(page);
    await list.getByRole("link", { name: /About you/ }).click();
    await served;
    await expect(page.getByTestId("progress-fold")).toHaveText("Step 1 of 3");
    await expect(fold.getByRole("navigation", { name: "Steps" })).toBeHidden();
  });
});

test.describe("progress modes", () => {
  test("none shows no progress at either width", async ({ page }) => {
    const { railNoneSlug } = readFixtures();
    await page.setViewportSize(WIDE);
    await startKitchenSink(page, railNoneSlug);
    for (const size of [WIDE, NARROW]) {
      await page.setViewportSize(size);
      await expect(page.getByTestId("progress")).toHaveCount(0);
      await expect(page.getByTestId("step-rail")).toBeHidden();
      await expect(page.getByTestId("step-rail-fold")).toHaveCount(0);
    }
    await expectNoAxeViolations(page, "progress mode none");
  });

  test("top indicator is the default where the version carries no appearance", async ({ page }) => {
    const { kitchenSinkSlug } = readFixtures();
    await page.setViewportSize(WIDE);
    await startKitchenSink(page, kitchenSinkSlug);
    await expect(page.getByTestId("progress")).toHaveText("Step 1 of 3");
    await expect(page.getByTestId("step-rail")).toHaveCount(0);
    await expect(page.getByTestId("step-rail-fold")).toHaveCount(0);
  });
});

test.describe("side rail without scripting", () => {
  test.use({ javaScriptEnabled: false });

  async function start(page: Page, slug: string): Promise<string> {
    await page.goto(`/f/${slug}`);
    await page.getByRole("button", { name: "Start" }).click();
    await page.waitForURL(/\/s\/ses_/);
    return new URL(page.url()).pathname;
  }

  async function walkToHistory(page: Page, slug: string): Promise<string> {
    const flowPath = await start(page, slug);
    await page.locator('input[name="q_full_name"]').fill("Ada Lovelace");
    await fillNativeDate(page, "q_dob", "1990-05-17");
    await submitStep(page);
    return flowPath;
  }

  test("a completed step is a plain link back, and a forward cursor is refused", async ({
    page,
  }) => {
    await page.setViewportSize(WIDE);
    const { railSlug } = readFixtures();
    const fresh = await start(page, railSlug);
    await page.goto(`${fresh}?step=1`);
    await expectStates(rail(page), { "About you": "current", "Driving history": "ahead" });
    await expect(rail(page).locator("a[data-rail-state]")).toHaveCount(0);

    await walkToHistory(page, railSlug);
    await expectStates(rail(page), { "About you": "completed", "Driving history": "current" });

    await rail(page)
      .getByRole("link", { name: /About you/ })
      .click();
    await page.waitForURL(/\?step=0$/);
    await expect(page.locator('input[name="q_full_name"]')).toHaveValue("Ada Lovelace");
    await expectStates(rail(page), { "About you": "current", "Driving history": "ahead" });

    await fillNativeDate(page, "q_dob", "1990-02-31");
    await submitStep(page);
    await expect(page).toHaveURL(/\?step=0$/);
    await expectStates(rail(page), { "About you": "current" });
    await expect(page.getByTestId("error-summary")).toBeVisible();

    await fillNativeDate(page, "q_dob", "1990-05-17");
    await submitStep(page);
    await expectStates(rail(page), { "About you": "completed", "Driving history": "current" });
  });

  test("the narrow fold opens and links back without script", async ({ page }) => {
    await page.setViewportSize(NARROW);
    const { railSlug } = readFixtures();
    await walkToHistory(page, railSlug);
    const fold = page.getByTestId("step-rail-fold");
    await fold.locator("summary").click();
    const list = fold.getByRole("navigation", { name: "Steps" });
    await expect(list).toBeVisible();
    await list.getByRole("link", { name: /About you/ }).click();
    await page.waitForURL(/\?step=0$/);
    await expect(page.getByTestId("progress-fold")).toHaveText("Step 1 of 2");
  });
});

test("axe: the no-JS fallback render of the rail and its fold has zero violations", async ({
  page,
}) => {
  const { railSlug } = readFixtures();
  const starvation = await starveScripts(page);
  await page.setViewportSize(WIDE);
  await page.goto(`/f/${railSlug}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.waitForURL(/\/s\/ses_/);
  await page.locator('input[name="q_full_name"]').fill("Ada Lovelace");
  await fillNativeDate(page, "q_dob", "1990-05-17");
  await submitStep(page);
  expect(
    starvation.starvedCount(),
    "scripts were starved, so this is the no-JS render",
  ).toBeGreaterThan(0);
  await expectStates(rail(page), { "About you": "completed", "Driving history": "current" });
  await expectNoAxeViolations(page, "no-JS side rail");

  await page.setViewportSize(NARROW);
  await page.getByTestId("step-rail-fold").locator("summary").click();
  await expect(page.getByTestId("step-rail-fold").getByRole("navigation")).toBeVisible();
  await expectNoAxeViolations(page, "no-JS narrow fold, open");
});

const LONG_STEPS = 26;
const DESK = { width: 1280, height: 800 };
const LANDSCAPE = { width: 844, height: 390 };

async function startLong(page: Page): Promise<void> {
  const { longRailSlug } = readFixtures();
  await page.goto(`/f/${longRailSlug}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.waitForURL(/\/s\/ses_/);
  await waitForHydration(page);
}

async function continueTimes(page: Page, times: number): Promise<void> {
  for (let press = 0; press < times; press += 1) await continueStep(page);
}

/** The row sits wholly inside the list's own box, which is what "in view" means for a box that scrolls. */
async function expectInBox(list: Locator, row: Locator): Promise<void> {
  await expect
    .poll(async () => {
      const [box, item] = await Promise.all([list.boundingBox(), row.boundingBox()]);
      if (box === null || item === null) return false;
      return item.y >= box.y - 1 && item.y + item.height <= box.y + box.height + 1;
    })
    .toBe(true);
}

function current(scope: Locator): Locator {
  return scope.locator('[aria-current="step"]');
}

test.describe("side rail on a long form", () => {
  test("scrolls in its own box and keeps the current step in view", async ({ page }) => {
    await page.setViewportSize(DESK);
    await startLong(page);
    const list = page.getByTestId("step-rail-list");
    await expect(page.getByTestId("rail-count")).toHaveText(`Step 1 of ${String(LONG_STEPS)}`);
    await expect(list.locator("li")).toHaveCount(LONG_STEPS);
    const overflow = await list.evaluate((box) => box.scrollHeight - box.clientHeight);
    expect(overflow, "the list is longer than its box").toBeGreaterThan(0);

    const listBox = await list.boundingBox();
    if (listBox === null) throw new Error("the rail's list has no box");
    await page.mouse.move(listBox.x + listBox.width / 2, listBox.y + listBox.height / 2);
    await page.mouse.wheel(0, 240);
    await expect.poll(() => list.evaluate((box) => box.scrollTop)).toBeGreaterThan(0);
    expect(await page.evaluate(() => globalThis.scrollY), "the page did not move").toBe(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollHeight - globalThis.innerHeight),
      "a step that fits the screen leaves the page nothing to scroll, however long the rail",
    ).toBeLessThanOrEqual(0);

    await list.evaluate((box) => {
      box.scrollTop = box.scrollHeight;
    });
    const last = await list.locator("li").last().boundingBox();
    expect(
      (last?.y ?? Number.POSITIVE_INFINITY) + (last?.height ?? 0),
      "the list alone reaches its last row",
    ).toBeLessThanOrEqual(DESK.height);

    await continueTimes(page, 17);
    await expect(current(list)).toContainText("Traffic offences");
    await expectInBox(list, current(list));
    expect(await list.evaluate((box) => box.scrollTop)).toBeGreaterThan(0);

    const served = stepServed(page);
    await list.getByRole("link", { name: /^About you/ }).click();
    await served;
    await expect(current(list)).toContainText("About you");
    await expectInBox(list, current(list));
    await expectNoAxeViolations(page, "long rail, after a back-jump");
  });

  test("collapses to a strip and expands, and the choice survives a reload", async ({
    page,
    context,
  }) => {
    await page.setViewportSize(DESK);
    await startLong(page);
    const root = page.locator("html");
    const list = page.getByTestId("step-rail-list");
    await expect(list, "no completed step to tab to, so the list takes the stop").toHaveAttribute(
      "tabindex",
      "0",
    );
    await expectNoAxeViolations(page, "long rail, expanded");

    await continueStep(page);
    await expectLayout(page, "shown");
    await page.getByRole("button", { name: "Hide steps" }).click();
    await expect(root).toHaveAttribute("data-rail", "hidden");
    await expect(list).toBeHidden();
    const expand = page.getByRole("button", { name: "Show steps" });
    await expect(expand).toBeFocused();
    await expect(expand).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByTestId("rail-compact")).toContainText(`2/${String(LONG_STEPS)}`);
    await expect(rail(page).getByRole("link")).toHaveCount(0);
    await expectLayout(page, "hidden");
    await expectNoAxeViolations(page, "long rail, collapsed");

    const cookie = (await context.cookies()).find((entry) => entry.name === "qcms-rail");
    expect(cookie).toMatchObject({ value: "hidden", path: "/", sameSite: "Lax" });

    await page.reload();
    await expect(root).toHaveAttribute("data-rail", "hidden");
    await expect(page.getByRole("button", { name: "Show steps" })).toBeVisible();
    await expect(list).toBeHidden();

    await page.getByRole("button", { name: "Show steps" }).click();
    await expect(root).toHaveAttribute("data-rail", "shown");
    await expect(list).toBeVisible();
    await expect(page.getByRole("button", { name: "Hide steps" })).toBeFocused();
    await expectLayout(page, "shown");
    await page.reload();
    await expect(list).toBeVisible();
  });

  test("the fold's list is capped and opens on the current step at phone width", async ({
    page,
  }) => {
    await page.setViewportSize(NARROW);
    await startLong(page);
    await continueTimes(page, 14);
    const fold = page.getByTestId("step-rail-fold");
    await fold.locator("summary").click();
    const list = page.getByTestId("step-rail-fold-list");
    await expect(list).toBeVisible();
    const { capped, overflows } = await list.evaluate((box) => ({
      capped: box.getBoundingClientRect().height <= globalThis.innerHeight * 0.56,
      overflows: box.scrollHeight > box.clientHeight,
    }));
    expect(capped, "the list stops well short of the screen").toBe(true);
    expect(overflows, "and scrolls on its own").toBe(true);
    await expect(current(list)).toContainText("Commuting");
    await expectInBox(list, current(list));
    const card = await page.getByTestId("step-card").boundingBox();
    expect(card?.y ?? Number.POSITIVE_INFINITY, "the step still starts on the screen").toBeLessThan(
      NARROW.height,
    );
    await expectTargets(page, fold, list);
    await expectNoAxeViolations(page, "long fold, open");

    const before = await list.evaluate((box) => box.scrollTop);
    await swipe(page, list, -240);
    await expect.poll(() => list.evaluate((box) => box.scrollTop)).toBeGreaterThan(before);
    expect(
      await page.evaluate(() => globalThis.scrollY),
      "a swipe in the list leaves the page",
    ).toBe(0);
    await swipe(page, list, -4000);
    await expect
      .poll(() => list.evaluate((box) => box.scrollHeight - box.clientHeight - box.scrollTop))
      .toBeLessThanOrEqual(1);
    expect(
      await page.evaluate(() => globalThis.scrollY),
      "a swipe past the list's end does not carry on into the page",
    ).toBe(0);

    const served = stepServed(page);
    await list.getByRole("link", { name: /^About you/ }).click();
    await served;
    await expect(page.getByTestId("progress-fold")).toHaveText(`Step 1 of ${String(LONG_STEPS)}`);
    await expect(list, "a jump lands with the fold closed").toBeHidden();
  });

  test("opens on the first step with the list as its only tab stop", async ({ page }) => {
    await page.setViewportSize(NARROW);
    await startLong(page);
    const fold = page.getByTestId("step-rail-fold");
    await fold.locator("summary").click();
    const list = page.getByTestId("step-rail-fold-list");
    await expect(current(list)).toContainText("About you");
    await expectInBox(list, current(list));
    await expect(list, "nothing to tab to in a list that scrolls").toHaveAttribute("tabindex", "0");
    await expectNoAxeViolations(page, "long fold, open at the first step");
  });

  test("leaves the step and its Continue reachable on a landscape phone", async ({ page }) => {
    await page.setViewportSize(LANDSCAPE);
    await startLong(page);
    await continueTimes(page, 5);
    await page.getByTestId("step-rail-fold").locator("summary").click();
    const list = page.getByTestId("step-rail-fold-list");
    await expect(list).toBeVisible();
    const height = await list.evaluate((box) => box.getBoundingClientRect().height);
    expect(height, "the cap leaves most of a short screen to the step").toBeLessThanOrEqual(
      LANDSCAPE.height * 0.56,
    );
    await expectInBox(list, current(list));
    await continueStep(page);
    await expect(page.getByTestId("progress-fold")).toHaveText(`Step 7 of ${String(LONG_STEPS)}`);
  });
});

/** A touch drag inside the box; a negative distance scrolls its content down. */
async function swipe(page: Page, box: Locator, distance: number): Promise<void> {
  const area = await box.boundingBox();
  if (area === null) throw new Error("nothing to swipe");
  const x = area.x + area.width / 2;
  const from = distance < 0 ? area.y + area.height - 10 : area.y + 10;
  const session = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", y: number) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y }],
    });
  const strokes = Math.ceil(Math.abs(distance) / (area.height - 20));
  const step = Math.sign(distance) * (area.height - 20);
  for (let stroke = 0; stroke < strokes; stroke += 1) {
    await touch("touchStart", from);
    for (let part = 1; part <= 10; part += 1) await touch("touchMove", from + (step * part) / 10);
    await touch("touchEnd", from + step);
  }
  await session.detach();
}

async function expectTargets(page: Page, fold: Locator, list: Locator): Promise<void> {
  const summary = await fold.locator("summary").boundingBox();
  expect(summary?.height ?? 0, "the summary is a 44px target").toBeGreaterThanOrEqual(44);
  const rows = await list
    .locator("[data-rail-state]")
    .evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height));
  expect(Math.min(...rows), "every row is a 44px target").toBeGreaterThanOrEqual(44);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
    "nothing scrolls sideways",
  ).toBeLessThanOrEqual(0);
}

/**
 * The rail's column takes its own width, the main column takes the rest, and the step and the
 * header row are centred in it.
 */
async function expectLayout(page: Page, rail: "shown" | "hidden"): Promise<void> {
  const width = page.viewportSize()?.width ?? 0;
  const column = rail === "shown" ? Math.min(18 * 16, width * 0.32) : 4 * 16;
  await expect
    .poll(async () => {
      const [side, main, card, row] = await Promise.all([
        page.getByTestId("step-rail-column").boundingBox(),
        page.locator("#portal-main").boundingBox(),
        page.getByTestId("step-card").boundingBox(),
        page.locator("header > div").boundingBox(),
      ]);
      if (side === null || main === null || card === null || row === null) return "unmeasured";
      const centre = card.x + card.width / 2;
      return {
        column: Math.round(side.width),
        mainStart: Math.round(main.x),
        mainWidth: Math.round(main.width),
        cardInMain: Math.abs(main.x + main.width / 2 - centre) <= 1,
        rowOverCard: Math.abs(row.x + row.width / 2 - centre) <= 1,
      };
    })
    .toEqual({
      column: Math.round(column),
      mainStart: Math.round(column),
      mainWidth: Math.round(width - column),
      cardInMain: true,
      rowOverCard: true,
    });
}

function railPost(page: Page): Promise<unknown> {
  return page.waitForRequest(
    (request) =>
      request.method() === "POST" && new URL(request.url()).pathname === "/appearance/rail",
  );
}

test.describe("side rail collapse without scripting", () => {
  test.use({ javaScriptEnabled: false });

  test("posts the choice and comes back to the same step", async ({ page }) => {
    await page.setViewportSize(DESK);
    const { longRailSlug } = readFixtures();
    await page.goto(`/f/${longRailSlug}`);
    await page.getByRole("button", { name: "Start" }).click();
    await page.waitForURL(/\/s\/ses_/);
    // A cursor in the address, so coming back to the same page means the query came too.
    await page.goto(`${new URL(page.url()).pathname}?step=0`);
    const at = page.url();

    let posted = railPost(page);
    await page.getByRole("button", { name: "Hide steps" }).click();
    await posted;
    await expect(page).toHaveURL(at);
    await expect(page.locator("html")).toHaveAttribute("data-rail", "hidden");
    await expect(page.getByTestId("step-rail-list")).toBeHidden();
    await expect(page.getByTestId("rail-compact")).toContainText(`1/${String(LONG_STEPS)}`);

    posted = railPost(page);
    await page.getByRole("button", { name: "Show steps" }).click();
    await posted;
    await expect(page).toHaveURL(at);
    await expect(page.locator("html")).toHaveAttribute("data-rail", "shown");
    await expect(page.getByTestId("step-rail-list")).toBeVisible();
  });
});
