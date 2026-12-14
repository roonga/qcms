import { setScreenEnvironment } from "./support/environment.js";
import type { Page } from "@playwright/test";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { enrollNewAdmin, signInWithTotp } from "./support/flow.js";
import { waitForHydration } from "./support/hydration.js";

test.describe.configure({ mode: "serial" });

const EMAIL = uniqueAdminEmail("formtabs1479");

const FORM_ID = "frm_auto_quote";
/* The seeded draft's own title, which every form screen names in its tab in place of the id. */
const FORM_NAME = "Vehicle insurance quote";
const STEP_ID = "stp_history";
const STEP_TITLE = "Driving history";

let totpSecret = "";

interface Screen {
  readonly path: string;
  /** The tab the screen marks: Publish and Move form are actions of Form details, not tabs. */
  readonly tab: "builder" | "rules" | "preview" | "versions";
  readonly title: string;
}

function screens(): readonly Screen[] {
  return [
    { path: `/forms/${FORM_ID}`, tab: "builder", title: `Form details: ${FORM_NAME} - QCMS` },
    { path: `/forms/${FORM_ID}/rules`, tab: "rules", title: `Rules: ${FORM_NAME} - QCMS` },
    { path: `/forms/${FORM_ID}/preview`, tab: "preview", title: `Preview: ${FORM_NAME} - QCMS` },
    {
      path: `/forms/${FORM_ID}/versions`,
      tab: "versions",
      title: `Versions: ${FORM_NAME} - QCMS`,
    },
    { path: `/forms/${FORM_ID}/publish`, tab: "builder", title: `Publish: ${FORM_NAME} - QCMS` },
    {
      path: `/forms/${FORM_ID}/versions/1`,
      tab: "versions",
      title: `Version 1: ${FORM_NAME} - QCMS`,
    },
    { path: `/forms/${FORM_ID}/move`, tab: "builder", title: `Move form: ${FORM_NAME} - QCMS` },
  ];
}

async function tabBoxes(page: Page): Promise<Record<string, string>> {
  return page.locator("[data-tab-item]").evaluateAll((nodes) =>
    Object.fromEntries(
      nodes.map((node) => {
        const box = node.getBoundingClientRect();
        return [
          node.getAttribute("data-tab-item") ?? "",
          `left=${String(Math.round(box.left))} top=${String(Math.round(box.top))} width=${String(Math.round(box.width))}`,
        ];
      }),
    ),
  );
}

test.beforeAll(async ({ browser }) => {
  await createTestAdmin(EMAIL);
  const page = await browser.newPage();
  try {
    totpSecret = await enrollNewAdmin(page, EMAIL);
  } finally {
    await page.close();
  }
});

test("1479 draws no rail inside a form, and one strip of tabs marking the screen's own", async ({
  page,
}) => {
  test.setTimeout(600_000);
  await signInWithTotp(page, EMAIL, totpSecret);

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const screen of screens()) {
      const at = `${screen.path} at ${String(width)}`;
      await setScreenEnvironment(page, screen.path);
      await page.goto(screen.path);
      await expect(page.locator("main#main-content"), `${at} is the shell`).toHaveCount(1);
      await expect.soft(page, `${at} names its own browser tab`).toHaveTitle(screen.title);

      await expect.soft(page.locator("aside.qcms-rail"), `${at} draws no rail`).toHaveCount(0);
      await expect.soft(page.getByTestId("qcms-form-tabs"), `${at} has the tabs`).toBeVisible();
      await expect
        .soft(page.locator("[data-tab-item]"), `${at} offers the four tabs`)
        .toHaveCount(4);
      await expect
        .soft(page.locator('[data-tab-item][aria-selected="true"]'), `${at} marks one tab`)
        .toHaveCount(1);
      await expect
        .soft(page.locator(`[data-tab-item="section:${screen.tab}"]`), `${at} marks ${screen.tab}`)
        .toHaveAttribute("aria-selected", "true");

      await expect
        .soft(
          page.locator('main#main-content [aria-label="Breadcrumb"]'),
          `${at} has no breadcrumb inside its column`,
        )
        .toHaveCount(0);
      await expect
        .soft(
          page
            .getByRole("navigation", { name: "Breadcrumb" })
            .getByRole("link", { name: "Forms", exact: true }),
          `${at} has the shell's breadcrumb above it`,
        )
        .toBeVisible();
    }
  }
});

test("1479 moves along the tabs with the arrow keys and opens one with Enter", async ({ page }) => {
  test.setTimeout(180_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.setViewportSize({ width: 1280, height: 900 });
  await setScreenEnvironment(page, `/forms/${FORM_ID}`);
  await page.goto(`/forms/${FORM_ID}`);
  await waitForHydration(page);

  const tab = (name: string) => page.locator(`[data-tab-item="section:${name}"]`);
  await tab("builder").focus();
  await page.keyboard.press("ArrowRight");
  await expect(tab("rules")).toBeFocused();
  await expect(tab("builder"), "an arrow moves focus without opening").toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.keyboard.press("ArrowLeft");
  await expect(tab("builder")).toBeFocused();
  await page.keyboard.press("End");
  await expect(tab("versions")).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/forms/${FORM_ID}/versions$`, "u"));
  await expect(tab("versions")).toHaveAttribute("aria-selected", "true");
});

test("1479 keeps the step navigator on Form details alone, selecting a step in place", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.setViewportSize({ width: 1280, height: 900 });

  for (const screen of screens()) {
    await setScreenEnvironment(page, screen.path);
    await page.goto(screen.path);
    await expect
      .soft(page.getByTestId("qcms-step-navigator"), `${screen.path} and its step navigator`)
      .toHaveCount(screen.path === `/forms/${FORM_ID}` ? 1 : 0);
  }

  await setScreenEnvironment(page, `/forms/${FORM_ID}`);
  await page.goto(`/forms/${FORM_ID}`);
  await waitForHydration(page);
  const navigator = page.getByTestId("qcms-step-navigator");
  await navigator.getByRole("button", { name: `Open step ${STEP_TITLE}` }).click();
  await expect(page).toHaveURL(new RegExp(`/forms/${FORM_ID}(?:#.*)?$`, "u"));
  await expect(page.getByRole("heading", { name: `Step: ${STEP_TITLE}` })).toBeVisible();
  await expect(navigator.locator(`[data-step-select="${STEP_TITLE}"]`)).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.locator(`#step-${STEP_ID}`), "the step's focus anchor").toHaveCount(1);
  await expect(navigator.getByRole("button", { name: "Add step", exact: true })).toBeVisible();
});

test("1479 keeps the two respondent-facing renders at a respondent's width in the full column", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.setViewportSize({ width: 1280, height: 900 });

  for (const path of [`/forms/${FORM_ID}/preview`, `/forms/${FORM_ID}/versions/1`]) {
    await setScreenEnvironment(page, path);
    await page.goto(path);
    const frame = page.getByTestId("qcms-respondent-frame");
    await expect(frame, `${path} renders the drawn frame`).toBeVisible({ timeout: 60_000 });
    const measured = await frame.evaluate((element) => element.getBoundingClientRect().width);
    expect.soft(measured, `${path} renders a respondent at a respondent's width`).toBe(640);
    const column = await page.locator("main#main-content").evaluate((element) => ({
      cap: Number.parseFloat(getComputedStyle(element).maxWidth),
      width: element.getBoundingClientRect().width,
      available: document.documentElement.clientWidth,
    }));
    expect.soft(column.cap, `${path} caps its column at the POC's outer number`).toBe(1600);
    expect.soft(column.width, `${path} fills the width no rail takes`).toBe(column.available);
  }
});

test("1447 keeps the Versions screen inside the page on both sides of the sidebar breakpoint", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  const path = `/forms/${FORM_ID}/versions`;
  await setScreenEnvironment(page, path);

  for (const width of [1025, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(path);
    await expect(page.getByTestId("qcms-history-table")).toBeVisible();
    await expect(page.getByTestId("qcms-released-now")).toBeVisible();

    const across = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect
      .soft(across, `the screen scrolls the page sideways at ${String(width)}`)
      .toBeLessThanOrEqual(0);

    // Each table carries its own scroll box, which is what keeps a wide one off the document.
    const boxed = await page
      .locator(".qcms-table")
      .evaluateAll((nodes) =>
        nodes.map((node) => getComputedStyle(node).overflowX).filter((value) => value === "auto"),
      );
    expect
      .soft(boxed.length, `both tables scroll inside their own box at ${String(width)}`)
      .toBeGreaterThanOrEqual(2);
  }
});

test("1479 puts every tab in the same box on every form screen", async ({ page }) => {
  test.setTimeout(300_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.setViewportSize({ width: 1280, height: 900 });

  const seen: Record<string, Record<string, string>> = {};
  for (const screen of screens()) {
    await setScreenEnvironment(page, screen.path);
    await page.goto(screen.path);
    await expect(page.getByTestId("qcms-form-tabs")).toBeVisible();
    seen[screen.path] = await tabBoxes(page);
  }
  const shapes = new Set(Object.values(seen).map((boxes) => JSON.stringify(boxes)));
  expect([...shapes], `the strip does not move: ${JSON.stringify(seen)}`).toHaveLength(1);
});
