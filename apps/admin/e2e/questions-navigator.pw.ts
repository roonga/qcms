import type { Page } from "@playwright/test";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { workerAdmin } from "./support/flow.js";
import { waitForHydration } from "./support/hydration.js";
import { field, openPanel, setNumericConstraint, typeLabel } from "./support/questions.js";
import { t } from "../lib/i18n/index.js";
import { createQuestionRailFixture, type QuestionRailFixture } from "./support/question-rail.js";

const EMAIL = uniqueAdminEmail("qrail650");
const RUN = Date.now().toString(36);

const SIDEBAR = 1024;

const admin = workerAdmin(EMAIL);
let fixture: QuestionRailFixture = {
  questionId: "",
  draftVersion: 0,
  publishedVersion: 0,
  deprecatedVersion: 0,
};

function detailPath(query = ""): string {
  return `/questions/${fixture.questionId}${query}`;
}

async function boxes(page: Page): Promise<{
  readonly navWidth: number;
  readonly navRight: number;
  readonly navBottom: number;
  readonly editorLeft: number;
  readonly editorTop: number;
}> {
  return page.evaluate(() => {
    const nav = document.querySelector("aside.qcms-rail");
    const editor = document.querySelector("main#main-content");
    if (nav === null || editor === null) {
      throw new Error("the rail and the column beside it must both exist");
    }
    const navBox = nav.getBoundingClientRect();
    const editorBox = editor.getBoundingClientRect();
    return {
      navWidth: navBox.width,
      navRight: navBox.right,
      navBottom: navBox.bottom,
      editorLeft: editorBox.left,
      editorTop: editorBox.top,
    };
  });
}

test.beforeAll(async () => {
  await createTestAdmin(EMAIL);
});

// Every test reads the question, so one that runs first in its worker creates it.
async function ensureFixture(page: Page, extraMs = 300_000): Promise<void> {
  if (fixture.questionId !== "") return;
  test.info().setTimeout(test.info().timeout + extraMs);
  fixture = await createQuestionRailFixture(page, RUN);
}

test("1479 puts the question's rows in the 240px rail beside the editor at --bp-sidebar, and above it below", async ({
  page,
}) => {
  test.setTimeout(600_000);
  await admin.signIn(page);
  await ensureFixture(page, 0);

  await page.setViewportSize({ width: SIDEBAR, height: 900 });
  await page.goto(detailPath());
  await expect(
    page.locator("aside.qcms-rail").getByTestId("qcms-question-navigator"),
    "the rows are the rail's",
  ).toBeVisible();
  await expect(
    page.locator("main#main-content").getByTestId("qcms-question-navigator"),
    "and the content column holds no second navigator",
  ).toHaveCount(0);
  const at = await boxes(page);
  expect(at.navWidth, "the rail is its 240px track").toBe(240);
  expect(at.navRight, "beside the editor, not over it").toBeLessThanOrEqual(at.editorLeft);

  await page.setViewportSize({ width: SIDEBAR - 1, height: 900 });
  await page.goto(detailPath());
  const below = await boxes(page);
  expect(
    below.navBottom,
    "one pixel below the boundary it sits above the editor",
  ).toBeLessThanOrEqual(below.editorTop);
});

test("1479 draws one rail inside a question, with the version on the heading", async ({ page }) => {
  await admin.signIn(page);
  await ensureFixture(page);

  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(detailPath(`?v=${String(fixture.publishedVersion)}`));
    await expect(
      page.locator("details.qcms-rail__disclosure"),
      `one rail at ${String(width)}`,
    ).toHaveCount(1);
    const nav = page.locator("aside.qcms-rail").getByTestId("qcms-question-navigator");
    await expect(nav, `the rail holds the question's rows at ${String(width)}`).toHaveCount(1);
    if (width >= SIDEBAR) await expect(nav).toBeVisible();
    else await expect(nav, "shut inside the disclosure below the breakpoint").toBeHidden();
    await expect(page.getByRole("main").getByTestId("qcms-question-head-meta")).toContainText(
      `Version ${String(fixture.publishedVersion)}`,
    );
  }
});

test("650 marks the row the address selects, and the editor beside it shows that version", async ({
  page,
}) => {
  await admin.signIn(page);
  await ensureFixture(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(detailPath());

  // A version is a choice within the screen, not a screen: it is marked current, and the open panel is the page.
  const marked = page.locator('[data-nav-version][aria-current="true"]');
  await expect(marked, "exactly one version row is current").toHaveCount(1);
  await expect(marked).toHaveAttribute("data-nav-version", String(fixture.draftVersion));

  await page.locator(`[data-nav-version="${String(fixture.publishedVersion)}"]`).click();
  await page.waitForURL(new RegExp(`\\?v=${String(fixture.publishedVersion)}$`, "u"));
  await expect(
    page.locator('[data-nav-version][aria-current="true"]'),
    "the rail follows the address",
  ).toHaveAttribute("data-nav-version", String(fixture.publishedVersion));

  await expect(
    page.getByRole("main").getByTestId("qcms-question-head-meta"),
    "and so does the line beside the screen's heading",
  ).toContainText(`Version ${String(fixture.publishedVersion)}`);
});

test("650 spells out each version's status and digests the group above them", async ({ page }) => {
  await admin.signIn(page);
  await ensureFixture(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(detailPath());

  const nav = page.getByTestId("qcms-question-navigator");
  await expect(page.locator(".qcms-question-facts__digest")).toHaveText(
    `3 versions, v${String(fixture.publishedVersion)} published`,
  );
  const row = (version: number) => nav.locator(`[data-nav-version="${String(version)}"]`);
  await expect(row(fixture.draftVersion).locator(".qcms-tag")).toHaveAttribute(
    "data-status",
    "draft",
  );
  await expect(row(fixture.publishedVersion).locator(".qcms-tag")).toHaveAttribute(
    "data-status",
    "published",
  );
  await expect(row(fixture.deprecatedVersion).locator(".qcms-tag")).toHaveAttribute(
    "data-status",
    "deprecated",
  );
});

test("650 leaves the version list on this screen exactly once", async ({ page }) => {
  await admin.signIn(page);
  await ensureFixture(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(detailPath());

  await expect(
    page.getByTestId("qcms-question-navigator"),
    "one version navigation on the screen",
  ).toHaveCount(1);
  await expect(
    page.locator(`main#main-content a[href*="?v="]:not([data-nav-version])`),
    "and no second copy of its rows elsewhere in the content column",
  ).toHaveCount(0);
});

test("1479 keeps every lifecycle act out of the navigator", async ({ page }) => {
  await admin.signIn(page);
  await ensureFixture(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(detailPath());

  const nav = page.getByTestId("qcms-question-navigator");
  await expect(nav.locator(".qcms-navigator__actions")).toHaveCount(0);
  await expect(nav.getByRole("button")).toHaveCount(0);

  await page.goto(detailPath(`?v=${String(fixture.publishedVersion)}`));
  await expect(nav.getByRole("button")).toHaveCount(0);
});

test("1116 offers Publish and Deprecate from the screen's heading row, beside Save", async ({
  page,
}) => {
  await admin.signIn(page);
  await ensureFixture(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(detailPath());

  const head = page.locator(".qcms-question-head");
  await expect(
    head.getByRole("button", { name: `Publish version ${String(fixture.draftVersion)}` }),
  ).toBeVisible();
  await expect(head.getByRole("button", { name: "New version" })).toBeVisible();
  await expect(head.getByRole("button", { name: "Save draft" })).toBeVisible();

  await page.goto(detailPath(`?v=${String(fixture.publishedVersion)}`));
  await expect(
    head.getByRole("button", { name: `Retire version ${String(fixture.publishedVersion)}` }),
  ).toBeVisible();

  await expect(head.getByRole("button", { name: "Save draft" })).toHaveCount(0);
});

test("2026-09-27 lists the editor's panels as rail rows above the versions, and switches the column", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await admin.signIn(page);
  await ensureFixture(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(detailPath());

  const nav = page.getByTestId("qcms-question-navigator");

  await expect(nav.locator("[data-nav-panel]")).toHaveCount(3);
  await expect(nav.locator('[data-nav-group="panels"]'), "one group of panels").toHaveCount(1);
  await expect(
    nav.locator('[data-nav-group="versions"] [data-nav-group="panels"]'),
    "the panels are the question's rows, not a version's children",
  ).toHaveCount(0);
  await expect(nav.getByText(t("questions.rail.question"), { exact: true })).toBeVisible();
  await expect(nav.getByText(t("questions.detail.versions"), { exact: true })).toBeVisible();
  const order = await nav.evaluate((element) => {
    const panels = element.querySelector('[data-nav-group="panels"]');
    const versions = element.querySelector('[data-nav-group="versions"]');
    if (panels === null || versions === null) return 0;
    return panels.compareDocumentPosition(versions) & Node.DOCUMENT_POSITION_FOLLOWING;
  });
  expect(order, "the panels come before the versions").toBeGreaterThan(0);
  await expect(
    page.locator("main#main-content [data-nav-panel]"),
    "the content column repeats no panel row",
  ).toHaveCount(0);

  await expect(nav.locator('[data-nav-panel="content"]')).toBeVisible();
  await expect(nav.locator('[data-nav-panel="constraints"]')).toBeVisible();
  await expect(nav.locator('[data-nav-panel="preview"]')).toBeVisible();
  await expect(nav.locator('[data-nav-panel="options"]')).toHaveCount(0);
  await expect(nav.locator('[data-nav-panel="messages"]')).toHaveCount(0);
  await expect(nav.locator("[data-nav-panel]").last()).toHaveAttribute("data-nav-panel", "preview");

  await expect(nav.locator('[data-nav-panel="content"]')).toHaveAttribute("aria-current", "page");
  await expect(field(page, "Label")).toBeVisible();
  await expect(field(page, t("questions.constraint.minLength"))).toHaveCount(0);

  await openPanel(page, "constraints");
  await expect(field(page, t("questions.constraint.minLength"))).toBeVisible();
  await expect(field(page, "Label"), "one panel at a time").toHaveCount(0);
  await expect(nav.locator('[data-nav-panel="content"]')).not.toHaveAttribute(
    "aria-current",
    "page",
  );

  await expect(page).toHaveURL(/panel=constraints/u);
  await page.reload();
  await expect(field(page, t("questions.constraint.minLength"))).toBeVisible();

  await setNumericConstraint(page, t("questions.constraint.minLength"), "4");
  await expect(nav.locator('[data-nav-panel="messages"]')).toBeVisible();
  await expect(nav.locator('[data-nav-panel="constraints"]')).toContainText("min 4");
});

test("1479 switches a panel from the rail's disclosure above the editor at 390px", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await admin.signIn(page);
  await ensureFixture(page);

  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(detailPath());

  await openPanel(page, "constraints");
  await expect(field(page, t("questions.constraint.minLength"))).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 900 });
});

test("2026-09-27 states the question's details in the page body and no way back in the navigator", async ({
  page,
}) => {
  await admin.signIn(page);
  await ensureFixture(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(detailPath());

  const nav = page.getByTestId("qcms-question-navigator");
  const details = page.getByTestId("qcms-question-facts");
  await expect(details).toContainText(t("questions.detail.slug"));
  await expect(details).toContainText(`e2e-qrail-${RUN}`);
  await expect(details).toContainText("Created");

  await expect(details).toContainText(typeLabel("shortText"));
  await expect(page.getByRole("main")).not.toContainText("Type is locked to");

  await expect(page.getByRole("main")).not.toContainText(`${t("questions.detail.slug")}:`);

  await expect(
    nav.getByRole("link", { name: "All questions", exact: true }),
    "the breadcrumb is the way back, so the navigator carries no back row",
  ).toHaveCount(0);
  await expect(
    page.getByRole("main").getByRole("link", { name: "Questions", exact: true }),
  ).toHaveCount(0);
});

test("2026-09-28 keeps Save in the screen's heading row, in one place on every panel", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await admin.signIn(page);
  await ensureFixture(page);

  const panels = ["content", "constraints", "preview"] as const;
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    const boxes: Record<string, string> = {};
    for (const panel of panels) {
      await page.goto(detailPath(`?v=${String(fixture.draftVersion)}&panel=${panel}`));
      const save = page.getByRole("main").getByRole("button", { name: "Save draft" });
      await expect(save, `Save is on the ${panel} panel too`).toBeVisible();
      const box = await save.boundingBox();
      boxes[panel] = JSON.stringify(box);
    }
    expect(
      new Set(Object.values(boxes)).size,
      `Save must not move between panels at ${String(width)}: ${JSON.stringify(boxes)}`,
    ).toBe(1);

    const layout = await page.evaluate(() => {
      const button = [...document.querySelectorAll("main button")].find(
        (candidate) => candidate.textContent?.trim() === "Save draft",
      );
      return {
        position: button === undefined ? "" : getComputedStyle(button).position,
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(layout.position).toBe("static");
    expect(layout.overflowX, `nothing overflows at ${String(width)}`).toBeLessThanOrEqual(0);
  }

  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    const headingTop = async (version: number): Promise<number | undefined> => {
      await page.goto(detailPath(`?v=${String(version)}&panel=content`));
      const heading = page.getByRole("main").getByRole("heading", { level: 1 });
      await expect(heading).toBeVisible();
      return (await heading.boundingBox())?.y;
    };
    const draft = await headingTop(fixture.draftVersion);
    const frozen = await headingTop(fixture.publishedVersion);
    await expect(
      page.getByRole("main").getByRole("button", { name: "Save draft" }),
      "a frozen version has nothing to save, so it says nothing (contract 6)",
    ).toHaveCount(0);
    expect(frozen, `the heading must not move between versions at ${String(width)}`).toBe(draft);
  }

  await page.goto(detailPath(`?v=${String(fixture.draftVersion)}&panel=content`));

  const note = page.getByTestId("qcms-manual-save-note");
  await expect(note).toBeVisible();
  const order = await page.evaluate(() => {
    const noteElement = document.querySelector('[data-testid="qcms-manual-save-note"]');
    const button = [...document.querySelectorAll("main button")].find(
      (candidate) => candidate.textContent?.trim() === "Save draft",
    );
    if (noteElement === null || button === undefined) return 0;
    return noteElement.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING;
  });
  expect(order, "the save note reads before the button").toBeGreaterThan(0);

  await page.setViewportSize({ width: 1280, height: 900 });
});

test("2026-09-27 badges the panel a refused save names, and lands focus in it", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await admin.signIn(page);
  await ensureFixture(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(detailPath());

  await openPanel(page, "constraints");
  await setNumericConstraint(page, t("questions.constraint.minLength"), "10");
  await setNumericConstraint(page, t("questions.constraint.maxLength"), "5");
  await openPanel(page, "content");

  await page.getByRole("main").getByRole("button", { name: "Save draft" }).click();

  const nav = page.getByTestId("qcms-question-navigator");
  await expect(nav.locator('[data-nav-panel="constraints"] [data-issues]')).toHaveText("1 issue");
  await expect(
    nav.locator('[data-nav-panel="content"] [data-issues]'),
    "a panel with nothing refused carries no all-clear either",
  ).toHaveCount(0);

  await expect(field(page, t("questions.constraint.minLength"))).toBeFocused();
  await expect(field(page, t("questions.constraint.minLength"))).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page).toHaveURL(/panel=constraints/u);
});

test("2026-09-27 opens the same panels on a frozen version, read-only", async ({ page }) => {
  await admin.signIn(page);
  await ensureFixture(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(detailPath(`?v=${String(fixture.publishedVersion)}&panel=constraints`));

  await expect(
    page.getByTestId("qcms-question-navigator").locator('[data-nav-panel="constraints"]'),
  ).toHaveAttribute("aria-current", "page");
  await expect(field(page, t("questions.constraint.minLength"))).toBeDisabled();

  await expect(page.getByRole("main").getByRole("button", { name: "Save draft" })).toHaveCount(0);
  await expect(page.getByTestId("qcms-manual-save-note")).toHaveCount(0);
});

test("2026-09-27 makes the preview the last panel, showing what was last saved", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await admin.signIn(page);
  await ensureFixture(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(detailPath());

  await expect(page.locator(".qcms-preview")).toHaveCount(0);

  await openPanel(page, "preview");
  await expect(page.locator(".qcms-preview")).toBeVisible();

  await expect(page.getByTestId("qcms-preview-switcher")).toBeVisible();
  await expect(field(page, "Label")).toHaveCount(0);

  await expect(
    page.getByRole("main").getByRole("button", { name: "Save draft" }),
    "the preview panel is still a draft's screen, and a draft can be saved from it",
  ).toBeVisible();

  await expect(page.getByText(/latest changes here/u)).toHaveCount(0);
  await openPanel(page, "content");
  await field(page, "Label").fill("Edited but not saved");
  await openPanel(page, "preview");
  await expect(page.getByText(/latest changes here/u)).toBeVisible();

  await openPanel(page, "content");
  await expect(field(page, "Label")).toHaveValue("Edited but not saved");
});

test("1116 fills the open panel alone, so one row reads as selected", async ({ page }) => {
  test.setTimeout(300_000);
  await admin.signIn(page);
  await ensureFixture(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(detailPath());

  const nav = page.getByTestId("qcms-question-navigator");
  await expect(
    nav.locator('.qcms-navigator__link[aria-current="page"]'),
    "the open panel is the one row marked as the page",
  ).toHaveCount(1);
  const marked = nav.locator(".qcms-navigator__link[aria-current]");
  await expect(marked, "the open panel and the selected version").toHaveCount(2);

  const painted = await marked.evaluateAll((nodes: readonly Element[]) =>
    nodes.map((node) => {
      const style = getComputedStyle(node);
      return {
        item: node.getAttribute("data-nav-item") ?? "a row",
        weight: style.fontWeight,

        filled:
          style.backgroundColor !== "rgba(0, 0, 0, 0)" && style.backgroundColor !== "transparent",
        edge: style.borderInlineStartWidth,
      };
    }),
  );

  const filled = painted.filter((row) => row.filled);
  expect(filled, "exactly one row carries the full current mark").toHaveLength(1);
  expect(filled[0]?.item, "and it is the panel, which is what the column is showing").toMatch(
    /^panel:/u,
  );
  expect(filled[0]?.weight, "the selected row is at the title weight").toBe("600");
  expect(filled[0]?.edge, "and carries the 3px accent edge").toBe("3px");
  for (const version of painted.filter((row) => !row.filled)) {
    expect(version.item, "the other marked row is the selected version").toMatch(/^v\d+$/u);
    expect(version.weight, `${version.item} is at weight 600`).toBe("600");
    expect(version.edge, `${version.item} keeps the edge transparent`).toBe("3px");
  }
});

test("1116 opens a panel from the keyboard, which is what an anchor row owes", async ({ page }) => {
  test.setTimeout(300_000);
  await admin.signIn(page);
  await ensureFixture(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(detailPath());

  const nav = page.getByTestId("qcms-question-navigator");
  const constraints = nav.locator('[data-nav-panel="constraints"]');
  const content = nav.locator('[data-nav-panel="content"]');
  await waitForHydration(page);
  await expect(content).toHaveAttribute("aria-current", "page");

  await constraints.focus();
  await expect(constraints).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(constraints).toHaveAttribute("aria-current", "page");
  await expect(content).not.toHaveAttribute("aria-current", "page");
  await expect(field(page, t("questions.constraint.minLength"))).toBeVisible();
  await expect(field(page, "Label"), "one panel at a time").toHaveCount(0);
  // Native fragment navigation can focus the panel destination; keyboard switching must retain focus on the row.
  await expect(constraints).toBeFocused();

  await expect(page).toHaveURL(/#panel-constraints$/u);
  await expect(page).toHaveURL(/panel=constraints/u);
});

test("1117 leaves a modified click to the browser, so a panel row opens in a new tab", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await admin.signIn(page);
  await ensureFixture(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(detailPath());

  const nav = page.getByTestId("qcms-question-navigator");
  const constraints = nav.locator('[data-nav-panel="constraints"]');
  const content = nav.locator('[data-nav-panel="content"]');
  await waitForHydration(page);
  await expect(content).toHaveAttribute("aria-current", "page");

  const opened = page.context().waitForEvent("page");

  await constraints.click({ modifiers: ["ControlOrMeta"] });
  const tab = await opened;
  await tab.close();

  await expect(content, "the original tab keeps its panel").toHaveAttribute("aria-current", "page");
  await expect(constraints).not.toHaveAttribute("aria-current", "page");
  await expect(page).not.toHaveURL(/panel=constraints/u);
});

test("1479 badges the panel a refused save names, and states no total in the navigator", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await admin.signIn(page);
  await ensureFixture(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(detailPath());

  const nav = page.getByTestId("qcms-question-navigator");

  await waitForHydration(page);
  await expect(nav.locator("[data-issues]"), "no badge before a refusal").toHaveCount(0);

  await openPanel(page, "constraints");
  await setNumericConstraint(page, t("questions.constraint.minLength"), "3");
  await page.getByRole("main").getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("main").getByText("Draft saved.")).toBeVisible();
  await expect(nav.locator("[data-issues]"), "an accepted save leaves no badge behind").toHaveCount(
    0,
  );

  await setNumericConstraint(page, t("questions.constraint.maxLength"), "2");
  await page.getByRole("main").getByRole("button", { name: "Save draft" }).click();

  await expect(nav.locator('[data-nav-panel="constraints"] [data-issues]')).toHaveText("1 issue");

  await page.goto(detailPath());
  await waitForHydration(page);
  await expect(nav.locator("[data-issues]"), "and nothing here remembers it").toHaveCount(0);

  // Clear the saved bound: a retried test can run after this one and reads the draft unbounded.
  await openPanel(page, "constraints");
  await setNumericConstraint(page, t("questions.constraint.minLength"), "");
  await page.getByRole("main").getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("main").getByText("Draft saved.")).toBeVisible();
});
