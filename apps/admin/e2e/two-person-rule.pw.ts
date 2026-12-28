import { randomBytes } from "node:crypto";

import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { rulesNotRun } from "@roonga/qcms-e2e-support/axe";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { openDbHandle } from "../../api/e2e/support/index.js";
import { readFixtures } from "../../portal/e2e/support/fixtures.js";
import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { workerAdmin } from "./support/flow.js";
import { waitForHydration } from "./support/hydration.js";
import { chooseSource } from "./support/publish.js";

const PROPOSER = uniqueAdminEmail("twoperson-proposer");

const APPROVER = uniqueAdminEmail("twoperson-approver");

const WORKSPACE_ID = "org_default_workspace";

const FORM_ID = "frm_auto_quote";

const RUN = randomBytes(4).toString("hex");

const AGREED_URL = `https://agreed-consumer.example/qcms-hook-${RUN}`;
const WITHDRAWN_URL = `https://withdrawn-consumer.example/qcms-hook-${RUN}`;

const proposer = workerAdmin(PROPOSER);
const approver = workerAdmin(APPROVER);

let proposalId = "";

// The first test reads the switch off and expects to be able to move it, so this spec owns that
// starting state rather than inheriting whatever an earlier spec left in the shared workspace.
async function resetWorkspaceRule(): Promise<void> {
  const handle = openDbHandle(readFixtures().databaseUrl);
  try {
    await handle.query(
      `delete from control."approval_requests" where workspace_id = $1 and status = 'pending'`,
      [WORKSPACE_ID],
    );
    const updated = await handle.query(
      `update control."organization" set "requireSecondApprover" = false where id = $1`,
      [WORKSPACE_ID],
    );
    // Fail if no workspace row matched, or the reset could report success while leaving the switch enabled.
    if (updated.rows.length === 0 && (updated as { rowCount?: number }).rowCount === 0) {
      throw new Error(`the two-person reset matched no workspace for ${WORKSPACE_ID}`);
    }
  } finally {
    await handle.close();
  }
}

test.beforeAll(async () => {
  await createTestAdmin(PROPOSER);
  await createTestAdmin(APPROVER);
  await resetWorkspaceRule();
});

// Reset the shared switch even after failure: serial retries restart at the test that expects it off.
test.afterAll(async () => {
  await resetWorkspaceRule();
});

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const EXTRA_RULES = { "heading-order": { enabled: true } };

async function expectAxeClean(page: Page, state: string): Promise<void> {
  // Next streams a route's metadata, so the title can land after the screen is interactive.
  // Wait for it and say so here: axe would otherwise report a race as `document-title`.
  await expect(page, `${state} states its own browser tab`).not.toHaveTitle("");
  // Normalise scroll before axe hit-testing so the sticky bar does not transiently cover scrolled controls.
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  const results = await new AxeBuilder({ page })
    .options({ runOnly: { type: "tag", values: TAGS }, rules: EXTRA_RULES })
    .analyze();
  expect(
    rulesNotRun(results, Object.keys(EXTRA_RULES)),
    `axe did not load these rules on the ${state} state`,
  ).toEqual([]);
  expect(
    results.violations.map(
      (v) =>
        `${v.id}: ${v.help} [${v.nodes
          .map((node) => `${node.target.join(" ")} - ${node.failureSummary ?? ""}`)
          .join(" | ")}]`,
    ),
    `axe violations on the ${state} state`,
  ).toEqual([]);
}

async function expectNoHorizontalScroll(page: Page, state: string): Promise<void> {
  const previous = page.viewportSize() ?? { width: 1280, height: 720 };
  await page.setViewportSize({ width: 320, height: 720 });
  try {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );

    expect(
      overflow,
      `${state} overflows a 320px viewport by ${String(overflow)}px`,
    ).toBeLessThanOrEqual(0);
  } finally {
    await page.setViewportSize(previous);
  }
}

async function setTwoPersonSwitch(page: Page, on: boolean): Promise<void> {
  await page.goto(`/workspaces/${WORKSPACE_ID}/settings`);
  await waitForHydration(page);
  const control = twoPersonControl(page);
  if ((await control.isChecked()) === on) return;
  await twoPersonLabel(page).click();
  await expect(control).toBeChecked({ checked: on });
  await page.getByRole("button", { name: "Save settings" }).click();

  await expect(page.getByText("The change is in the access audit", { exact: false })).toBeVisible();
}

async function clearPendingRequests(): Promise<void> {
  const handle = openDbHandle(readFixtures().databaseUrl);
  try {
    await handle.query(
      `delete from control."approval_requests" where workspace_id = $1 and status = 'pending'`,
      [WORKSPACE_ID],
    );
  } finally {
    await handle.close();
  }
}

function twoPersonControl(page: Page) {
  return page.getByRole("checkbox", {
    name: "Second approval in production",
    exact: true,
  });
}

// React Aria hides the checkbox input, so a click has to land on its own label; reaching that label
// through the control keeps another screen's wording from making the text ambiguous.
function twoPersonLabel(page: Page) {
  return twoPersonControl(page).locator("xpath=ancestor::label[1]");
}

function pendingPanel(page: Page) {
  return page.getByTestId("qcms-endpoint-proposals");
}

function endpointRowFor(page: Page, url: string) {
  return page.getByTestId("qcms-webhooks-table").locator("tr").filter({ hasText: url });
}

function pendingRow(page: Page) {
  return pendingPanel(page).locator(`tr[data-proposal="${proposalId}"]`);
}

test("the sign-in screen is served before anything types into it", async ({ page }) => {
  test.setTimeout(300_000);
  // Warm and hydrate sign-in before typing so dev-server compilation cannot replace the next test's document.
  await page.goto("/sign-in");
  await waitForHydration(page);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
});

// Turning the switch off is held for another administrator's approval, so it is cleared here
// the way the cleanup does; the held request's screen is the Settings task's.
async function clearTwoPersonSwitch(): Promise<void> {
  const handle = openDbHandle(readFixtures().databaseUrl);
  try {
    await handle.query(
      `update control."organization" set "requireSecondApprover" = false where id = $1`,
      [WORKSPACE_ID],
    );
  } finally {
    await handle.close();
  }
}

test.describe("with Second approval on", () => {
  test.describe.configure({ mode: "serial" });

  test("the switch is off by default, and an owner turns it on through the panel", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await proposer.signIn(page);

    await page.goto(`/workspaces/${WORKSPACE_ID}/settings`);

    await expect(twoPersonControl(page)).not.toBeChecked();

    await setTwoPersonSwitch(page, true);

    await page.reload();
    await expect(twoPersonControl(page)).toBeChecked();
  });

  test("a prod endpoint change is stored waiting, and nothing is live", async ({ page }) => {
    test.setTimeout(300_000);
    await proposer.signIn(page);
    await page.goto(`/operations/forms/${FORM_ID}/webhooks`);

    await page.getByRole("button", { name: "Add webhook" }).click();
    const dialog = page.getByTestId("qcms-webhook-url-dialog");
    await dialog.getByRole("textbox", { name: "Webhook address" }).fill(AGREED_URL);
    await dialog.getByRole("button", { name: "Save webhook" }).click();

    await expect(page.getByTestId("qcms-webhook-pending")).toContainText(
      "Nothing has changed in Production yet",
    );

    await expect(page.getByTestId("qcms-webhook-secret")).toBeVisible();
    await page.getByRole("button", { name: "I have copied it" }).click();

    await expect(pendingPanel(page)).toContainText(AGREED_URL);
    await expect(pendingPanel(page)).toContainText("Waiting for an approver");
    await expect(pendingPanel(page)).toContainText("Add this webhook");

    // Assert absence by this URL: other specs' deactivated endpoints can still occupy the shared table.
    await expect(endpointRowFor(page, AGREED_URL)).toHaveCount(0);

    proposalId =
      (await pendingPanel(page)
        .locator("tr")
        .filter({ hasText: AGREED_URL })
        .getAttribute("data-proposal")) ?? "";
    expect(proposalId, "the pending change owns a row").toMatch(/^wep_/u);

    await expectAxeClean(page, "pending endpoint change");
    await expectNoHorizontalScroll(page, "pending endpoint change");
  });

  test("the account that proposed it cannot confirm it, and is told why", async ({ page }) => {
    test.setTimeout(300_000);
    await proposer.signIn(page);
    await page.goto(`/operations/forms/${FORM_ID}/webhooks`);

    // Scope to the created proposal id so another spec's pending change cannot make Confirm ambiguous.
    await pendingRow(page).getByRole("button", { name: "Confirm" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("You cannot confirm a change you proposed yourself");

    await expect(dialog.getByTestId("qcms-proposal-environment")).toContainText("In Production");

    await expect(dialog).toContainText("A new webhook in Production starts being sent responses");

    await dialog.getByRole("button", { name: "Confirm it in Production" }).click();

    await expect(page.getByTestId("qcms-proposal-status")).toContainText(
      "You proposed this change, so you cannot confirm it",
    );

    await expect(pendingPanel(page)).toContainText("Waiting for an approver");
    await expect(endpointRowFor(page, AGREED_URL)).toHaveCount(0);
  });

  test("an Approver confirms it, and the endpoint goes live", async ({ page }) => {
    test.setTimeout(300_000);
    await approver.signIn(page);
    await page.goto(`/operations/forms/${FORM_ID}/webhooks`);

    await pendingRow(page).getByRole("button", { name: "Confirm" }).click();
    const dialog = page.getByRole("alertdialog");
    await dialog.getByRole("button", { name: "Confirm it in Production" }).click();

    await expect(pendingPanel(page)).toHaveCount(0);
    await expect(endpointRowFor(page, AGREED_URL)).toHaveCount(1);
  });

  test("either account can withdraw a waiting change, and the endpoint is untouched", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await approver.signIn(page);
    await page.goto(`/operations/forms/${FORM_ID}/webhooks`);

    const row = page
      .getByTestId("qcms-webhooks-table")
      .locator("tr")
      .filter({ hasText: AGREED_URL });
    await row.getByRole("button", { name: "Change address" }).click();
    const retarget = page.getByTestId("qcms-webhook-url-dialog");
    await retarget.getByRole("textbox", { name: "Webhook address" }).fill(WITHDRAWN_URL);
    await retarget.getByRole("button", { name: "Save the address" }).click();

    await expect(page.getByTestId("qcms-webhook-pending")).toBeVisible();
    await expect(pendingPanel(page)).toContainText(WITHDRAWN_URL);

    await expect(page.getByTestId("qcms-webhooks-table")).toContainText(AGREED_URL);

    await pendingPanel(page).getByRole("button", { name: "Withdraw" }).click();
    const dialog = page.getByRole("alertdialog");

    await expect(dialog).toContainText("stays exactly as it is");
    await dialog.getByRole("button", { name: "Withdraw" }).click();

    await expect(pendingPanel(page)).toHaveCount(0);
    await expect(page.getByTestId("qcms-webhooks-table")).toContainText(AGREED_URL);
    expect(await page.content()).not.toContain(WITHDRAWN_URL);
  });

  test("the publish wizard carries the rule's notice with the switch on", async ({ page }) => {
    test.setTimeout(300_000);
    await approver.signIn(page);
    await page.goto(`/forms/${FORM_ID}/publish`);

    await chooseSource(page, "An existing version");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    const destinations = page.getByTestId("qcms-publish-destinations");
    await expect(destinations).toBeVisible();

    // Seeded versions have no publishing account, so they must show the unknown-author refusal.
    await expect(destinations.locator('span[data-code="APPROVER_UNKNOWN_AUTHOR"]')).toContainText(
      "does not record who created it",
    );

    await expect(
      destinations.getByRole("checkbox", { name: "Production", exact: true }),
    ).toBeDisabled();

    await expectAxeClean(page, "the publish wizard under the two-person rule");
    await expectNoHorizontalScroll(page, "the publish wizard under the two-person rule");
  });

  test("the requester's own switch-off waits for an Approver, and they cannot decide it", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await approver.signIn(page);
    await page.goto(`/workspaces/${WORKSPACE_ID}/settings`);
    await waitForHydration(page);
    await expect(twoPersonControl(page)).toBeChecked();

    await twoPersonLabel(page).click();
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByTestId("qcms-second-approval-held")).toContainText(
      "waiting for an approver",
    );
    await expect(twoPersonControl(page)).toBeChecked();
    await expect(twoPersonControl(page)).toBeDisabled();

    // Reload rather than trust the transition: the hold has to survive as stored state.
    await page.reload();
    await waitForHydration(page);
    const held = page.getByTestId("qcms-second-approval-held");
    await expect(held).toContainText("Needs an approver");
    await expect(held).toContainText("You asked for this, so somebody else decides it.");
    await expect(twoPersonControl(page)).toBeChecked();
    await expect(twoPersonControl(page)).toBeDisabled();
    await expect(page.getByRole("button", { name: "Save settings" })).toBeDisabled();
    await expect(held.getByRole("button", { name: /^Approve/u })).toHaveCount(0);

    await expectAxeClean(page, "the held switch-off");
    await expectNoHorizontalScroll(page, "the held switch-off");

    await page.goto(`/workspaces/${WORKSPACE_ID}/audit?tab=requests`);
    await waitForHydration(page);
    const requests = page.getByTestId("qcms-workspace-requests");
    await expect(requests).toContainText("1 pending");
    await expect(requests).toContainText("asked to turn Second approval off.");
    await expect(requests).toContainText("You asked for this, so somebody else decides it.");
    await expect(requests.getByRole("button", { name: /^Approve/u })).toHaveCount(0);

    await expectNoHorizontalScroll(page, "the held request on the audit screen");

    await clearPendingRequests();
  });
});

test("archiving is refused inline while the workspace still owns forms", async ({ page }) => {
  test.setTimeout(300_000);
  await approver.signIn(page);
  await page.goto(`/workspaces/${WORKSPACE_ID}/archive`);
  await waitForHydration(page);

  const blockers = page.getByTestId("qcms-archive-blockers");
  await expect(blockers).toContainText("Cannot archive yet");
  await expect(blockers).toContainText("still in this workspace");
  await expect(blockers).toContainText("closed and never-published ones included");
  await expect(page.getByRole("button", { name: /^Archive / })).toBeDisabled();
  await expect(page.getByRole("textbox", { name: /^Type / })).toBeDisabled();

  await expectAxeClean(page, "the refused archive");
  await expectNoHorizontalScroll(page, "the refused archive");
});

test("the publish wizard says nothing about the rule once the switch is off", async ({ page }) => {
  test.setTimeout(300_000);
  await approver.signIn(page);
  await clearTwoPersonSwitch();

  await page.goto(`/forms/${FORM_ID}/publish`);
  await chooseSource(page, "An existing version");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  const destinations = page.getByTestId("qcms-publish-destinations");
  await expect(destinations).toBeVisible();

  await expect(destinations.locator('span[data-code^="APPROVER_"]')).toHaveCount(0);
  // The seed already serves this version in prod; assert remaining blockers rather than requiring selectability.
  const prod = destinations.locator('div[data-environment="prod"]');
  await expect(prod.locator('span[data-testid="qcms-publish-blocker"]')).toHaveCount(1);
  await expect(prod.locator('span[data-code="ALREADY_RELEASED"]')).toBeVisible();
});
