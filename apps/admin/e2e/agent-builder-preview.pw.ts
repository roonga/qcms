import { createHash } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";

import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { deriveAppearance } from "@roonga/qcms-core";

import { openDbHandle } from "../../api/e2e/support/admin-accounts.js";
import { readFixtures } from "../../portal/e2e/support/fixtures.js";
import { HARNESS_BRAND_LOGO, HARNESS_BRAND_NAME } from "../../portal/e2e/support/harness-config.js";
import { ADMIN_BASE_URL } from "./support/harness-config.js";
import { expect, test } from "../../portal/e2e/support/gates.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { workerAdmin } from "./support/flow.js";
import { addStep, chooseFromMenu, createForm, pinQuestion, waitForSaved } from "./support/forms.js";
import { waitForHydration } from "./support/hydration.js";
import { confirmLifecycle, createDraft, draftLabel } from "./support/questions.js";

const EMAIL = uniqueAdminEmail("builder114");
const RUN = Date.now().toString(36);
let TEXT_SLUG = "";
let CHOICE_SLUG = "";
let TEXT_ID = "";
let CHOICE_ID = "";
const TEXT_LABEL = draftLabel("longText");
const CHOICE_LABEL = draftLabel("singleChoice");
let SHORT_SLUG = "";
let SHORT_ID = "";
let builds = 0;
const SHORT_LABEL = draftLabel("shortText");

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const APPEARANCE = {
  palettes: deriveAppearance({ primary: "#2a6f6a" }).palettes,
  logo: null,
  face: "merriweather",
  corners: "sharp",
  density: "spacious",
  textSize: 16,
  progress: "top-indicator",
  pageTint: false,
} as const;

const admin = workerAdmin(EMAIL);
let formId = "";

function surface(page: Page): Locator {
  return page.getByTestId("qcms-builder-device").getByTestId("qcms-preview-surface");
}

function token(target: Locator, name: string): Promise<string> {
  return target.evaluate(
    (element, property) => getComputedStyle(element).getPropertyValue(property).trim(),
    name,
  );
}

function layoutFact(page: Page): Promise<Record<string, unknown>> {
  return page
    .getByTestId("qcms-builder-preview-pane")
    .evaluate(
      (element) =>
        JSON.parse(element.getAttribute("data-qcms-layout-fact") ?? "{}") as Record<
          string,
          unknown
        >,
    );
}

async function setAppearance(appearance: object | null): Promise<void> {
  const handle = openDbHandle(readFixtures().databaseUrl);
  try {
    await handle.query(`update form_drafts set appearance = $1::jsonb where form_id = $2`, [
      appearance === null ? null : JSON.stringify(appearance),
      formId,
    ]);
  } finally {
    await handle.close();
  }
}

/* The authoring environment's own data plane, scoped to this form so a spec running beside this
   one cannot move the counts: a preview that stored anything would land here. */
async function respondentRows(): Promise<Record<string, number>> {
  const handle = openDbHandle(readFixtures().databaseUrl);
  try {
    const read = await handle.query<{
      readonly sessions: number;
      readonly answers: number;
      readonly submissions: number;
    }>(
      `select
         (select count(*)::int from data_test.sessions where form_id = $1) as sessions,
         (select count(*)::int from data_test.answers a
            join data_test.sessions s on s.session_id = a.session_id
           where s.form_id = $1) as answers,
         (select count(*)::int from data_test.submissions b
            join data_test.sessions s on s.session_id = b.session_id
           where s.form_id = $1) as submissions`,
      [formId],
    );
    const row = read.rows[0];
    return {
      sessions: Number(row?.sessions ?? -1),
      answers: Number(row?.answers ?? -1),
      submissions: Number(row?.submissions ?? -1),
    };
  } finally {
    await handle.close();
  }
}

async function buildDraft(page: Page): Promise<void> {
  // A retry can follow a test that already built this in its worker, so each build takes new names.
  builds += 1;
  const run = builds === 1 ? RUN : `${RUN}-${String(builds)}`;
  TEXT_SLUG = `e2e-preview-text-${run}`;
  CHOICE_SLUG = `e2e-preview-choice-${run}`;
  SHORT_SLUG = `e2e-preview-short-${run}`;
  TEXT_ID = `q_${TEXT_SLUG.replaceAll("-", "_")}`;
  CHOICE_ID = `q_${CHOICE_SLUG.replaceAll("-", "_")}`;
  SHORT_ID = `q_${SHORT_SLUG.replaceAll("-", "_")}`;
  await createDraft(page, TEXT_SLUG, "longText", { required: true });
  await confirmLifecycle(page, /^Publish version 1$/, "Publish");
  await createDraft(page, CHOICE_SLUG, "singleChoice");
  await confirmLifecycle(page, /^Publish version 1$/, "Publish");
  await createDraft(page, SHORT_SLUG, "shortText", { minLength: 5 });
  await confirmLifecycle(page, /^Publish version 1$/, "Publish");

  formId = await createForm(page, `e2e-preview-${run}`, "Builder preview intake");
  await addStep(page, "About you");
  await pinQuestion(page, TEXT_ID, 1);
  await pinQuestion(page, CHOICE_ID, 1);
  await addStep(page, "Your health");
  await pinQuestion(page, SHORT_ID, 1);
  await waitForSaved(page);
  await setAppearance(APPEARANCE);
}

async function ensureDraft(page: Page): Promise<void> {
  if (formId !== "") return;
  test.info().setTimeout(test.info().timeout + 300_000);
  await admin.signIn(page);
  await buildDraft(page);
  // Callers sign in again, which the sign-in screen only offers to a signed-out page.
  await page.context().clearCookies();
}

async function openBuilder(page: Page): Promise<void> {
  await ensureDraft(page);
  await admin.signIn(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/forms/${formId}/build`);
  await waitForHydration(page);
  await expect(surface(page).getByText(TEXT_LABEL)).toBeVisible({ timeout: 30_000 });
}

async function axeClean(page: Page, where: string): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const results = await new AxeBuilder({ page })
    .options({ runOnly: { type: "tag", values: TAGS } })
    .analyze();
  expect(results.violations, `axe violations on ${where}`).toEqual([]);
}

/**
 * Headless Chromium overlays its scrollbars, so a scroller that overflows keeps its client
 * box and the size loop this guards against cannot start. These rules give the stage the
 * space-taking scrollbars a desktop has.
 */
const CLASSIC_SCROLLBARS = `
.qcms-builder-preview__stage::-webkit-scrollbar { inline-size: 15px; block-size: 15px; }
.qcms-builder-preview__stage::-webkit-scrollbar-thumb { background: #808080; }
.qcms-builder-preview__stage::-webkit-scrollbar-track { background: #c0c0c0; }
`;

const STILL_FRAMES = 60;
const WATCH_FRAMES = 600;

/* An overflow puts a scrollbar there and the scrollbar shrinks the next measurement, so a stage in
   that loop never holds one size for long; a status line that comes or goes moves it once and
   stops. The watch therefore ends at the first STILL_FRAMES run of one size. */
async function stageFrames(page: Page): Promise<{
  readonly overflowing: string[];
  readonly sizes: string[];
  readonly still: boolean;
}> {
  return page.getByTestId("qcms-builder-preview-stage").evaluate(
    async (node, { still, watch }) => {
      const overflowing: string[] = [];
      const sizes: string[] = [];
      let run = 0;
      for (let frame = 0; frame < watch && run < still; frame += 1) {
        await new Promise((settle) => {
          requestAnimationFrame(() => {
            settle(undefined);
          });
        });
        const across = node.scrollWidth - node.clientWidth;
        const down = node.scrollHeight - node.clientHeight;
        const size = `${String(node.clientWidth)}x${String(node.clientHeight)}`;
        if (sizes.at(-1) === size) {
          run += 1;
        } else {
          sizes.push(size);
          run = 1;
        }
        if (across > 0 || down > 0) {
          overflowing.push(`${size} by ${String(across)}x${String(down)}`);
        }
      }
      return { overflowing, sizes, still: run >= still };
    },
    { still: STILL_FRAMES, watch: WATCH_FRAMES },
  );
}

async function expectStageStill(page: Page, where: string): Promise<void> {
  const watched = await stageFrames(page);
  expect(
    watched.overflowing,
    `the stage never overflows, so no scrollbar can take its size away, ${where}`,
  ).toEqual([]);
  expect(
    watched.still,
    `the stage holds one size for ${String(STILL_FRAMES)} frames, ${where}: ${watched.sizes.join(" -> ")}`,
  ).toBe(true);
  expect(
    watched.sizes.length,
    `a line that comes and goes moves the stage twice at most, never back and forth, ${where}: ${watched.sizes.join(" -> ")}`,
  ).toBeLessThanOrEqual(3);
}

/** The Theme column is the builder's left rail: it follows the sidebar toggle and a click on its strip brings it back. */
async function showTheme(page: Page): Promise<void> {
  const column = page.getByTestId("qcms-appearance-drawer");
  if (!(await column.isVisible())) await page.getByTestId("qcms-appearance-rail-expand").click();
  await expect(column).toBeVisible();
}

async function hideTheme(page: Page): Promise<void> {
  const column = page.getByTestId("qcms-appearance-drawer");
  if (await column.isVisible()) await page.getByTestId("qcms-rail-toggle").click();
  await expect(column).toHaveCount(0);
}

function controls(page: Page): Locator {
  return page.getByRole("group", { name: "Preview controls" });
}

test.beforeAll(async () => {
  await createTestAdmin(EMAIL);
});

test("builds a two-step draft with an appearance", async ({ page }) => {
  test.setTimeout(300_000);
  await admin.signIn(page);
  await buildDraft(page);
});

test("a draft with no steps asks for one rather than reporting an engine issue", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await ensureDraft(page);
  await admin.signIn(page);
  const emptyId = await createForm(page, `e2e-preview-empty-${RUN}`, "Builder preview empty");
  await page.goto(`/forms/${emptyId}/build`);
  await waitForHydration(page);

  await expect(page.getByTestId("qcms-builder-preview-no-steps")).toHaveText(
    "Add a step to preview this form.",
  );
  await expect(page.getByTestId("qcms-builder-preview-issues")).toHaveCount(0);
  await expect(page.getByText("INVALID_FORM_DEFINITION")).toHaveCount(0);

  await page.goto(`/forms/${formId}/build`);
  await waitForHydration(page);
  await expect(surface(page).getByText(TEXT_LABEL)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("qcms-builder-preview-no-steps")).toHaveCount(0);
});

test("device switch and rotate move the container across the portal's breakpoint", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await openBuilder(page);
  const size = page.getByTestId("qcms-builder-preview-size");
  const frame = page.getByTestId("qcms-builder-device");

  await chooseFromMenu(controls(page), "Device", "iPhone 16, 393 × 852");
  await expect(size).toHaveText("393 × 852");
  await expect(frame).toHaveAttribute("data-device", "phone");
  await expect.poll(() => token(surface(page), "--space-section-pad")).toBe("1.75rem");
  await expect.poll(async () => (await layoutFact(page))["orientation"]).toBe("portrait");

  await page.getByRole("button", { name: "Rotate device" }).click();
  await expect(size).toHaveText("852 × 393");
  await expect.poll(() => token(surface(page), "--space-section-pad")).toBe("3rem");
  const rotated = await layoutFact(page);
  expect(rotated).toMatchObject({
    fact: "layout-report",
    formId,
    device: "phone",
    viewport: { width: 852, height: 393 },
    orientation: "landscape",
  });

  await chooseFromMenu(controls(page), "Device", "Responsive");
  await expect(page.getByRole("button", { name: "Rotate device" })).toBeDisabled();
});

test("holds the stage still at the responsive frame's own scale, and still scrolls a scaled preset", async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  await openBuilder(page);
  await page.addStyleTag({ content: CLASSIC_SCROLLBARS });
  const stage = page.getByTestId("qcms-builder-preview-stage");
  const signedIn = await page.context().storageState();

  /* A display scale the stage's own box cannot land on whole pixels at: the client box then
     rounds away from the box it reports, which is where sizing the frame from it overflows. */
  for (const scaled of [
    { width: 1547, height: 1048, deviceScaleFactor: 1.25 },
    { width: 1280, height: 800, deviceScaleFactor: 1.5 },
    { width: 1024, height: 768, deviceScaleFactor: 1 },
  ]) {
    const at = `${String(scaled.width)}x${String(scaled.height)} at ${String(scaled.deviceScaleFactor)}x`;
    const context = await browser.newContext({
      baseURL: ADMIN_BASE_URL,
      storageState: signedIn,
      viewport: { width: scaled.width, height: scaled.height },
      deviceScaleFactor: scaled.deviceScaleFactor,
    });
    try {
      const scaledPage = await context.newPage();
      await scaledPage.goto(`/forms/${formId}/build`);
      await waitForHydration(scaledPage);
      await scaledPage.addStyleTag({ content: CLASSIC_SCROLLBARS });
      const scaledStage = scaledPage.getByTestId("qcms-builder-preview-stage");
      await expect(scaledStage).toBeVisible();
      await expect(scaledPage.getByTestId("qcms-builder-preview-step")).toBeVisible({
        timeout: 30_000,
      });
      await expectStageStill(scaledPage, at);
    } finally {
      await context.close();
    }
  }

  // The drawer takes part of the canvas, which is the other way the stage changes size.
  await showTheme(page);
  await expectStageStill(page, "beside the drawer");
  await hideTheme(page);
  await expectStageStill(page, "once the drawer closes");

  await chooseFromMenu(controls(page), "Device", "iPad Pro 13, 1032 × 1376");
  await chooseFromMenu(controls(page), "Zoom", "150%");
  await expect
    .poll(() =>
      stage.evaluate((node) => ({
        across: node.scrollWidth > node.clientWidth,
        down: node.scrollHeight > node.clientHeight,
      })),
    )
    .toEqual({ across: true, down: true });
  await chooseFromMenu(controls(page), "Device", "Responsive");
  await chooseFromMenu(controls(page), "Zoom", "Fit, 100%");

  // The tabbed layout gives the preview the whole pane, at a width no preset matches.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("tab", { name: "Preview" }).click();
  await expect(stage).toBeVisible();
  await expect(page.getByTestId("qcms-builder-preview-step")).toBeVisible({ timeout: 30_000 });
  // The tab's remount refetches the preview, and its loading line takes height from the stage while it runs.
  const refetching = page.getByText("Loading the preview…");
  await refetching.waitFor({ state: "visible", timeout: 3000 }).catch(() => undefined);
  await expect(refetching).toHaveCount(0);
  await expectStageStill(page, "on the preview tab");
});

test("the draft's appearance applies, and polarity and high contrast switch its palette", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await openBuilder(page);
  const carrier = surface(page);
  const light = page.getByRole("button", { name: "Light", exact: true });
  const dark = page.getByRole("button", { name: "Dark", exact: true });
  const contrast = page.getByRole("button", { name: "High contrast", exact: true });

  await expect(light).toHaveAttribute("aria-pressed", "true");
  await expect(carrier).toHaveClass(/\bradius-sharp\b/u);
  await expect(carrier).toHaveClass(/\bfont-merriweather\b/u);
  expect(await token(carrier, "--color-primary")).toBe(APPEARANCE.palettes.light.primary);
  await axeClean(page, "the builder preview, light");

  await dark.click();
  await expect(dark).toHaveAttribute("aria-pressed", "true");
  await expect(carrier).toHaveClass(/\bdark\b/u);
  expect(await token(carrier, "--color-primary")).toBe(APPEARANCE.palettes.dark.primary);
  await expect.poll(async () => (await layoutFact(page))["colorScheme"]).toBe("dark");
  await axeClean(page, "the builder preview, dark");

  await contrast.click();
  await expect(contrast).toHaveAttribute("aria-pressed", "true");
  await expect(carrier).toHaveClass(/\bhc\b/u);
  expect(await token(carrier, "--color-primary")).toBe(
    APPEARANCE.palettes.darkHighContrast.primary,
  );
  await expect.poll(async () => (await layoutFact(page))["highContrast"]).toBe(true);
  await axeClean(page, "the builder preview, dark high contrast");

  await light.click();
  expect(await token(carrier, "--color-primary")).toBe(
    APPEARANCE.palettes.lightHighContrast.primary,
  );
  await axeClean(page, "the builder preview, light high contrast");

  expect(await token(page.locator("html"), "--color-primary")).not.toBe(
    APPEARANCE.palettes.light.primary,
  );
});

async function openEditDialog(page: Page): Promise<Locator> {
  const column = page.getByTestId("qcms-appearance-drawer");
  if (!(await column.isVisible())) {
    const strip = page.getByTestId("qcms-appearance-rail-expand");
    if (await strip.isVisible()) await strip.click();
    else await page.getByTestId("qcms-appearance-rail").locator("summary").click();
  }
  await page.getByTestId("qcms-appearance-edit-open").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

test("the Edit theme dialog is centred below the two-pane breakpoint and docked to the right at and above it", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await openBuilder(page);
  const gaps: Record<number, { left: number; right: number }> = {};
  for (const width of [375, 639, 1023, 1025]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/forms/${formId}/preview`);
    await waitForHydration(page);
    const dialog = await openEditDialog(page);
    await expect(dialog.getByTestId("qcms-appearance-import")).toHaveAttribute(
      "data-step",
      "review",
    );
    const box = await dialog.boundingBox();
    if (box === null) throw new Error("the dialog has no box");
    gaps[width] = {
      left: Math.round(box.x),
      right: Math.round(width - box.x - box.width),
    };
    await dialog.getByTestId("qcms-appearance-derive-cancel").click();
  }
  for (const width of [375, 639, 1023]) {
    const gap = gaps[width];
    expect(
      Math.abs((gap?.left ?? 0) - (gap?.right ?? 99)),
      `side margins at ${String(width)}`,
    ).toBeLessThanOrEqual(1);
    expect(gap?.left ?? 0, `a margin at ${String(width)}`).toBeGreaterThan(0);
  }
  const docked = gaps[1025];
  expect(docked?.right ?? 0, "docked, the right gap is the small one at 1025").toBeLessThan(
    docked?.left ?? 0,
  );
});

test("the editor's Preview tab stacks the Theme column when its box is narrow, and the Assistant page keeps its rail", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await openBuilder(page);
  const rail = page.getByTestId("qcms-appearance-rail");
  const tag = (): Promise<string> => rail.evaluate((node) => node.tagName);
  const widths = async (): Promise<Record<string, number>> =>
    page.evaluate(() => {
      const width = (selector: string): number =>
        Math.round(document.querySelector(selector)?.getBoundingClientRect().width ?? 0);
      return {
        box: width(".qcms-editor-preview"),
        column: width(".qcms-arail"),
        frame: width('[data-testid="qcms-builder-device"]'),
      };
    });

  for (const width of [1025, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/forms/${formId}/build`);
    await waitForHydration(page);
    await expect(rail).toBeVisible();
    expect(await tag(), `the Assistant page keeps its rail at ${String(width)}`).toBe("DIV");
  }

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/forms/${formId}/preview`);
  await waitForHydration(page);
  await expect(page.getByTestId("qcms-builder-preview-step")).toBeVisible({ timeout: 30_000 });
  expect(await tag(), "the Preview tab has its column in a roomy box").toBe("DIV");
  const roomy = await widths();

  await page.addStyleTag({ content: ".qcms-editor-preview { max-inline-size: 600px; }" });
  await expect.poll(tag, "a 600px box stacks the column above the preview").toBe("DETAILS");
  const narrow = await widths();
  expect(narrow.frame, "the frame gets the box's width, not a sliver").toBeGreaterThan(400);
  test.info().annotations.push({
    type: "widths",
    description: `roomy ${JSON.stringify(roomy)} narrow ${JSON.stringify(narrow)}`,
  });

  const summary = rail.locator("summary");
  await expect(summary).toHaveAttribute("aria-expanded", "false");
  const chevron = rail.locator(".qcms-rail__chevron");
  await expect(chevron).toBeVisible();
  const closed = await chevron.evaluate((node) => getComputedStyle(node).transform);
  await summary.click();
  await expect(summary).toHaveAttribute("aria-expanded", "true");
  await expect
    .poll(() => chevron.evaluate((node) => getComputedStyle(node).transform))
    .not.toBe(closed);
});

test("the device menu lists desktop presets, and one sizes the frame", async ({ page }) => {
  test.setTimeout(300_000);
  await openBuilder(page);
  const size = page.getByTestId("qcms-builder-preview-size");
  await chooseFromMenu(controls(page), "Device", "Laptop, 1366 × 768");
  await expect(size).toHaveText("1366 × 768");
  await expect(page.getByTestId("qcms-builder-device")).toHaveAttribute("data-device", "desktop");
  await chooseFromMenu(controls(page), "Device", "Narrow window, 640 × 900");
  await expect(size).toHaveText("640 × 900");
  await chooseFromMenu(controls(page), "Device", "Responsive");
});

test("the toolbar is one row of named controls standing on one baseline", async ({ page }) => {
  test.setTimeout(300_000);
  await openBuilder(page);
  const bar = controls(page);

  for (const name of [
    "Rotate device",
    "Light",
    "Dark",
    "High contrast",
    "Inspect: select a question in the preview",
    "Reset answers",
  ]) {
    await expect(bar.getByRole("button", { name, exact: true }), name).toHaveCount(1);
  }
  await expect(bar.getByRole("button", { name: /^Device: /u })).toHaveCount(1);
  await expect(bar.getByRole("button", { name: /^Zoom: /u })).toHaveCount(1);
  await expect(page.getByTestId("qcms-builder-preview-step")).toHaveText("Step 1 of 2");

  await expect(bar.getByRole("button", { name: "Previous step" })).toBeDisabled();
  await expect(bar.getByRole("button", { name: "Next step" })).toBeEnabled();
  await expect(bar.getByRole("button", { name: /new tab/u })).toHaveCount(0);

  const rowsAt = async (width: number): Promise<number> => {
    await page.setViewportSize({ width, height: 900 });
    await expect(bar).toBeVisible();
    return bar.evaluate((node) => {
      const tops = Array.from(node.querySelectorAll(".qcms-builder-preview__control")).map(
        (control) => Math.round(control.getBoundingClientRect().bottom / 12),
      );
      return new Set(tops).size;
    });
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  const editor = page.getByTestId("qcms-appearance-drawer");
  await hideTheme(page);
  await expect(editor).toHaveCount(0);
  await expect.poll(() => rowsAt(1440), "one row at 1440px beside a closed editor").toBe(1);
  const zoomLabel = bar
    .getByRole("button", { name: /^Zoom: /u })
    .locator(".qcms-builder-preview__control-label");
  expect(
    await zoomLabel.evaluate((node) => node.scrollWidth <= node.clientWidth),
    "the zoom label shows in full",
  ).toBe(true);
  const boxes = await bar
    .locator(".qcms-builder-preview__control, .qcms-builder-preview__segments")
    .evaluateAll((nodes) =>
      nodes.map((node) => {
        const box = node.getBoundingClientRect();
        return { bottom: box.bottom, height: box.height };
      }),
    );
  expect(boxes.length, "every toolbar control is measured").toBeGreaterThanOrEqual(7);
  const first = boxes[0] ?? { bottom: 0, height: 0 };
  for (const box of boxes) {
    expect(Math.abs(box.height - first.height), "one height").toBeLessThanOrEqual(1);
    expect(
      Math.abs(box.bottom - first.bottom),
      "one row, one bottom edge at 1440px",
    ).toBeLessThanOrEqual(1);
  }

  // A divider belongs to the group after it and sits left of it: it shows between two groups on a row
  // and is clipped away where its group starts a row, so none is ever first or last on a line.
  for (const width of [375, 639, 1025, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const previewTab = page.getByRole("tab", { name: "Preview" });
    if (width < 1024 && (await previewTab.getAttribute("aria-selected")) !== "true") {
      await previewTab.click();
    }
    await expect(bar, `the toolbar at ${width}px`).toBeVisible();
    await expect
      .poll(
        () =>
          bar.locator(".qcms-builder-preview__group").evaluateAll((nodes) => {
            const clip = nodes[0]?.parentElement?.getBoundingClientRect().left ?? 0;
            const rows = nodes.map((node) => {
              const box = node.getBoundingClientRect();
              const offset = parseFloat(getComputedStyle(node, "::before").insetInlineStart);
              return {
                divided: node.classList.contains("qcms-builder-preview__group--divided"),
                top: box.top,
                shown: box.left + offset >= clip,
              };
            });
            return rows.flatMap((group, index) => {
              if (!group.divided) return [];
              const startsRow = !rows
                .slice(0, index)
                .some((other) => Math.abs(other.top - group.top) < 12);
              return group.shown === !startsRow ? [] : [index];
            });
          }),
        { message: `a divider shows only between two groups on a row at ${String(width)}px` },
      )
      .toEqual([]);
  }
});

test("no toolbar interaction moves a control or the stage", async ({ page }) => {
  test.setTimeout(300_000);
  await openBuilder(page);
  const bar = controls(page);
  const stage = page.getByTestId("qcms-builder-preview-stage");

  const layout = async (): Promise<string> =>
    bar.evaluate((node, stageTop) => {
      const boxes = Array.from(
        node.querySelectorAll(
          ".qcms-builder-preview__control, .qcms-builder-preview__segment, .qcms-builder-preview__size, .qcms-builder-preview__steps",
        ),
      ).map((control) => {
        const box = control.getBoundingClientRect();
        return `${String(Math.round(box.left))}+${String(Math.round(box.width))}@${String(Math.round(box.top))}`;
      });
      return `${boxes.join(" ")} stage@${String(Math.round(document.querySelector(stageTop)?.getBoundingClientRect().top ?? 0))}`;
    }, '[data-testid="qcms-builder-preview-stage"]');

  for (const viewport of [
    { width: 1547, height: 1048 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(stage).toBeVisible();
    await expect(page.getByTestId("qcms-builder-preview-step")).toBeVisible({ timeout: 30_000 });
    const at = `${String(viewport.width)}x${String(viewport.height)}`;
    await hideTheme(page);
    const moved: string[] = [];
    let baseline = "";
    await expect
      .poll(async () => {
        const first = await layout();
        await page.waitForTimeout(150);
        const second = await layout();
        baseline = second;
        return first === second;
      })
      .toBe(true);
    const withoutStage = (laid: string): string => laid.split(" stage@")[0] ?? laid;
    const check = async (what: string, stageMayMove = false): Promise<void> => {
      await page.waitForTimeout(150);
      const now = await layout();
      const same = stageMayMove ? withoutStage(now) === withoutStage(baseline) : now === baseline;
      if (!same) moved.push(what);
    };

    await bar.getByRole("button", { name: /^Device: / }).click();
    const devices = await page.getByRole("menuitemradio").allTextContents();
    await page.keyboard.press("Escape");
    for (const device of devices) {
      await chooseFromMenu(bar, "Device", device);
      await check(`device ${device}`);
      if (await page.getByRole("button", { name: "Rotate device" }).isEnabled()) {
        await page.getByRole("button", { name: "Rotate device" }).click();
        await check(`rotated ${device}`);
        await page.getByRole("button", { name: "Rotate device" }).click();
      }
    }
    await chooseFromMenu(bar, "Device", devices[0] ?? "Responsive");
    await check("device back to the first option");

    await bar.getByRole("button", { name: /^Zoom: / }).click();
    const zooms = await page.getByRole("menuitemradio").allTextContents();
    await page.keyboard.press("Escape");
    for (const zoom of zooms) {
      await chooseFromMenu(bar, "Zoom", zoom);
      await check(`zoom ${zoom}`);
    }
    await chooseFromMenu(bar, "Zoom", zooms[0] ?? "Fit");

    for (const name of ["Dark", "High contrast", "Light"]) {
      await bar.getByRole("button", { name, exact: true }).click();
      await check(`polarity ${name}`);
    }
    await bar.getByRole("button", { name: "High contrast", exact: true }).click();
    await bar.getByRole("button", { name: "High contrast", exact: true }).click();

    const inspect = bar.getByRole("button", { name: /^Inspect/ });
    await inspect.click();
    // The hint line above the stage is the one thing that may push it down.
    await check("inspect on", true);
    await inspect.click();
    await check("inspect off");

    await showTheme(page);
    await hideTheme(page);
    await page.waitForTimeout(300);
    await check("appearance drawer closed");

    await bar.getByRole("button", { name: "Reset answers", exact: true }).click();
    await check("reset answers");

    expect(moved, `nothing in the toolbar or the stage moves at ${at}`).toEqual([]);
  }

  const submit = surface(page).getByTestId("qcms-preview-primary");
  await surface(page).getByRole("textbox", { name: TEXT_LABEL }).fill("An answer");
  await submit.click();
  await surface(page).getByRole("textbox", { name: SHORT_LABEL }).fill("Fitting");
  const before = await layout();
  await submit.click();
  await expect(page.getByTestId("qcms-builder-preview-submitted")).toBeVisible();
  const toolbarOnly = (laid: string): string => laid.split(" stage@")[0] ?? laid;
  expect(toolbarOnly(await layout()), "Submit's notice moves no control").toBe(toolbarOnly(before));
});

test("Submit holds the whole form to account, listing what is missing on any step", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await openBuilder(page);
  const toolbar = controls(page);
  const readout = page.getByTestId("qcms-builder-preview-step");
  const primary = surface(page).getByTestId("qcms-preview-primary");
  const summary = surface(page).getByTestId("qcms-preview-error-summary");

  await toolbar.getByRole("button", { name: "Next step" }).click();
  await expect(readout).toHaveText("Step 2 of 2");
  await surface(page).getByRole("textbox", { name: SHORT_LABEL }).fill("Fitting");
  await primary.click();
  await expect(summary).toBeFocused();
  await expect(summary).toContainText(`${TEXT_LABEL} needs an answer.`);
  await expect(
    page.getByTestId("qcms-builder-preview-submitted"),
    "no notice that nothing was submitted while the form is incomplete",
  ).toHaveCount(0);

  await summary.getByRole("link", { name: new RegExp(TEXT_LABEL, "u") }).click();
  await expect(readout, "the summary link steps to the question").toHaveText("Step 1 of 2");
  await expect(surface(page).getByRole("textbox", { name: TEXT_LABEL })).toBeFocused();

  await surface(page).getByRole("textbox", { name: TEXT_LABEL }).fill("An answer");
  await primary.click();
  await expect(readout).toHaveText("Step 2 of 2");
  await primary.click();
  await expect(page.getByTestId("qcms-builder-preview-submitted")).toBeVisible();
});

test("the form's text size reaches the preview", async ({ page }) => {
  test.setTimeout(300_000);
  await openBuilder(page);
  const label = surface(page).getByText(TEXT_LABEL).first();
  const fontSize = async (): Promise<number> =>
    label.evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
  const before = await fontSize();

  await showTheme(page);
  await page
    .getByRole("group", { name: "Text size preset" })
    .getByRole("button", { name: "Large", exact: true })
    .click();
  await expect.poll(fontSize, "Large grows the preview's text").toBeGreaterThan(before);
});

test("the form's own navigation holds back like the portal, steps the preview, and Submit stores nothing", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await openBuilder(page);
  const readout = page.getByTestId("qcms-builder-preview-step");
  const primary = surface(page).getByTestId("qcms-preview-primary");
  const back = surface(page).getByTestId("qcms-preview-back");
  const summary = surface(page).getByTestId("qcms-preview-error-summary");

  await expect(readout).toHaveText("Step 1 of 2");
  await expect(primary).toHaveText("Continue");
  await expect(back, "no Back on the first step, as the portal has none").toHaveCount(0);
  await axeClean(page, "the builder preview with the form's own actions");

  const toolbar = controls(page);
  await toolbar.getByRole("button", { name: "Next step" }).click();
  await expect(readout, "the toolbar's Next moves past an empty required question").toHaveText(
    "Step 2 of 2",
  );
  await expect(summary, "and shows no error").toHaveCount(0);
  await expect(toolbar.getByRole("button", { name: "Next step" })).toBeDisabled();
  await toolbar.getByRole("button", { name: "Previous step" }).click();
  await expect(readout).toHaveText("Step 1 of 2");
  await expect(summary).toHaveCount(0);

  await primary.click();
  await expect(summary).toBeFocused();
  await expect(summary).toContainText(`${TEXT_LABEL} needs an answer.`);
  await expect(surface(page).getByText("This question needs an answer.")).toBeVisible();
  await expect(readout, "Continue holds back on an empty required question").toHaveText(
    "Step 1 of 2",
  );
  await axeClean(page, "the builder preview with its error summary");

  await surface(page).getByRole("textbox", { name: TEXT_LABEL }).fill("An answer");
  await expect(summary, "the summary follows the answers").toHaveCount(0);
  await primary.click();
  await expect(readout).toHaveText("Step 2 of 2");
  await expect(surface(page).getByText(SHORT_LABEL)).toBeVisible();
  await expect(primary).toHaveText("Submit");
  await expect(back).toBeVisible();

  const short = surface(page).getByRole("textbox", { name: SHORT_LABEL });
  await short.fill("Far");
  await primary.click();
  await expect(summary).toBeFocused();
  await expect(summary).toContainText(SHORT_LABEL);
  await expect(page.getByTestId("qcms-builder-preview-submitted")).toHaveCount(0);

  await short.fill("Fitting");
  await expect(summary).toHaveCount(0);
  await primary.click();
  await expect(page.getByTestId("qcms-builder-preview-submitted")).toBeVisible();
  await expect(readout, "Submit does not leave the step").toHaveText("Step 2 of 2");
  expect(await respondentRows(), "the preview wrote no session, answer or submission").toEqual({
    sessions: 0,
    answers: 0,
    submissions: 0,
  });

  await back.click();
  await expect(readout).toHaveText("Step 1 of 2");
  await expect(page.getByTestId("qcms-builder-preview-submitted")).toHaveCount(0);

  await page.getByRole("button", { name: "Reset answers", exact: true }).click();
  await primary.click();
  await expect(summary).toBeVisible();
  await page.getByRole("button", { name: "Reset answers", exact: true }).click();
  await expect(summary, "Reset answers clears the errors").toHaveCount(0);
});

test("Reset answers clears the preview", async ({ page }) => {
  test.setTimeout(300_000);
  await openBuilder(page);
  const answer = surface(page).getByRole("textbox", { name: TEXT_LABEL });
  await answer.fill("Something to forget");
  await expect(answer).toHaveValue("Something to forget");
  await page.getByRole("button", { name: "Reset answers" }).click();
  await expect(answer).toHaveValue("");
});

test("inspect selects a question, and the fact carries only its id", async ({ page }) => {
  test.setTimeout(300_000);
  await openBuilder(page);
  const inspect = page.getByRole("button", {
    name: "Inspect: select a question in the preview",
    exact: true,
  });
  await inspect.click();
  await expect(inspect).toHaveAttribute("aria-pressed", "true");

  const radio = surface(page).getByRole("radio").first();
  await surface(page)
    .locator(`[data-qcms-question-id="${CHOICE_ID}"]`)
    .getByRole("radio")
    .first()
    .click({ force: true });
  await expect(radio).not.toBeChecked();

  const selection = page.getByTestId("qcms-builder-selection");
  await expect(selection).toBeVisible();
  await expect(selection, "the chip names the question").toContainText(CHOICE_LABEL);
  await expect(selection, "and shows neither its id nor the option clicked").not.toContainText(
    CHOICE_ID,
  );
  await expect(selection).not.toContainText("Yes, always");
  await expect(page.getByTestId("qcms-builder-selected-outline")).toBeVisible();
  const fact = JSON.parse((await selection.getAttribute("data-qcms-fact")) ?? "{}") as Record<
    string,
    unknown
  >;
  expect(Object.keys(fact).sort()).toEqual([
    "device",
    "fact",
    "formId",
    "questionId",
    "stepId",
    "viewport",
  ]);
  expect(fact).toMatchObject({ fact: "preview-selection", formId, questionId: CHOICE_ID });
  expect(JSON.stringify(fact)).not.toContain("E2E");
  await axeClean(page, "the builder preview, inspecting with a selection");

  await surface(page).getByRole("textbox", { name: TEXT_LABEL }).focus();
  await page.keyboard.press("Enter");
  await expect(selection).toContainText(TEXT_LABEL);
  await expect(selection).not.toContainText(TEXT_ID);

  await page.getByRole("button", { name: "Clear the selection" }).focus();
  await page.keyboard.press("Enter");
  await expect(selection).toHaveCount(0);
  await expect(page.getByTestId("qcms-builder-assistant-subject")).toBeFocused();

  const outline = page.getByTestId("qcms-builder-selected-outline");
  const textbox = surface(page).getByRole("textbox", { name: TEXT_LABEL });
  await expect(inspect).toHaveAttribute("aria-pressed", "true");
  await textbox.click({ force: true });
  await expect(selection).toBeVisible();
  await expect(outline).toBeVisible();
  await inspect.click();
  await expect(inspect, "Inspect is a toggle").toHaveAttribute("aria-pressed", "false");
  await expect(selection, "turning Inspect off clears the selection").toHaveCount(0);
  await expect(outline, "and its highlight").toHaveCount(0);

  await inspect.click();
  await textbox.click({ force: true });
  await expect(selection).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(inspect, "Escape turns Inspect off").toHaveAttribute("aria-pressed", "false");
  await expect(selection).toHaveCount(0);
  await expect(outline).toHaveCount(0);
});

test("the portal header and step rail frame the step, as the portal shows them", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await ensureDraft(page);
  try {
    await setAppearance(null);
    await openBuilder(page);
    const brand = surface(page).getByTestId("qcms-preview-brand");
    await expect(brand).toHaveText(new RegExp(`^${HARNESS_BRAND_NAME}`, "u"));
    await expect(brand.locator("img")).toHaveAttribute("src", HARNESS_BRAND_LOGO);
    // A form with no progress mode of its own shows the side rail (ADR-28).
    await expect(surface(page).getByTestId("qcms-preview-progress")).toHaveCount(0);
    await expect(surface(page).getByTestId("qcms-preview-step-rail-fold")).toContainText(
      "Step 1 of 2",
    );

    await setAppearance(APPEARANCE);
    await page.reload();
    await waitForHydration(page);
    await expect(surface(page).getByTestId("qcms-preview-progress")).toHaveText("Step 1 of 2", {
      timeout: 30_000,
    });
    await expect(surface(page).getByTestId("qcms-preview-step-rail-fold")).toHaveCount(0);

    await setAppearance({ ...APPEARANCE, brandName: HARNESS_BRAND_NAME, progress: "side-rail" });
    await page.reload();
    await waitForHydration(page);
    await expect(surface(page).getByRole("textbox", { name: TEXT_LABEL })).toBeVisible({
      timeout: 30_000,
    });
    await expect(brand).toHaveText(new RegExp(`^${HARNESS_BRAND_NAME}`, "u"));
    await expect(brand.locator("img")).toHaveCount(0);
    await expect(surface(page).getByTestId("qcms-preview-progress")).toHaveCount(0);

    const rail = surface(page).getByTestId("qcms-preview-step-rail");
    const fold = surface(page).getByTestId("qcms-preview-step-rail-fold");
    await chooseFromMenu(controls(page), "Device", "Small window, 1024 × 768");
    await expect(rail).toBeVisible();
    await expect(fold).toBeHidden();
    await expect(rail.locator('[aria-current="step"]')).toContainText("About you");
    await expect(
      rail.getByRole("button", { name: TEXT_LABEL }),
      "the preview rail lists steps, with no question entries under the current one",
    ).toHaveCount(0);
    await axeClean(page, "the builder preview with the side rail");

    await chooseFromMenu(controls(page), "Device", "iPhone 16, 393 × 852");
    await expect(rail).toBeHidden();
    await expect(fold).toBeVisible();
    await expect(fold).toContainText("Step 1 of 2");
    await axeClean(page, "the builder preview with the folded rail");
  } finally {
    await setAppearance(APPEARANCE);
  }
});

/** A solid 24 by 24 RGB PNG, so each colour is its own stored logo. */
function solidPng(rgb: readonly [number, number, number]): Buffer {
  const side = 24;
  const chunk = (type: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(side, 0);
  header.writeUInt32BE(side, 4);
  header[8] = 8;
  header[9] = 2;
  const row = Buffer.concat([
    Buffer.from([0]),
    Buffer.from(Array.from({ length: side }, () => rgb).flat()),
  ]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(Array.from({ length: side }, () => row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function storeLogo(bytes: Buffer): Promise<string> {
  const key = createHash("sha256").update(bytes).digest("hex");
  const handle = openDbHandle(readFixtures().databaseUrl);
  try {
    await handle.query(
      `insert into appearance_logos (key, content_type, bytes) values ($1, 'image/png', $2)
       on conflict (key) do nothing`,
      [key, bytes],
    );
  } finally {
    await handle.close();
  }
  return key;
}

test("the draft's own logo heads the preview, and one it cannot read leaves nothing", async ({
  page,
  request,
  browserGuard,
}) => {
  test.setTimeout(300_000);
  const drafted = await storeLogo(solidPng([0x2a, 0x6f, 0x6a]));
  const unbound = await storeLogo(solidPng([0x6a, 0x2a, 0x6f]));
  const neverStored = createHash("sha256")
    .update(solidPng([0x6f, 0x6a, 0x2a]))
    .digest("hex");
  await ensureDraft(page);
  try {
    await setAppearance({ ...APPEARANCE, logo: drafted });
    const served = page.waitForResponse((response) => response.url().includes(`/logos/${drafted}`));
    await openBuilder(page);
    const brand = surface(page).getByTestId("qcms-preview-brand");
    const logo = brand.locator("img");
    await expect(logo).toHaveAttribute("src", `/forms/${formId}/logos/${drafted}`);
    await expect(logo).toBeVisible();
    await expect(logo).toHaveAttribute("alt", "");
    expect(await logo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(24);
    const response = await served;
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toBe("image/png");
    expect(response.headers()["cache-control"]).toBe("private, no-store");
    expect(response.headers()["x-content-type-options"]).toBe("nosniff");
    await axeClean(page, "the builder preview with the draft's logo");

    let refetched = 0;
    page.on("request", (sent) => {
      if (sent.url().includes("/logos/")) refetched += 1;
    });
    await surface(page).getByRole("textbox", { name: TEXT_LABEL }).fill("Typing in the preview");
    await expect(logo).toBeVisible();
    expect(refetched, "answering a question asks for the logo again").toBe(0);

    const unread = await page.request.get(`/forms/${formId}/logos/${unbound}`);
    const signedOut = await request.get(`${ADMIN_BASE_URL}/forms/${formId}/logos/${drafted}`, {
      maxRedirects: 0,
    });
    for (const refused of [unread, signedOut]) {
      expect(refused.status()).toBe(404);
      expect(refused.headers()["cache-control"]).toBe("no-store");
    }

    const nameAt = async (appearance: object): Promise<number | undefined> => {
      await setAppearance({ ...appearance, brandName: HARNESS_BRAND_NAME });
      await page.reload();
      await waitForHydration(page);
      await expect(surface(page).getByRole("textbox", { name: TEXT_LABEL })).toBeVisible({
        timeout: 30_000,
      });
      await expect(brand).toHaveText(new RegExp(`^${HARNESS_BRAND_NAME}`, "u"));
      await expect(brand.locator("img:visible")).toHaveCount(0);
      return (await brand.locator(".qcms-brand__name").boundingBox())?.x;
    };
    browserGuard.expectRequestFailure({ status: 404, url: new RegExp(`/logos/${neverStored}$`) });
    let unreadRequests = 0;
    page.on("request", (sent) => {
      if (sent.url().endsWith(`/logos/${neverStored}`)) unreadRequests += 1;
    });
    const unreadAt = await nameAt({ ...APPEARANCE, logo: neverStored });
    expect(unreadRequests, "an unreadable logo is asked for once").toBe(1);
    expect(unreadAt, "an unreadable logo leaves no gap before the name").toBe(
      await nameAt(APPEARANCE),
    );
  } finally {
    await setAppearance(APPEARANCE);
  }
});
