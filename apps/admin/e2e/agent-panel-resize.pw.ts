import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { enrollNewAdmin, signInWithTotp } from "./support/flow.js";
import { createForm } from "./support/forms.js";
import { waitForHydration } from "./support/hydration.js";
import {
  BUILDER_PREVIEW_MIN_WIDTH,
  PANEL_COOKIE,
  PANEL_CONTENT_MIN_WIDTH,
  PANEL_MAX_WIDTH,
} from "../lib/agent/panel.js";

test.describe.configure({ mode: "serial" });

const EMAIL = uniqueAdminEmail("panelresize");

const SLUG = `panel-resize-${Date.now().toString(36)}`;
const TITLE = "Panel resize intake";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** The sidebar breakpoint and above, where the panel is a column with an edge to drag. */
const WIDE_SIZES = [1025, 1280, 1547, 1920];

/** Below the breakpoint the dock is a sheet and the builder is two tabs, so no edge is drawn. */
const NARROW = 800;

let totpSecret = "";
let formId = "";

async function axeClean(page: Page, where: string): Promise<void> {
  const results = await new AxeBuilder({ page })
    .exclude("nextjs-portal")
    .options({ runOnly: { type: "tag", values: TAGS } })
    .analyze();
  expect(results.violations, `axe violations on ${where}`).toEqual([]);
}

async function sideways(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

async function widthOf(page: Page, selector: string): Promise<number> {
  return page.evaluate(
    (css) => Math.round(document.querySelector(css)?.getBoundingClientRect().width ?? 0),
    selector,
  );
}

/** Written to the run's own output directory, so a width that looks wrong can be looked at. */
async function shot(page: Page, name: string): Promise<void> {
  const file = test.info().outputPath(`${name}.png`);
  // Hiding the caret writes inline styles, which a streamed section still hydrating reports as a mismatch.
  await page.screenshot({ path: file, caret: "initial" });
  await test.info().attach(name, { path: file, contentType: "image/png" });
}

test.beforeAll(async () => {
  await createTestAdmin(EMAIL);
});

test("keeps the dock inside the content column at every supported width", async ({ page }) => {
  test.setTimeout(600_000);
  totpSecret = await enrollNewAdmin(page, EMAIL);
  await page.context().addCookies([
    {
      name: PANEL_COOKIE,
      value: `open:${String(PANEL_MAX_WIDTH)}`,
      domain: "localhost",
      path: "/",
      sameSite: "Lax" as const,
    },
  ]);

  for (const width of WIDE_SIZES) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/operations");
    await waitForHydration(page);
    const edge = page.getByTestId("qcms-assistant-edge");
    await expect(edge, `the dock's edge is drawn at ${String(width)}px`).toBeVisible();

    const at = `at ${String(width)}px`;
    await expect
      .poll(
        async () =>
          Math.abs(
            Number(await edge.getAttribute("aria-valuenow")) -
              (await widthOf(page, "#qcms-assistant-panel")),
          ),
        {
          message: `the value is the width it paints ${at}`,
        },
      )
      .toBeLessThanOrEqual(1);
    await expect
      .poll(() => widthOf(page, "main#main-content"), {
        message: `the content column keeps its minimum ${at}`,
      })
      .toBeGreaterThanOrEqual(PANEL_CONTENT_MIN_WIDTH);
    await expect
      .poll(() => sideways(page), { message: `the page does not scroll sideways ${at}` })
      .toBeLessThanOrEqual(0);
    await shot(page, `dock-${String(width)}`);
  }

  await axeClean(page, "/operations with the dock open");

  await page.setViewportSize({ width: NARROW, height: 900 });
  await page.goto("/operations");
  await waitForHydration(page);
  await expect(
    page.getByTestId("qcms-assistant-edge"),
    "below the breakpoint the sheet has no edge",
  ).toHaveCount(0);
  await shot(page, `dock-${String(NARROW)}`);
});

test("keeps the builder's preview above its own minimum at every supported width", async ({
  page,
}) => {
  test.setTimeout(600_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.setViewportSize({ width: 1280, height: 900 });
  formId = await createForm(page, SLUG, TITLE);

  for (const width of WIDE_SIZES) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/forms/${formId}/build`);
    await waitForHydration(page);
    const edge = page.getByTestId("qcms-builder-pane-edge");
    await expect(edge, `the pane's edge is drawn at ${String(width)}px`).toBeVisible();

    const at = `at ${String(width)}px`;
    await edge.focus();
    await edge.press("End");
    await expect
      .poll(
        async () =>
          Math.abs(
            Number(await edge.getAttribute("aria-valuenow")) -
              (await widthOf(page, ".qcms-builder__pane--assistant")),
          ),
        {
          message: `the value is the width it paints ${at}`,
        },
      )
      .toBeLessThanOrEqual(1);
    await expect
      .poll(() => widthOf(page, ".qcms-builder__pane--preview"), {
        message: `the preview keeps its minimum at the pane's widest ${at}`,
      })
      .toBeGreaterThanOrEqual(BUILDER_PREVIEW_MIN_WIDTH);
    await expect
      .poll(() => sideways(page), { message: `the page does not scroll sideways ${at}` })
      .toBeLessThanOrEqual(0);
    await shot(page, `builder-${String(width)}`);
  }

  await axeClean(page, "the builder at its widest pane");

  await page.setViewportSize({ width: NARROW, height: 900 });
  await page.goto(`/forms/${formId}/build`);
  await waitForHydration(page);
  await expect(
    page.getByTestId("qcms-builder-pane-edge"),
    "below the breakpoint the tabbed layout has no edge",
  ).toHaveCount(0);
  await shot(page, `builder-${String(NARROW)}`);
});
