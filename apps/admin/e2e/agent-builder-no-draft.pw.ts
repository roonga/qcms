import type { Page } from "@playwright/test";

import { openDbHandle } from "../../api/e2e/support/index.js";
import { expect, test } from "../../portal/e2e/support/gates.js";
import { readFixtures } from "../../portal/e2e/support/fixtures.js";

import { t } from "../lib/i18n/index.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { auditTally, confirm, propose } from "./support/agent-card.js";
import { TEST_ENVIRONMENT_STORAGE } from "./support/environment.js";
import { enrollNewAdmin, fillStable, workerAdmin } from "./support/flow.js";
import { addStep, createForm, pinQuestion, waitForSaved } from "./support/forms.js";
import { waitForHydration } from "./support/hydration.js";
import { publishDraftThroughWizard } from "./support/publish.js";

/**
 * Opening the Assistant page of a form with no open draft
 * starts one from the newest version. A draft published while the page stays open is not
 * followed by another until a change is asked for.
 */

test.use({ storageState: TEST_ENVIRONMENT_STORAGE });

const EMAIL = uniqueAdminEmail("buildernodraft");
const VIEWER = uniqueAdminEmail("buildernodraftview");
const RUN = Date.now().toString(36);
const SEEDED_QUESTION = "q_accident_count";

const admin = workerAdmin(EMAIL);
let openedId = "";
let fetchedId = "";
let keptOpenId = "";

async function draftRow(formId: string): Promise<{ title: string; updatedAt: string } | undefined> {
  const handle = openDbHandle(readFixtures().databaseUrl);
  try {
    const result = await handle.query(
      `select definition->'title'->>'en' as title, updated_at::text as "updatedAt"
         from control.form_drafts where form_id = $1`,
      [formId],
    );
    const row = result.rows[0] as { title: string; updatedAt: string } | undefined;
    return row;
  } finally {
    await handle.close();
  }
}

async function publishedForm(page: Page, slug: string): Promise<string> {
  const formId = await createForm(page, slug, "No draft");
  await addStep(page, "Start");
  await pinQuestion(page, SEEDED_QUESTION, 1);
  await waitForSaved(page);
  await publishDraftThroughWizard(page, { formId, version: 1, environment: "test" });
  return formId;
}

async function openBuilder(page: Page, formId: string): Promise<void> {
  await page.goto(`/forms/${formId}/build`);
  await waitForHydration(page);
}

let builds = 0;

async function buildForms(page: Page): Promise<void> {
  // A retry can follow a test that already built this in its worker, so each build takes new names.
  builds += 1;
  const run = builds === 1 ? RUN : `${RUN}-${String(builds)}`;
  openedId = await publishedForm(page, `e2e-nodraft-open-${run}`);
  fetchedId = await publishedForm(page, `e2e-nodraft-get-${run}`);

  keptOpenId = await createForm(page, `e2e-nodraft-kept-${run}`, "Kept open");
  await addStep(page, "Start");
  await pinQuestion(page, SEEDED_QUESTION, 1);
  await waitForSaved(page);
}

async function signInWithForms(page: Page): Promise<void> {
  await admin.signIn(page);
  if (keptOpenId !== "") return;
  test.info().setTimeout(test.info().timeout + 600_000);
  await buildForms(page);
}

test.beforeAll(async () => {
  await createTestAdmin(EMAIL);
  await createTestAdmin(VIEWER, { grants: ["forms.viewer"], owner: false });
});

test("publishes the forms, which leaves each with no open draft", async ({ page }) => {
  test.setTimeout(600_000);
  await admin.signIn(page);
  await buildForms(page);

  expect(await draftRow(openedId)).toBeUndefined();
  expect(await draftRow(fetchedId)).toBeUndefined();
});

test("a plain GET of the page starts nothing", async ({ page }) => {
  await signInWithForms(page);
  const response = await page.request.get(`/forms/${fetchedId}/build`);
  expect(response.status()).toBe(200);
  expect(await draftRow(fetchedId)).toBeUndefined();
});

// Publish reads the draft that opening started, so a retry of either runs both again.
test.describe("one opened form", () => {
  test.describe.configure({ mode: "serial" });

  test("opening the page starts one draft from the newest version, and opening again adds none", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await signInWithForms(page);
    const before = await auditTally();
    await openBuilder(page, openedId);

    await expect(page.getByTestId("qcms-builder-draft-started")).toHaveText(
      t("builder.noDraft.started", { version: 1 }),
      { timeout: 30_000 },
    );
    await expect(page.getByTestId("qcms-builder-nodraft")).toHaveCount(0);
    await expect(page.getByTestId("qcms-appearance-drawer")).toBeVisible();
    const started = await draftRow(openedId);
    expect(started).toBeDefined();

    await openBuilder(page, openedId);
    await expect(page.getByTestId("qcms-builder-assistant")).toBeVisible();
    await expect(page.getByTestId("qcms-builder-draft-started")).toHaveCount(0);
    expect(await draftRow(openedId)).toEqual(started);
    expect(await auditTally()).toEqual(before);
  });

  test("Publish starts from the newest version while the draft matches it", async ({ page }) => {
    await signInWithForms(page);
    await openBuilder(page, openedId);
    await page.getByRole("link", { name: t("forms.versions.publishEntry") }).click();
    const source = page.getByTestId("qcms-publish-source");
    await expect(
      source.getByRole("radio", { name: new RegExp(t("forms.publish.source.version"), "u") }),
    ).toBeChecked();
    await expect(page.getByText(t("forms.publish.changes.none"))).toBeVisible();
  });
});

test("a caller who may not change the form starts no draft", async ({ browser, page }) => {
  test.setTimeout(120_000);
  if (keptOpenId === "") {
    const ownContext = await browser.newContext({ storageState: TEST_ENVIRONMENT_STORAGE });
    try {
      await signInWithForms(await ownContext.newPage());
    } finally {
      await ownContext.close();
    }
  }
  await enrollNewAdmin(page, VIEWER);
  const response = await page.request.get(`/forms/${fetchedId}/build`);
  expect(response.status()).toBe(404);
  expect(await draftRow(fetchedId)).toBeUndefined();
});

test("a publish from the page starts no draft; the next change asked for does", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await signInWithForms(page);
  await openBuilder(page, keptOpenId);

  await propose(page, "propose-form-publish", "freeze this draft and put it in test");
  await confirm(page, /^Done\./u);
  const banner = page.getByTestId("qcms-builder-nodraft");
  await expect(banner).toContainText(t("builder.noDraft.banner", { version: 1 }), {
    timeout: 30_000,
  });
  await expect(page.getByTestId("qcms-appearance-drawer")).toHaveCount(0);
  await expect(banner.getByRole("button", { name: "Start a new draft" })).toBeVisible();
  await expect(page.getByTestId("qcms-builder-draft-status")).toHaveText("");
  expect(await draftRow(keptOpenId)).toBeUndefined();

  await fillStable(page.getByTestId("qcms-assistant-composer"), "#qcms-fake:builder-edits tidy it");
  await page.getByTestId("qcms-assistant-send").locator("button").click();
  await expect(page.getByTestId("qcms-builder-edit-started")).toHaveText(
    t("builder.noDraft.started", { version: 1 }),
    { timeout: 60_000 },
  );
  await expect(banner).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByTestId("qcms-appearance-drawer")).toBeVisible();
  expect((await draftRow(keptOpenId))?.title).toBe("Revised by the builder");
});
