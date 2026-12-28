import type { Locator, Page } from "@playwright/test";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { openDbHandle } from "../../api/e2e/support/index.js";
import { readFixtures } from "../../portal/e2e/support/fixtures.js";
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
import { workerAdmin } from "./support/flow.js";
import { waitForHydration } from "./support/hydration.js";
import { t } from "../lib/i18n/index.js";

// Use an existing second account: the two-person rule can refuse a responses self-grant.
// The fake may fall back to the first visible member when facts reach their row limit.
// Turning the switch off is held for a second administrator, so the reset clears that hold too.

const EMAIL = uniqueAdminEmail("agentcards083workspace");

const SUBJECT = uniqueAdminEmail("agentcards083subject");

const WORKSPACE_ID = "org_default_workspace";

const RUN = Date.now().toString(36);

// Group names are unique within the workspace; each block needs its own label.
const ALONE = `${RUN}a`;
const PLANNED = `${RUN}p`;
const CANCELLED = `${RUN}c`;

const admin = workerAdmin(EMAIL);

test.beforeAll(async () => {
  await createTestAdmin(EMAIL);
  await createTestAdmin(SUBJECT);
});

// A hold left pending disables the switch on every later spec's Settings screen.
async function resetSecondApproval(): Promise<void> {
  const handle = openDbHandle(readFixtures().databaseUrl);
  try {
    await handle.query(
      `delete from control."approval_requests" where workspace_id = $1 and status = 'pending'`,
      [WORKSPACE_ID],
    );
    await handle.query(
      `update control."organization" set "requireSecondApprover" = false where id = $1`,
      [WORKSPACE_ID],
    );
  } finally {
    await handle.close();
  }
}

test.afterAll(async () => {
  await resetSecondApproval();
});

function naming(label: string): string {
  return `#qcms-fake-new:${label} #qcms-fake-who:${SUBJECT}`;
}

function groups(page: Page): Locator {
  return page.getByRole("region", { name: "Access groups" });
}

function members(page: Page): Locator {
  return page.getByRole("table", { name: /members/iu });
}

async function grantedHolder(page: Page, label: string): Promise<string> {
  await groupRow(page, label)
    .getByRole("button", { name: /^Open / })
    .click();
  const holder = page.getByTestId("qcms-group-sheet").locator("[data-holder]").first();
  await expect(holder, "the grant should have left one holder on the group").toBeVisible();
  const address = (await holder.getAttribute("data-holder")) ?? "";
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("qcms-group-sheet")).toHaveCount(0);
  return address;
}

function peopleIn(page: Page, label: string): Locator {
  return groupRow(page, label).getByTestId("qcms-group-people");
}

// Scope to this group: new accounts also hold standing workspace groups independently of these
// grants. The run's label is what the proposal names the group by, whatever else the name carries.
function groupRow(page: Page, label: string): Locator {
  return groups(page).locator(`[data-group-name*="${label}"]`).first();
}

function twoPerson(page: Page): Locator {
  return page.getByRole("checkbox", { name: "Second approval in production" });
}

async function openWorkspace(
  page: Page,
  section: "members" | "access-groups" | "settings" = "access-groups",
): Promise<void> {
  await page.goto(`/workspaces/${WORKSPACE_ID}/${section}`);
  await waitForHydration(page);
  await openPanel(page);
}

test("confirms all six kinds one card at a time, each read back by its own panel", async ({
  page,
}) => {
  test.setTimeout(900_000);
  await admin.signIn(page);
  await openWorkspace(page);

  const before = await auditTally();
  await propose(page, "propose-access-group-create", `add a viewer group ${naming(ALONE)}`);
  await expectWaitingStepStates(page, "Proposed");
  await expectAxeClean(page, "proposed");
  await confirm(page, /^Done\./u);
  await expectStepChips(page, ["Done"]);
  await expectAxeClean(page, "done");
  await expect(peopleIn(page, ALONE)).toHaveText("0", { timeout: 30_000 });

  await propose(page, "propose-access-grant", `give it to that account ${naming(ALONE)}`);
  await confirm(page, /^Done\./u);
  await expect(peopleIn(page, ALONE)).toHaveText("1", { timeout: 30_000 });

  const holder = await grantedHolder(page, ALONE);
  await openWorkspace(page, "members");
  await propose(page, "propose-member-role", `make that account an owner ${naming(ALONE)}`);
  const toOwner = ((await card(page).textContent()) ?? "").includes("to forms.owner");
  await confirm(page, /^Done\./u);
  await expect(
    members(page).getByRole("row").filter({ hasText: holder }).getByRole("cell").nth(1),
  ).toHaveText(toOwner ? "Yes" : "No", { timeout: 30_000 });

  await openWorkspace(page);
  await propose(page, "propose-access-revoke", `take the group back again ${naming(ALONE)}`);
  await confirm(page, /^Done\./u);
  await expect(peopleIn(page, ALONE)).toHaveText("0", { timeout: 30_000 });

  await propose(page, "propose-access-group-remove", `remove that group ${naming(ALONE)}`);
  await confirm(page, /^Done\./u);
  await expect(groupRow(page, ALONE)).toHaveCount(0, { timeout: 30_000 });

  expect(auditDelta(before, await auditTally())).toEqual({
    "access.groupCreate": 1,
    "access.grant": 1,
    "member.role": 1,
    "access.revoke": 1,
    "access.groupRemove": 1,
  });
});

test("creates no group when the card is cancelled", async ({ page }) => {
  test.setTimeout(300_000);
  await admin.signIn(page);
  await openWorkspace(page);

  const before = await auditTally();
  await propose(page, "propose-access-group-create", `add a viewer group ${naming(CANCELLED)}`);
  await cancel(page);
  await expectAxeClean(page, "cancelled");

  expect(auditDelta(before, await auditTally())).toEqual({});
  await expect(groups(page)).not.toContainText(CANCELLED);
});

test.describe("one plan, then its audit", () => {
  test.describe.configure({ mode: "serial" });

  test("confirms a group's whole life inside one plan, each step naming what the first made", async ({
    page,
  }) => {
    test.setTimeout(600_000);
    await admin.signIn(page);
    await openWorkspace(page);

    const before = await auditTally();
    await propose(page, "plan-workspace", `set a group up and take it down ${naming(PLANNED)}`);
    await expectWaitingStepStates(page, "Proposed");

    // The group does not exist yet, so the later steps read it by the name step 1 gives it.
    const planned = page.locator(".qcms-acard");
    await expect(planned).toContainText(`Remove the access group Response viewers ${PLANNED}`);
    await expect(planned).not.toContainText("the access group this access group");

    await confirm(page, /^Done\. All 4 steps ran/u);
    await expectStepChips(page, ["Done", "Done", "Done", "Done"]);
    await expectAxeClean(page, "done plan");
    await expect(groupRow(page, PLANNED)).toHaveCount(0, { timeout: 30_000 });

    expect(auditDelta(before, await auditTally())).toEqual({
      "access.groupCreate": 1,
      "access.grant": 1,
      "access.revoke": 1,
      "access.groupRemove": 1,
    });
  });

  test("Assistant actions reads that plan back in words, grouped and in order", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await admin.signIn(page);
    await page.goto(`/workspaces/${WORKSPACE_ID}/assistant-actions`);

    await expect(
      page.getByText("confirmed by a person and then succeeded", { exact: false }),
    ).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Step" })).toHaveCount(0);

    const table = page.getByRole("table", { name: /assistant/iu });
    // The four steps ran as one plan, so one row group holds them under one heading. Every
    // assertion below reads that group, not whichever of the workspace's rows share the page.
    const plan = table.locator("tbody").filter({
      hasText: `Plan of 4 steps, confirmed by ${EMAIL}`,
    });
    await expect(plan).toHaveCount(1);
    await expect(plan.getByTestId("qcms-agent-audit-plan")).toHaveCount(1);

    for (const act of [
      "Created an access group",
      "Granted an access group",
      "Revoked an access group",
      "Removed an access group",
    ]) {
      await expect(plan.getByRole("row").filter({ hasText: act })).toHaveCount(1);
    }
    await expect(plan).toContainText("Access groups");
    // A group this workspace no longer holds still reads as the group it was.
    await expect(plan).toContainText("Access group:");
    await expect(plan).toContainText("Removed since");
    await expect(table).not.toContainText(/\b(tm|frm|q)_[a-z0-9]/u);
    await expect(table).not.toContainText("access.groupCreate");
    await expect(table).not.toContainText("/workspaces/[workspaceId]/access-groups");
  });
});

test("confirms the second-approver switch on its own screen", async ({ page }) => {
  test.setTimeout(600_000);
  await admin.signIn(page);
  await openWorkspace(page, "settings");

  await expect(twoPerson(page)).not.toBeChecked();

  const before = await auditTally();
  await propose(page, "propose-workspace-settings", `turn it on ${naming(ALONE)}`);
  await confirm(page, /^Done\./u);
  await openWorkspace(page, "settings");
  await expect(twoPerson(page)).toBeChecked();

  expect(auditDelta(before, await auditTally())).toEqual({
    "workspace.settings": 1,
  });
  await resetSecondApproval();
});

// Criterion 91: turning the rule off is held for an Approver, so the card holds the plan at
// that step rather than reporting a switch that has not moved.
test("holds the card when turning the switch off waits for an Approver", async ({ page }) => {
  test.setTimeout(600_000);
  await admin.signIn(page);
  await openWorkspace(page, "settings");

  const before = await auditTally();
  await propose(page, "propose-workspace-settings", `turn it on ${naming(ALONE)}`);
  await confirm(page, /^Done\./u);
  await openWorkspace(page, "settings");
  await expect(twoPerson(page)).toBeChecked();

  await propose(page, "propose-workspace-settings", `turn it off again ${naming(ALONE)}`);
  await confirmButton(page).click();

  await expect(cardChip(page)).toHaveText("Pending approval", { timeout: 60_000 });
  await expectStepChips(page, ["Pending approval"]);
  await expect(card(page).locator(".qcms-acard__result")).toHaveText(
    /^Held at step 1 for an approver\./u,
  );
  await expect(card(page)).toContainText(t("agent.card.note.heldForApprover"));
  await expectAxeClean(page, "held for an approver");

  // The request is stored and the switch is untouched, so the screen still reads as on.
  await openWorkspace(page, "settings");
  await expect(twoPerson(page)).toBeChecked();

  expect(auditDelta(before, await auditTally())).toEqual({ "workspace.settings": 2 });
  await resetSecondApproval();
});
