import { expect, test } from "../../portal/e2e/support/gates.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import {
  auditDelta,
  auditTally,
  cancel,
  card,
  cardChip,
  confirm,
  confirmButton,
  expectAxeClean,
  expectStepChips,
  expectWaitingStepStates,
  openPanel,
  propose,
} from "./support/agent-card.js";
import { pinProposalClock, runOutProposalWindow } from "./support/agent.js";
import { enrollNewAdmin, fillStable, workerAdmin } from "./support/flow.js";
import { waitForHydration } from "./support/hydration.js";
import { reopenSeedForm, SEED_FORM_ID } from "./support/seed-form.js";

// This relies on workers: 1 and fullyParallel: false.

const EMAIL = uniqueAdminEmail("agentcards083forms");
const SITE_EMAIL = uniqueAdminEmail("agentcards083formssite");

const FORM_ID = SEED_FORM_ID;

const AVAILABILITY = `/operations/forms/${FORM_ID}/availability`;

const WORKSPACE_ID = "org_default_workspace";

const admin = workerAdmin(EMAIL);

test.beforeAll(async () => {
  await createTestAdmin(EMAIL);
  await createTestAdmin(SITE_EMAIL, { siteAdministrator: true });
  await reopenSeedForm();
});

test.afterAll(async () => {
  await reopenSeedForm();
});

test.describe("one close and reopen, then its audit", () => {
  test.describe.configure({ mode: "serial" });

  test("confirms a close and a reopen on the Availability screen, changing the screen and recording each act", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await admin.signIn(page);
    await page.goto(AVAILABILITY);
    await openPanel(page);

    const before = await auditTally();
    await propose(page, "propose-form-close", "close intake in this environment");

    await expectWaitingStepStates(page, "Proposed");
    await expectAxeClean(page, "proposed");

    await confirm(page, /^Done\./u);
    await expectStepChips(page, ["Done"]);
    await expectAxeClean(page, "done");
    await expect(page.getByRole("button", { name: /^Reopen in/u })).toBeVisible();

    await propose(page, "propose-form-reopen", "reopen it");
    await confirm(page, /^Done\./u);
    await expect(page.getByRole("button", { name: /^Close to new responses in/u })).toBeVisible();

    expect(auditDelta(before, await auditTally())).toEqual({ "form.close": 1, "form.reopen": 1 });
  });

  test("sends nothing when the card is cancelled", async ({ page }) => {
    test.setTimeout(300_000);
    await admin.signIn(page);
    await page.goto(AVAILABILITY);
    await openPanel(page);

    const before = await auditTally();
    await propose(page, "propose-form-close", "close intake in this environment");
    await cancel(page);
    await expectAxeClean(page, "cancelled");

    expect(auditDelta(before, await auditTally())).toEqual({});

    await expect(page.getByRole("button", { name: /^Close to new responses in/u })).toBeVisible();
  });

  test("lists each confirmed act in the workspace's assistant audit", async ({ page }) => {
    test.setTimeout(300_000);
    await admin.signIn(page);
    await page.goto(`/workspaces/${WORKSPACE_ID}/assistant-actions`);
    await waitForHydration(page);

    const table = page.getByRole("table", { name: /assistant/iu });
    // The whole workspace shares this page, so read the rows this run's own account confirmed
    // rather than whichever rows the page happens to open on.
    const mine = table.getByRole("row").filter({ hasText: EMAIL });
    await expect(mine.filter({ hasText: "Closed a form to new responses" })).toHaveCount(1);
    await expect(mine.filter({ hasText: "Reopened a form" })).toHaveCount(1);
    await expect(table).not.toContainText("form.close");
  });
});

const READ_LABELS: readonly { readonly path: string; readonly labels: readonly string[] }[] = [
  {
    path: `/forms/${FORM_ID}`,
    labels: [
      "Searching the question library",
      "Drafting questions",
      "Drafting the form",
      "Checking the draft",
    ],
  },
  { path: `/operations/forms/${FORM_ID}/links`, labels: ["Counting the links"] },
  {
    path: `/operations/forms/${FORM_ID}/responses`,
    labels: ["Listing the responses", "Counting the responses"],
  },
  { path: `/operations/forms/${FORM_ID}/webhooks`, labels: ["Checking the deliveries"] },
  { path: `/forms/${FORM_ID}/versions`, labels: ["Comparing two versions"] },
  { path: "/forms", labels: ["Searching the forms"] },
  { path: "/webhooks", labels: ["Counting the failed deliveries"] },
  { path: "/questions", labels: ["Searching the question library"] },
];

test("names every read tool it called in the timeline", async ({ page }) => {
  test.setTimeout(600_000);
  await enrollNewAdmin(page, SITE_EMAIL);

  for (const screen of READ_LABELS) {
    await page.goto(screen.path);
    await openPanel(page);
    await fillStable(
      page.getByTestId("qcms-assistant-composer"),
      "#qcms-fake:read-all read everything you can see here",
    );
    await page.getByTestId("qcms-assistant-send").locator("button").click();
    const turns = page.getByTestId("qcms-assistant-turns");
    await expect(turns).toContainText("I have read everything this screen offers.", {
      timeout: 120_000,
    });
    for (const label of screen.labels) {
      await expect(turns, `${screen.path} did not name ${label}`).toContainText(label);
    }
    await expect(turns).not.toContainText("Working on your request");
  }
});

test("ticks a waiting card into Expired once its window runs out", async ({ page }) => {
  test.setTimeout(300_000);
  await pinProposalClock(page);
  await admin.signIn(page);
  await page.goto(AVAILABILITY);
  await openPanel(page);

  const before = await auditTally();
  await propose(page, "propose-form-close", "close intake in this environment");
  await runOutProposalWindow(page);

  await expect(cardChip(page)).toHaveText("Expired");
  await expect(card(page)).toContainText("This card expired - ask again");
  await expect(confirmButton(page)).toBeDisabled();
  await expectAxeClean(page, "expired");
  expect(auditDelta(before, await auditTally())).toEqual({});
});
