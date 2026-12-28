import { Buffer } from "node:buffer";

import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { deriveAppearance } from "@roonga/qcms-core";

import { openDbHandle } from "../../api/e2e/support/admin-accounts.js";
import { readFixtures } from "../../portal/e2e/support/fixtures.js";
import { expect, test } from "../../portal/e2e/support/gates.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { enrollNewAdmin, workerAdmin } from "./support/flow.js";
import { addStep, createForm, pinQuestion, waitForSaved } from "./support/forms.js";
import { waitForHydration } from "./support/hydration.js";
import { confirmLifecycle, createDraft, draftLabel } from "./support/questions.js";
import { t } from "../lib/i18n/index.js";

const WORKSPACE_ID = "org_default_workspace";
const EMAIL = uniqueAdminEmail("appearance116");
const admin = workerAdmin(EMAIL);
const ADMIN_ONLY_EMAIL = uniqueAdminEmail("appearance116admin");
const RUN = Date.now().toString(36);
let TEXT_SLUG = "";
let TEXT_ID = "";
let builds = 0;
const TEXT_LABEL = draftLabel("longText");
const THEME_NAME = `Clinical blue ${RUN}`;

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/* A one-pixel PNG, so the upload exercises the sniff and the re-encode without a fixture file. */
const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

let formId = "";

async function buildForm(page: Page): Promise<void> {
  // A retry can follow a test that already built this in its worker, so each build takes new names.
  builds += 1;
  const run = builds === 1 ? RUN : `${RUN}-${String(builds)}`;
  TEXT_SLUG = `e2e-appearance-text-${run}`;
  TEXT_ID = `q_${TEXT_SLUG.replaceAll("-", "_")}`;
  await createDraft(page, TEXT_SLUG, "longText");
  await confirmLifecycle(page, /^Publish version 1$/, "Publish");

  formId = await createForm(page, `e2e-appearance-${run}`, "Appearance intake");
  await addStep(page, "About you");
  await pinQuestion(page, TEXT_ID, 1);
  await waitForSaved(page);
}

function surface(page: Page): Locator {
  return page.getByTestId("qcms-builder-device").getByTestId("qcms-preview-surface");
}

function drawer(page: Page): Locator {
  return page.getByTestId("qcms-appearance-drawer");
}

function token(target: Locator, name: string): Promise<string> {
  return target.evaluate(
    (element, property) => getComputedStyle(element).getPropertyValue(property).trim(),
    name,
  );
}

async function withDb<T>(run: (query: ReturnType<typeof openDbHandle>) => Promise<T>): Promise<T> {
  const handle = openDbHandle(readFixtures().databaseUrl);
  try {
    return await run(handle);
  } finally {
    await handle.close();
  }
}

async function setLock(locked: boolean): Promise<void> {
  await withDb(async (handle) => {
    await handle.query(`update organization set "appearanceLocked" = $2 where id = $1`, [
      WORKSPACE_ID,
      locked,
    ]);
  });
}

async function seedTheme(): Promise<void> {
  const palettes = deriveAppearance({ primary: "#1f5eb8" }).palettes;
  await withDb(async (handle) => {
    await handle.query(
      `insert into control.workspace_themes
         (workspace_id, name, palettes, face, corners, page_tint, logo_key, source_host)
       values ($1, $2, $3::jsonb, 'system', 'subtle', false, null, null)
       on conflict do nothing`,
      [WORKSPACE_ID, THEME_NAME, JSON.stringify(palettes)],
    );
  });
}

async function openBuilder(page: Page): Promise<void> {
  await admin.signIn(page);
  if (formId === "") {
    test.info().setTimeout(test.info().timeout + 300_000);
    await buildForm(page);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/forms/${formId}/build`);
  await waitForHydration(page);
  await expect(surface(page).getByText(TEXT_LABEL)).toBeVisible({ timeout: 30_000 });
}

/** At 1280px and wider the editor is a column, open unless the author collapsed it. */
async function openDrawer(page: Page): Promise<void> {
  const expand = page.getByTestId("qcms-appearance-rail-expand");
  if (await expand.isVisible()) await expand.click();
  await expect(drawer(page)).toBeVisible();
}

async function chooseTheme(page: Page, name: string): Promise<void> {
  await drawer(page)
    .getByRole("button", { name: /^Theme: / })
    .click();
  await page.getByRole("menuitemradio", { name }).click();
}

async function axeClean(page: Page, where: string): Promise<void> {
  const results = await new AxeBuilder({ page })
    .options({ runOnly: { type: "tag", values: TAGS } })
    .analyze();
  expect(results.violations, `axe violations on ${where}`).toEqual([]);
}

test.beforeAll(async () => {
  await createTestAdmin(EMAIL);
  // A Workspace administrator who holds no Edit forms grant: the one caller who reaches
  // this screen and is refused its themes half.
  await createTestAdmin(ADMIN_ONLY_EMAIL, { grants: [], owner: true });
  await setLock(false);
});

test.afterAll(async () => {
  await setLock(false);
});

test("builds a draft the drawer can dress", async ({ page }) => {
  test.setTimeout(300_000);
  await admin.signIn(page);
  await buildForm(page);
});

test("a theme and a text size render at once and are kept without a save step", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await openBuilder(page);
  await openDrawer(page);
  await axeClean(page, "the appearance drawer");

  const plum = deriveAppearance({ primary: "#6d28a8", secondary: "#5f5470" }).palettes;
  await chooseTheme(page, "Plum");
  await expect.poll(() => token(surface(page), "--color-primary")).toBe(plum.light.primary);

  await drawer(page).getByRole("button", { name: "Large", exact: true }).click();
  await expect(drawer(page).getByRole("button", { name: "Large", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByTestId("qcms-appearance-text-size")).toHaveValue("20");
  await page.emulateMedia({ forcedColors: "active" });
  await expect(
    drawer(page).getByRole("button", { name: "Large", exact: true }),
    "the selected segment draws its own system colours, with no text backplate over them",
  ).toHaveCSS("forced-color-adjust", "none");
  await page.emulateMedia({ forcedColors: "none" });
  await drawer(page).getByRole("button", { name: "Spacious", exact: true }).click();
  await expect(surface(page)).toHaveClass(/\bdensity-spacious\b/u);

  await expect(page.getByTestId("qcms-appearance-status")).toHaveText(t("appearance.status.saved"));
  await expect(drawer(page), "saving leaves the docked column open").toBeVisible();

  await page.reload();
  await waitForHydration(page);
  await expect.poll(() => token(surface(page), "--color-primary")).toBe(plum.light.primary);
  await openDrawer(page);
  await expect(drawer(page).getByRole("button", { name: "Large", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(
    page.getByTestId("qcms-appearance-theme-menu"),
    "the Theme row still names the preset the save kept",
  ).toHaveAttribute("data-value", "shipped:plum");
});

test("a brand name typed in the Theme column shows in the preview header before the form name", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await openBuilder(page);
  await openDrawer(page);
  await chooseTheme(page, "Plum");
  await drawer(page).getByTestId("qcms-appearance-brand-name").fill("Acme Care");
  const brand = surface(page).getByTestId("qcms-preview-brand");
  await expect(brand).toContainText("Acme Care");
  const text = await surface(page).innerText();
  expect(text.indexOf("Acme Care")).toBeGreaterThanOrEqual(0);
  expect(text.indexOf("Acme Care")).toBeLessThan(text.indexOf("Appearance intake"));
});

test("a locked workspace disables the drawer and attempts no save", async ({ page }) => {
  test.setTimeout(300_000);
  await setLock(true);
  const drafts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "PUT" && request.url().includes("/draft")) drafts.push(request.url());
  });

  await openBuilder(page);
  await openDrawer(page);
  const reason = page.getByTestId("qcms-appearance-locked");
  await expect(reason).toContainText("A Workspace administrator can unlock it in Settings.");
  const reasonId = (await reason.getAttribute("id")) ?? "";
  const locked: Locator[] = [
    drawer(page).getByLabel("Theme", { exact: true }),
    drawer(page).getByLabel("Font", { exact: true }),
    drawer(page).getByRole("button", { name: "Medium", exact: true }),
    drawer(page).getByRole("button", { name: "Spacious", exact: true }),
    drawer(page).getByRole("button", { name: "Rounded", exact: true }),
    drawer(page).getByRole("button", { name: "None", exact: true }),
  ];
  for (const control of locked) {
    await expect(control).toBeDisabled();
    await expect(control).toHaveAttribute("aria-describedby", reasonId);
  }
  await expect(page.getByTestId("qcms-appearance-reset")).toBeDisabled();
  expect(drafts, "a locked drawer sent a draft save").toEqual([]);
  await axeClean(page, "the locked appearance drawer");
  await setLock(false);
});

test("Settings renames a theme, takes a raster logo and deletes it", async ({ page }) => {
  test.setTimeout(300_000);
  await seedTheme();
  await admin.signIn(page);
  await page.goto(`/workspaces/${WORKSPACE_ID}/settings`);
  await waitForHydration(page);

  const panel = page.getByTestId("qcms-workspace-appearance");
  await expect(panel).toBeVisible();
  await axeClean(page, "workspace settings with themes");

  const row = page.getByTestId("qcms-theme-row").filter({ hasText: THEME_NAME });
  await row.getByRole("button", { name: "Rename" }).click();
  const field = page.getByLabel("Theme name");
  await field.fill(`${THEME_NAME} renamed`);
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByText(`Renamed to ${THEME_NAME} renamed.`)).toBeVisible();

  const renamed = page.getByTestId("qcms-theme-row").filter({ hasText: `${THEME_NAME} renamed` });
  await renamed.getByTestId("qcms-theme-logo-input").setInputFiles({
    name: "logo.png",
    mimeType: "image/png",
    buffer: Buffer.from(PNG_BASE64, "base64"),
  });
  await expect(page.getByText("Logo saved to the theme.")).toBeVisible();
  await expect(renamed.getByText("Logo set")).toBeVisible();

  await renamed.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByTestId("qcms-theme-delete-confirm")).toContainText(
    "keep the look they copied",
  );
  await page.getByRole("button", { name: "Delete theme" }).click();
  await expect(page.getByText("Theme deleted.")).toBeVisible();
});

test("the lock is the administrator's, and an administrator without Edit forms is told so", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await setLock(true);
  // Holding no form or question grant, this account lands in the Workspaces area, not authoring.
  await enrollNewAdmin(page, ADMIN_ONLY_EMAIL, /\/workspaces\//u);
  await page.goto(`/workspaces/${WORKSPACE_ID}/settings`);
  await waitForHydration(page);

  const lock = page.getByRole("switch", { name: /Lock appearance/u });
  await expect(lock).toBeEnabled();
  await expect(lock).toBeChecked();
  await expect(page.getByText("Needs Edit forms.")).toBeVisible();
  await expect(page.getByText("Themes are not available to you in this workspace.")).toBeVisible();
  await setLock(false);
});
