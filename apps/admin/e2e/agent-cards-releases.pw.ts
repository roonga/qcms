import type { Page } from "@playwright/test";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { t } from "../lib/i18n/index.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import {
  auditDelta,
  auditTally,
  cancel,
  card,
  confirm,
  expectAxeClean,
  expectStepChips,
  expectWaitingStepStates,
  openPanel,
  propose,
} from "./support/agent-card.js";
import { TEST_ENVIRONMENT_STORAGE } from "./support/environment.js";
import { workerAdmin } from "./support/flow.js";
import { addStep, createForm, pinQuestion, waitForSaved } from "./support/forms.js";

test.use({ storageState: TEST_ENVIRONMENT_STORAGE });

const EMAIL = uniqueAdminEmail("agentcards083releases");

const RUN = Date.now().toString(36);

const SEEDED_QUESTION = "q_accident_count";

const admin = workerAdmin(EMAIL);

let aloneFormId = "";
let planFormId = "";

test.beforeAll(async () => {
  await createTestAdmin(EMAIL);
});

async function buildPublishableForm(page: Page, slug: string): Promise<string> {
  const formId = await createForm(page, slug, "Agent releases");
  await addStep(page, "Start");
  await pinQuestion(page, SEEDED_QUESTION, 1);
  await waitForSaved(page);
  return formId;
}

async function expectServing(
  page: Page,
  formId: string,
  serving: Readonly<Record<string, string>>,
): Promise<void> {
  await page.goto(`/forms/${formId}/versions`);
  const now = page.getByTestId("qcms-released-now");
  for (const [environment, text] of Object.entries(serving)) {
    await expect(now.locator(`tr[data-environment="${environment}"]`)).toContainText(text, {
      timeout: 30_000,
    });
  }
}

test.describe("one form, published then left alone", () => {
  test.describe.configure({ mode: "serial" });

  test("confirms a publish and then a promotion, each changing what the screen serves", async ({
    page,
  }) => {
    test.setTimeout(600_000);
    await admin.signIn(page);
    aloneFormId = await buildPublishableForm(page, `agent-rel-${RUN}`);

    await openPanel(page);
    const before = await auditTally();
    await propose(page, "propose-form-publish", "freeze this draft and put it in test");
    await expectWaitingStepStates(page, "Proposed");
    await expectAxeClean(page, "proposed");

    await confirm(page, /^Done\./u);
    await expectStepChips(page, ["Done"]);
    await expectAxeClean(page, "done");

    await expectServing(page, aloneFormId, { test: "v1", prod: "None" });

    await page.goto(`/forms/${aloneFormId}/publish`);
    await openPanel(page);
    await propose(page, "propose-form-release", "promote that version to production");

    await expect(card(page)).toContainText(t("agent.card.environment.production"));
    await confirm(page, /^Done\./u);

    await expectServing(page, aloneFormId, { test: "v1", prod: "v1" });
    expect(auditDelta(before, await auditTally())).toEqual({
      "form.publish": 1,
      "form.release": 1,
    });
  });

  test("freezes nothing when the card is cancelled", async ({ page }) => {
    test.setTimeout(300_000);
    await admin.signIn(page);
    await page.goto(`/forms/${aloneFormId}/publish`);
    await openPanel(page);

    const before = await auditTally();
    await propose(page, "propose-form-publish", "freeze this draft and put it in test");
    await cancel(page);
    await expectAxeClean(page, "cancelled");

    expect(auditDelta(before, await auditTally())).toEqual({});

    await expectServing(page, aloneFormId, { test: "v1", prod: "v1" });
  });
});

test("confirms a publish and a promotion inside one plan, the second step using the first's version", async ({
  page,
}) => {
  test.setTimeout(600_000);
  await admin.signIn(page);
  planFormId = await buildPublishableForm(page, `agent-rel-plan-${RUN}`);

  await page.goto(`/forms/${planFormId}/publish`);
  await openPanel(page);

  const before = await auditTally();
  await propose(page, "plan-releases", "freeze this and promote it to production");
  await expectWaitingStepStates(page, "Proposed");

  await expect(card(page)).toContainText("step 1's version");

  await confirm(page, /^Done\. All 2 steps ran/u);
  await expectStepChips(page, ["Done", "Done"]);
  await expectAxeClean(page, "done plan");

  await expectServing(page, planFormId, { test: "v1", prod: "v1" });
  expect(auditDelta(before, await auditTally())).toEqual({
    "form.publish": 1,
    "form.release": 1,
  });
});
