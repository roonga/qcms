import type { Page } from "@playwright/test";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import {
  auditDelta,
  auditTally,
  cancel,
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
import { reopenSeedForm } from "./support/seed-form.js";

test.use({ storageState: TEST_ENVIRONMENT_STORAGE });

const EMAIL = uniqueAdminEmail("agentcards083settings");

const RUN = Date.now().toString(36);

const SEEDED_QUESTION = "q_accident_count";

const CHALLENGE = "Require a challenge before answering";

const admin = workerAdmin(EMAIL);
let formId = "";

test.beforeAll(async () => {
  await createTestAdmin(EMAIL);
  await reopenSeedForm();
});

test.afterAll(async () => {
  await reopenSeedForm();
});

// Leaves the panel open on the builder, where the first test goes on to propose.
async function publishedForm(page: Page): Promise<void> {
  if (formId !== "") return;
  formId = await createForm(page, `agent-settings-${RUN}`, "Agent settings");
  await addStep(page, "Start");
  await pinQuestion(page, SEEDED_QUESTION, 1);
  await waitForSaved(page);

  await openPanel(page);
  await propose(page, "propose-form-publish", "freeze this draft and put it in test");
  await confirm(page, /^Done\./u);
}

test("confirms a settings change alone, which the screen then reads back", async ({ page }) => {
  test.setTimeout(600_000);
  await admin.signIn(page);
  if (formId === "") await publishedForm(page);
  else {
    await page.goto(`/forms/${formId}`);
    await openPanel(page);
  }

  const before = await auditTally();
  await propose(page, "propose-form-settings", "require a challenge and a slower submit");
  await expectWaitingStepStates(page, "Proposed");
  await expectAxeClean(page, "proposed");

  await confirm(page, /^Done\./u);
  await expectStepChips(page, ["Done"]);
  await expectAxeClean(page, "done");

  await page.goto(`/forms/${formId}`);
  await expect(page.getByRole("checkbox", { name: CHALLENGE })).toBeChecked();

  await expect(page.getByText("Challenge required, minimum time 1500 ms")).toBeVisible();

  expect(auditDelta(before, await auditTally())).toEqual({ "form.settings": 1 });
});

test("changes nothing when the card is cancelled", async ({ page }) => {
  test.setTimeout(300_000);
  await admin.signIn(page);
  await publishedForm(page);
  await page.goto(`/forms/${formId}`);
  await openPanel(page);

  const before = await auditTally();
  await propose(page, "propose-form-settings", "require a challenge and a slower submit");
  await cancel(page);
  await expectAxeClean(page, "cancelled");

  expect(auditDelta(before, await auditTally())).toEqual({});
});

test("confirms the close and the reopen inside one plan, on the Availability screen", async ({
  page,
}) => {
  test.setTimeout(600_000);
  await admin.signIn(page);
  await publishedForm(page);
  await page.goto(`/operations/forms/${formId}/availability`);
  await openPanel(page);
  await expect(page.getByRole("button", { name: /^Close to new responses in/u })).toBeVisible();

  const before = await auditTally();
  await propose(page, "plan-intake", "close intake and reopen it");
  await expectWaitingStepStates(page, "Proposed");

  await confirm(page, /^Done\. All 2 steps ran/u);
  await expectStepChips(page, ["Done", "Done"]);
  await expectAxeClean(page, "done plan");

  await expect(page.getByRole("button", { name: /^Close to new responses in/u })).toBeVisible({
    timeout: 30_000,
  });
  expect(auditDelta(before, await auditTally())).toEqual({
    "form.close": 1,
    "form.reopen": 1,
  });
});
