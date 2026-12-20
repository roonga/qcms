import { setScreenEnvironment } from "./support/environment.js";
import type { Page } from "@playwright/test";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { enrollNewAdmin, signInWithTotp } from "./support/flow.js";
import { stepButtonName } from "./support/forms.js";
import { waitForHydration } from "./support/hydration.js";
import { t } from "../lib/i18n/en.js";

test.describe.configure({ mode: "serial" });

const EMAIL = uniqueAdminEmail("formtabs1479");

const FORM_ID = "frm_auto_quote";
/* The seeded draft's own title, which every form screen names in its browser tab in place of the id. */
const FORM_NAME = "Vehicle insurance quote";
const STEP_ID = "stp_history";
const STEP_TITLE = "Driving history";

let totpSecret = "";

interface Screen {
  readonly path: string;
  /** The rail row the screen marks: Publish and Move form are actions of Form details, not rows. */
  readonly row: "builder" | "rules" | "preview" | "versions";
  readonly title: string;
}

function screens(): readonly Screen[] {
  return [
    { path: `/forms/${FORM_ID}`, row: "builder", title: `Form details: ${FORM_NAME} - QCMS` },
    { path: `/forms/${FORM_ID}/rules`, row: "rules", title: `Rules: ${FORM_NAME} - QCMS` },
    { path: `/forms/${FORM_ID}/preview`, row: "preview", title: `Preview: ${FORM_NAME} - QCMS` },
    {
      path: `/forms/${FORM_ID}/versions`,
      row: "versions",
      title: `Versions: ${FORM_NAME} - QCMS`,
    },
    { path: `/forms/${FORM_ID}/publish`, row: "builder", title: `Publish: ${FORM_NAME} - QCMS` },
    {
      path: `/forms/${FORM_ID}/versions/1`,
      row: "versions",
      title: `Version 1: ${FORM_NAME} - QCMS`,
    },
    { path: `/forms/${FORM_ID}/move`, row: "builder", title: `Move form: ${FORM_NAME} - QCMS` },
  ];
}

const SCREEN_ROWS = 'aside.qcms-rail [data-rail-item^="section:"]';

async function rowBoxes(page: Page): Promise<Record<string, string>> {
  return page.locator(SCREEN_ROWS).evaluateAll((nodes) =>
    Object.fromEntries(
      nodes.map((node) => {
        const box = node.getBoundingClientRect();
        return [
          node.getAttribute("data-rail-item") ?? "",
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

test("1479 draws a form's screens as rail rows, with no tab strip, marking the screen's own", async ({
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

      await expect.soft(page.locator("aside.qcms-rail"), `${at} draws one rail`).toHaveCount(1);
      await expect
        .soft(page.getByTestId("qcms-form-tabs"), `${at} has no tab strip`)
        .toHaveCount(0);
      await expect
        .soft(page.locator("main#main-content [role='tablist']"), `${at} has no tabs in its body`)
        .toHaveCount(0);
      const rows = await page
        .locator(SCREEN_ROWS)
        .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-rail-item") ?? ""));
      expect
        .soft(rows, `${at} offers the four screens, in order`)
        .toStrictEqual(["section:builder", "section:rules", "section:preview", "section:versions"]);
      await expect
        .soft(page.locator(`${SCREEN_ROWS}[aria-current="page"]`), `${at} marks one row`)
        .toHaveCount(1);
      await expect
        .soft(
          page.locator(`aside.qcms-rail [data-rail-item="section:${screen.row}"]`),
          `${at} marks ${screen.row}`,
        )
        .toHaveAttribute("aria-current", "page");
      if (width >= 1024) {
        await expect
          .soft(
            page.locator(`aside.qcms-rail [data-rail-item="section:${screen.row}"]`),
            `${at} shows the rows without opening anything`,
          )
          .toBeVisible();
      }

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

test("1479 opens a screen from its rail row with the keyboard, and the mark follows", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.setViewportSize({ width: 1280, height: 900 });
  await setScreenEnvironment(page, `/forms/${FORM_ID}`);
  await page.goto(`/forms/${FORM_ID}`);
  await waitForHydration(page);

  const row = (name: string) => page.locator(`aside.qcms-rail [data-rail-item="section:${name}"]`);
  await expect(row("builder")).toHaveAttribute("aria-current", "page");
  await row("rules").focus();
  await expect(row("rules")).toBeFocused();
  await expect(row("builder"), "focus moves without opening").toHaveAttribute(
    "aria-current",
    "page",
  );

  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/forms/${FORM_ID}/rules$`, "u"));
  await expect(row("rules")).toHaveAttribute("aria-current", "page");
  await expect(row("builder")).not.toHaveAttribute("aria-current", "page");

  await row("versions").focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/forms/${FORM_ID}/versions$`, "u"));
  await expect(row("versions")).toHaveAttribute("aria-current", "page");
  await expect(page.locator(`${SCREEN_ROWS}[aria-current="page"]`)).toHaveCount(1);
});

test("1479 lists the form's steps in the rail on every screen, selecting one in place on Form details", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.setViewportSize({ width: 1280, height: 900 });

  const rail = page.locator("aside.qcms-rail");
  for (const screen of screens()) {
    const onDetails = screen.path === `/forms/${FORM_ID}`;
    await setScreenEnvironment(page, screen.path);
    await page.goto(screen.path);
    await waitForHydration(page);
    await expect
      .soft(
        rail.getByText(t("forms.rail.steps"), { exact: true }),
        `${screen.path} heads the steps`,
      )
      .toBeVisible();
    await expect
      .soft(rail.locator('[data-nav-group="steps"]'), `${screen.path} lists the steps once`)
      .toHaveCount(1);
    await expect
      .soft(rail.getByTestId("qcms-step-navigator"), `${screen.path} and the in-place navigator`)
      .toHaveCount(onDetails ? 1 : 0);
    await expect
      .soft(page.locator("main#main-content").getByTestId("qcms-step-navigator"))
      .toHaveCount(0);
    if (onDetails) continue;
    await expect
      .soft(
        rail.locator(`[data-step-link="${STEP_TITLE}"]`),
        `${screen.path} links the step to its place on Form details`,
      )
      .toHaveAttribute("href", `/forms/${FORM_ID}#step-${STEP_ID}`);
  }

  await setScreenEnvironment(page, `/forms/${FORM_ID}/rules`);
  await page.goto(`/forms/${FORM_ID}/rules`);
  await waitForHydration(page);
  await rail.locator(`[data-step-link="${STEP_TITLE}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/forms/${FORM_ID}#step-${STEP_ID}$`, "u"));

  await page.goto(`/forms/${FORM_ID}`);
  await waitForHydration(page);
  const navigator = rail.getByTestId("qcms-step-navigator");
  await navigator.getByRole("button", { name: stepButtonName(STEP_TITLE) }).click();
  await expect(page).toHaveURL(new RegExp(`/forms/${FORM_ID}(?:#.*)?$`, "u"));
  await expect(page.getByRole("heading", { name: `Step: ${STEP_TITLE}` })).toBeVisible();
  await expect(navigator.locator(`[data-step-select="${STEP_TITLE}"]`)).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(
    rail.locator('[data-rail-item="section:builder"]'),
    "the step holds the mark while it is open",
  ).not.toHaveAttribute("aria-current", "page");
  await expect(page.locator(`#step-${STEP_ID}`), "the step's focus anchor").toHaveCount(1);
  await expect(navigator.getByRole("button", { name: "Add step", exact: true })).toBeVisible();

  await rail.locator('[data-rail-item="section:builder"]').click();
  await expect(page.getByRole("textbox", { name: t("forms.builder.formTitle") })).toBeVisible();
  await expect(rail.locator('[data-rail-item="section:builder"]')).toHaveAttribute(
    "aria-current",
    "page",
  );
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
    if (path.endsWith("/preview")) {
      const card = page.getByTestId("qcms-preview-step-card");
      await expect(card, `${path} draws the portal's step`).toBeVisible({ timeout: 60_000 });
      const widths = await page.evaluate(() => ({
        card:
          document.querySelector('[data-testid="qcms-preview-step-card"]')?.getBoundingClientRect()
            .width ?? 0,
        frame:
          document.querySelector('[data-testid="qcms-builder-device"]')?.getBoundingClientRect()
            .width ?? 0,
        stage:
          document
            .querySelector('[data-testid="qcms-builder-preview-stage"]')
            ?.getBoundingClientRect().width ?? 0,
      }));
      expect
        .soft(widths.card, `${path} draws the step at the portal's own measure`)
        .toBeLessThanOrEqual(672);
      expect.soft(widths.card, `${path} gives the step a readable width`).toBeGreaterThan(400);
      expect
        .soft(widths.frame, `${path} keeps the device frame inside its stage`)
        .toBeLessThanOrEqual(widths.stage);
    } else {
      const frame = page.getByTestId("qcms-respondent-frame");
      await expect(frame, `${path} renders the drawn frame`).toBeVisible({ timeout: 60_000 });
      const measured = await frame.evaluate((element) => element.getBoundingClientRect().width);
      expect.soft(measured, `${path} renders a respondent at a respondent's width`).toBe(640);
    }
    const column = await page.locator("main#main-content").evaluate((element) => ({
      cap: Number.parseFloat(getComputedStyle(element).maxWidth),
      width: element.getBoundingClientRect().width,
      available:
        document.documentElement.clientWidth -
        (document.querySelector("aside.qcms-rail")?.getBoundingClientRect().width ?? 0),
    }));
    expect.soft(column.cap, `${path} caps its column at the wide measure`).toBe(1600);
    expect.soft(column.width, `${path} fills the width the rail leaves`).toBe(column.available);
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
    await expect(page.getByTestId("qcms-history-table")).toBeVisible({ timeout: 60_000 });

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
      .soft(boxed.length, `a table scrolls inside its own box at ${String(width)}`)
      .toBeGreaterThanOrEqual(1);
  }
});

test("1479 puts every screen's rail row in the same box on every form screen", async ({ page }) => {
  test.setTimeout(300_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.setViewportSize({ width: 1280, height: 900 });

  const seen: Record<string, Record<string, string>> = {};
  for (const screen of screens()) {
    await setScreenEnvironment(page, screen.path);
    await page.goto(screen.path);
    await waitForHydration(page);
    await expect(page.locator(SCREEN_ROWS)).toHaveCount(4);
    seen[screen.path] = await rowBoxes(page);
  }
  const shapes = new Set(Object.values(seen).map((boxes) => JSON.stringify(boxes)));
  expect([...shapes], `the rows do not move: ${JSON.stringify(seen)}`).toHaveLength(1);
});
