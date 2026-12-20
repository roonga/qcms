import type { Page } from "@playwright/test";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { t } from "../lib/i18n/en.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { card, confirm, propose } from "./support/agent-card.js";
import { TEST_ENVIRONMENT_STORAGE } from "./support/environment.js";
import { enrollNewAdmin, signInWithTotp } from "./support/flow.js";
import { addStep, createForm, pinQuestion, waitForSaved } from "./support/forms.js";
import { waitForHydration } from "./support/hydration.js";
import { publishDraftThroughWizard } from "./support/publish.js";

/**
 * Issue #1579: a form whose draft was published stays in the assistant builder. The newest
 * version is shown, the conversation can publish it, and an edit starts a draft on its own card.
 */

test.use({ storageState: TEST_ENVIRONMENT_STORAGE });

test.describe.configure({ mode: "serial" });

const EMAIL = uniqueAdminEmail("buildernodraft");
const RUN = Date.now().toString(36);
const SEEDED_QUESTION = "q_accident_count";

let totpSecret = "";
let formId = "";
let bannerFormId = "";

function banner(page: Page) {
  return page.getByTestId("qcms-builder-nodraft");
}

async function openBuilder(page: Page, id: string = formId): Promise<void> {
  await page.goto(`/forms/${id}/build`);
  await waitForHydration(page);
}

test.beforeAll(async () => {
  await createTestAdmin(EMAIL);
});

test("publishes a form, which leaves it with no open draft", async ({ page }) => {
  test.setTimeout(300_000);
  totpSecret = await enrollNewAdmin(page, EMAIL);
  formId = await createForm(page, `e2e-nodraft-${RUN}`, "No draft");
  await addStep(page, "Start");
  await pinQuestion(page, SEEDED_QUESTION, 1);
  await waitForSaved(page);
  await publishDraftThroughWizard(page, { formId, version: 1, environment: "test" });

  bannerFormId = await createForm(page, `e2e-nodraft-banner-${RUN}`, "No draft banner");
  await addStep(page, "Start");
  await pinQuestion(page, SEEDED_QUESTION, 1);
  await waitForSaved(page);
  await publishDraftThroughWizard(page, {
    formId: bannerFormId,
    version: 1,
    environment: "test",
  });
});

test("keeps the conversation and shows version 1, with no Theme column", async ({ page }) => {
  test.setTimeout(120_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openBuilder(page);

  await expect(banner(page)).toContainText(t("builder.noDraft.banner", { version: 1 }));
  await expect(page.getByTestId("qcms-assistant-composer")).toBeVisible();
  await expect(page.getByTestId("qcms-builder-start-draft")).toHaveCount(0);
  await expect(page.getByTestId("qcms-appearance-drawer")).toHaveCount(0);
  await expect(page.getByTestId("qcms-builder-device")).toBeVisible();
});

test("publishes the newest version to production from the conversation", async ({ page }) => {
  test.setTimeout(180_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await openBuilder(page);

  await propose(page, "propose-form-release", "put version 1 into production");
  await expect(card(page)).toContainText(t("agent.card.environment.production"));
  await confirm(page, /^Done\./u);
  await expect(banner(page)).toBeVisible();
});

test("answers the first edit with a start-draft card, then opens the draft", async ({ page }) => {
  test.setTimeout(180_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await openBuilder(page);

  await propose(page, "propose-start-draft", "rename the first step");
  await expect(card(page)).toContainText(t("agent.card.form.startDraft.title", { version: "1" }));
  await expect(banner(page)).toBeVisible();
  await confirm(page, /^Done\./u);

  await expect(banner(page)).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByTestId("qcms-appearance-drawer")).toBeVisible();
  await expect(page.getByRole("button", { name: t("agent.followUp.makeChange") })).toBeVisible();
});

test("starts a draft from the banner's own button", async ({ page }) => {
  test.setTimeout(120_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await openBuilder(page, bannerFormId);

  await expect(banner(page)).toContainText(t("builder.noDraft.banner", { version: 1 }));
  await banner(page)
    .getByRole("button", { name: t("builder.newDraft.start") })
    .click();
  await expect(banner(page)).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByTestId("qcms-assistant-composer")).toBeVisible();
});
