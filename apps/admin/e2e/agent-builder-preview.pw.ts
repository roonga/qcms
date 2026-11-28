import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { deriveAppearance } from "@roonga/qcms-core";

import { openDbHandle } from "../../api/e2e/support/admin-accounts.js";
import { readFixtures } from "../../portal/e2e/support/fixtures.js";
import { HARNESS_BRAND_LOGO, HARNESS_BRAND_NAME } from "../../portal/e2e/support/harness-config.js";
import { ADMIN_BASE_URL } from "./support/harness-config.js";
import { expect, test } from "../../portal/e2e/support/gates.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { enrollNewAdmin, signInWithTotp } from "./support/flow.js";
import { addStep, chooseOption, createForm, pinQuestion, waitForSaved } from "./support/forms.js";
import { waitForHydration } from "./support/hydration.js";
import { confirmLifecycle, createDraft, draftLabel } from "./support/questions.js";

test.describe.configure({ mode: "serial" });

const EMAIL = uniqueAdminEmail("builder114");
const RUN = Date.now().toString(36);
const TEXT_SLUG = `e2e-preview-text-${RUN}`;
const CHOICE_SLUG = `e2e-preview-choice-${RUN}`;
const TEXT_ID = `q_${TEXT_SLUG.replaceAll("-", "_")}`;
const CHOICE_ID = `q_${CHOICE_SLUG.replaceAll("-", "_")}`;
const TEXT_LABEL = draftLabel("longText");
const CHOICE_LABEL = draftLabel("singleChoice");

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

let totpSecret = "";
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

async function openBuilder(page: Page): Promise<void> {
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/forms/${formId}/build`);
  await waitForHydration(page);
  await expect(surface(page).getByText(TEXT_LABEL)).toBeVisible({ timeout: 30_000 });
}

async function axeClean(page: Page, where: string): Promise<void> {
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

/**
 * What the stage reports over a run of animation frames: the overflow that would put a
 * scrollbar there, the sizes it passed through, and the sizes over the second half alone.
 * A frame that overflows starts the loop, since the scrollbar shrinks the next measurement;
 * a second half that holds one size says the stage settled rather than kept chasing.
 */
async function stageFrames(
  page: Page,
  frames: number,
): Promise<{
  readonly overflowing: string[];
  readonly sizes: string[];
  readonly settled: string[];
}> {
  return page.getByTestId("qcms-builder-preview-stage").evaluate(async (node, count) => {
    const overflowing: string[] = [];
    const sizes: string[] = [];
    const settled: string[] = [];
    for (let frame = 0; frame < count; frame += 1) {
      await new Promise((settle) => {
        requestAnimationFrame(() => {
          settle(undefined);
        });
      });
      const across = node.scrollWidth - node.clientWidth;
      const down = node.scrollHeight - node.clientHeight;
      const size = `${String(node.clientWidth)}x${String(node.clientHeight)}`;
      if (sizes.at(-1) !== size) sizes.push(size);
      if (frame >= count / 2 && settled.at(-1) !== size) settled.push(size);
      if (across > 0 || down > 0) {
        overflowing.push(`${size} by ${String(across)}x${String(down)}`);
      }
    }
    return { overflowing, sizes, settled };
  }, frames);
}

function controls(page: Page): Locator {
  return page.getByRole("group", { name: "Preview controls" });
}

test.beforeAll(async () => {
  await createTestAdmin(EMAIL);
});

test("builds a two-question draft with an appearance", async ({ page }) => {
  test.setTimeout(300_000);
  totpSecret = await enrollNewAdmin(page, EMAIL);
  await createDraft(page, TEXT_SLUG, "longText");
  await confirmLifecycle(page, /^Publish version 1$/, "Publish");
  await createDraft(page, CHOICE_SLUG, "singleChoice");
  await confirmLifecycle(page, /^Publish version 1$/, "Publish");

  formId = await createForm(page, `e2e-preview-${RUN}`, "Builder preview intake");
  await addStep(page, "About you");
  await pinQuestion(page, TEXT_ID, 1);
  await pinQuestion(page, CHOICE_ID, 1);
  await waitForSaved(page);
  await setAppearance(APPEARANCE);
});

test("device switch and rotate move the container across the portal's breakpoint", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await openBuilder(page);
  const size = page.getByTestId("qcms-builder-preview-size");
  const frame = page.getByTestId("qcms-builder-device");

  await chooseOption(controls(page), "Device", "iPhone XR, 414 × 896");
  await expect(size).toHaveText("414 × 896");
  await expect(frame).toHaveAttribute("data-device", "phone");
  await expect.poll(() => token(surface(page), "--space-section-pad")).toBe("1.75rem");
  await expect.poll(async () => (await layoutFact(page))["orientation"]).toBe("portrait");

  await page.getByRole("button", { name: "Rotate" }).click();
  await expect(size).toHaveText("896 × 414");
  await expect.poll(() => token(surface(page), "--space-section-pad")).toBe("3rem");
  const rotated = await layoutFact(page);
  expect(rotated).toMatchObject({
    fact: "layout-report",
    formId,
    device: "phone",
    viewport: { width: 896, height: 414 },
    orientation: "landscape",
  });

  await chooseOption(controls(page), "Device", "Responsive");
  await expect(page.getByRole("button", { name: "Rotate" })).toBeDisabled();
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
      const watched = await stageFrames(scaledPage, 60);
      expect(
        watched.overflowing,
        `the stage never overflows, so no scrollbar can take its size away, ${at}`,
      ).toEqual([]);
      expect(
        watched.settled,
        `and it settles on one size, ${at}: ${watched.sizes.join(" -> ")}`,
      ).toHaveLength(1);
    } finally {
      await context.close();
    }
  }

  // The drawer takes part of the canvas, which is the other way the stage changes size.
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  await expect(page.getByTestId("qcms-appearance-drawer")).toBeVisible();
  expect(
    (await stageFrames(page, 60)).settled,
    "the stage holds still beside the drawer",
  ).toHaveLength(1);
  await page.getByRole("button", { name: "Close appearance" }).click();
  await expect(page.getByTestId("qcms-appearance-drawer")).toHaveCount(0);
  expect((await stageFrames(page, 60)).settled, "and again once it closes").toHaveLength(1);

  await chooseOption(controls(page), "Device", "iPad Pro, 1024 × 1366");
  await chooseOption(controls(page), "Zoom", "150%");
  await expect
    .poll(() =>
      stage.evaluate((node) => ({
        across: node.scrollWidth > node.clientWidth,
        down: node.scrollHeight > node.clientHeight,
      })),
    )
    .toEqual({ across: true, down: true });
  await chooseOption(controls(page), "Device", "Responsive");
  await chooseOption(controls(page), "Zoom", "Fit, 100%");

  // The tabbed layout gives the preview the whole pane, at a width no preset matches.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("tab", { name: "Preview" }).click();
  await expect(stage).toBeVisible();
  expect(
    (await stageFrames(page, 60)).settled,
    "the stage holds still on the preview tab",
  ).toHaveLength(1);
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
  const inspect = page.getByRole("button", { name: "Inspect", exact: true });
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
});

test("the portal header and step rail frame the step, as the portal shows them", async ({
  page,
}) => {
  test.setTimeout(300_000);
  try {
    await setAppearance(null);
    await openBuilder(page);
    const brand = surface(page).getByTestId("qcms-preview-brand");
    await expect(brand).toHaveText(HARNESS_BRAND_NAME);
    await expect(brand.locator("img")).toHaveAttribute("src", HARNESS_BRAND_LOGO);
    await expect(surface(page).getByTestId("qcms-preview-progress")).toHaveText("Step 1 of 1");

    await setAppearance({ ...APPEARANCE, progress: "side-rail" });
    await page.reload();
    await waitForHydration(page);
    await expect(surface(page).getByRole("textbox", { name: TEXT_LABEL })).toBeVisible({
      timeout: 30_000,
    });
    await expect(brand).toHaveText(HARNESS_BRAND_NAME);
    await expect(brand.locator("img")).toHaveCount(0);
    await expect(surface(page).getByTestId("qcms-preview-progress")).toHaveCount(0);

    const rail = surface(page).getByTestId("qcms-preview-step-rail");
    const fold = surface(page).getByTestId("qcms-preview-step-rail-fold");
    await chooseOption(controls(page), "Device", "Rail edge, 1024 × 900");
    await expect(rail).toBeVisible();
    await expect(fold).toBeHidden();
    await expect(rail.locator('[aria-current="step"]')).toContainText("About you");
    await expect(rail.getByRole("button", { name: TEXT_LABEL })).toBeVisible();
    await axeClean(page, "the builder preview with the side rail");

    await chooseOption(controls(page), "Device", "iPhone XR, 414 × 896");
    await expect(rail).toBeHidden();
    await expect(fold).toBeVisible();
    await expect(fold).toContainText("Step 1 of 1");
    await axeClean(page, "the builder preview with the folded rail");
  } finally {
    await setAppearance(APPEARANCE);
  }
});
