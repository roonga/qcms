import type { Locator, Page } from "@playwright/test";

import { expect, test } from "../../portal/e2e/support/gates.js";
import { API_BASE_URL, FIXED_INTERNAL_TOKEN } from "../../portal/e2e/support/harness-config.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { enrollNewAdmin, warmSignIn, workerAdmin } from "./support/flow.js";
import { chooseOption, openRail } from "./support/forms.js";
import { waitForHydration } from "./support/hydration.js";
import {
  createWorkspace,
  grantInWorkspace,
  sessionTokenOf,
  type SeededWorkspace,
} from "./support/workspaces.js";

// Named `workspace-*` so it sorts after every spec that reads the installation's workspace
// count: this one adds a workspace, and no earlier spec may meet it.

const RUN = Date.now().toString(36);

const ADMIN = uniqueAdminEmail("auditadmin");
const SECOND = uniqueAdminEmail("auditsecond");
const HOLDER = uniqueAdminEmail("auditholder");
const OTHER_HOLDER = uniqueAdminEmail("auditother");
const NON_ADMIN = uniqueAdminEmail("auditnonadmin");

const GROUP = `Audit readers ${RUN}`;

let workspace: SeededWorkspace;
const admin = workerAdmin(ADMIN);

test.beforeAll(async () => {
  await createTestAdmin(ADMIN, { name: "Audit Admin", grants: [], owner: false });
  await createTestAdmin(SECOND, { name: "Audit Second", grants: [], owner: false });
  await createTestAdmin(HOLDER, { name: "Audit Holder", grants: [], owner: false });
  await createTestAdmin(OTHER_HOLDER, { name: "Audit Other", grants: [], owner: false });
  await createTestAdmin(NON_ADMIN, { name: "Audit Reader", grants: [], owner: false });

  workspace = await createWorkspace(`Audit ${RUN}`, `audit-${RUN}`, ADMIN);
  for (const email of [ADMIN, SECOND]) {
    await grantInWorkspace(email, workspace.workspaceId, {
      grants: ["forms.viewer"],
      owner: true,
    });
  }
  await grantInWorkspace(NON_ADMIN, workspace.workspaceId, {
    grants: ["forms.viewer"],
    owner: false,
  });
});

function auditTable(page: Page): Locator {
  return page.getByRole("list", { name: /access audit/iu });
}

function auditRows(page: Page): Locator {
  return auditTable(page).getByRole("listitem");
}

function railFilters(page: Page): Locator {
  return page.getByTestId("qcms-list-filters");
}

async function openAudit(page: Page, query = ""): Promise<void> {
  await page.goto(`/workspaces/${workspace.workspaceId}/audit${query}`);
  await waitForHydration(page);
}

// React Aria hides the checkbox input, so each tick is a click on its label.
async function tick(scope: Locator, label: string): Promise<void> {
  await scope.getByText(label, { exact: true }).click();
  await expect(scope.getByRole("checkbox", { name: label, exact: true })).toBeChecked();
}

/** The environment set is a multi-select: its menu holds the choices and stays open across them. */
async function chooseEnvironment(page: Page, scope: Locator, name: string): Promise<void> {
  await scope.getByRole("button", { name: /^(?:Environments:|Choose environments)/u }).click();
  await page.getByRole("menuitemcheckbox", { name, exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(scope.getByTestId("qcms-environment-chips")).toContainText(name);
}

async function grantGroupTo(page: Page, email: string): Promise<void> {
  await page.goto(`/workspaces/${workspace.workspaceId}/members?grant=1`);
  await waitForHydration(page);
  const grant = page.getByTestId("qcms-grant-form");
  await grant.getByRole("textbox", { name: "Email address" }).fill(email);
  await chooseOption(grant, "Access group", `${GROUP} - View responses, in test`);
  await grant.getByRole("button", { name: "Grant", exact: true }).click();
  await expect(page.getByText(`${email} is now in ${GROUP}.`)).toBeVisible();
}

async function applyFilters(page: Page): Promise<void> {
  const before = page.url();
  await railFilters(page).getByRole("button", { name: "Apply" }).click();
  // Apply is a document navigation, so hydration is read on the page it lands on.
  await page.waitForURL((url) => url.toString() !== before);
  await waitForHydration(page);
}

test("the sign-in screen is served before anything types into it", async ({ page }) => {
  test.setTimeout(300_000);
  await warmSignIn(page);
});

test.describe("one access group's audit trail", () => {
  test.describe.configure({ mode: "serial" });

  test("an administrator's group and grant are written to this workspace's audit", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await admin.signIn(page);

    await page.goto(`/workspaces/${workspace.workspaceId}/access-groups?new=1`);
    await waitForHydration(page);
    const create = page.getByTestId("qcms-access-group-create");
    await create.getByRole("textbox", { name: "Name", exact: true }).fill(GROUP);
    await tick(create, "View responses");
    await chooseEnvironment(page, create, "test");
    await create.getByRole("button", { name: "Create group" }).click();
    await expect(page.getByText(`The access group ${GROUP} was created`)).toBeVisible();

    await grantGroupTo(page, HOLDER);

    await openAudit(page);
    await expect(
      auditRows(page).filter({
        hasText: `${ADMIN} created the access group ${GROUP} with View responses in test.`,
      }),
    ).toHaveCount(1);
    const granted = auditRows(page).filter({ hasText: `${ADMIN} added ${HOLDER} to ${GROUP}.` });
    await expect(granted).toHaveCount(1);
    await expect(granted.locator("strong")).toHaveText([ADMIN, HOLDER, GROUP]);
    await expect(auditTable(page)).not.toContainText("subject=");
    await expect(auditTable(page)).not.toContainText("roles=");
    await expect(auditTable(page)).not.toContainText("Owner");
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(auditTable(page)).not.toContainText(SECOND);
  });

  test("the Audit screen is one rail row with Access and Assistant tabs", async ({ page }) => {
    test.setTimeout(300_000);
    await admin.signIn(page);
    await openAudit(page);
    await expect(page.getByRole("heading", { level: 1, name: "Audit" })).toBeVisible();
    const tabs = page.getByRole("tablist", { name: "Audit" });
    await expect(tabs.getByRole("tab")).toHaveText(["Access", "Assistant", "Requests"]);
    await expect(tabs.getByRole("tab", { name: "Access" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    // Requests is a tab of this screen, not a row of the rail.
    await expect(page.getByTestId("qcms-workspace-requests")).toHaveCount(0);
    await tabs.getByRole("tab", { name: "Requests" }).click();
    await waitForHydration(page);
    await expect(page).toHaveURL(/\/audit\?tab=requests$/u);
    await expect(page.getByTestId("qcms-workspace-requests")).toBeVisible();
    await page.goBack();
    await waitForHydration(page);

    await openRail(page);
    const rail = page.getByTestId("qcms-workspaces-rail");
    await expect(rail.getByRole("link", { name: "Audit", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(rail.getByRole("link", { name: "Settings", exact: true })).toBeVisible();
    for (const gone of ["Access audit", "Assistant actions", "Workspace settings"]) {
      await expect(rail.getByRole("link", { name: gone })).toHaveCount(0);
    }

    await page.goto(`/workspaces/${workspace.workspaceId}/assistant-actions`);
    await waitForHydration(page);
    await expect(page).toHaveURL(/\/audit\?tab=assistant$/u);
    await expect(
      page.getByRole("tablist", { name: "Audit" }).getByRole("tab", { name: "Assistant" }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("qcms-assistant-audit")).toBeVisible();
    await expect(page.getByTestId("qcms-list-filters")).toHaveCount(0);
  });

  test("a second administrator's grant is written as their own act", async ({ page }) => {
    test.setTimeout(300_000);
    await enrollNewAdmin(page, SECOND);
    await grantGroupTo(page, OTHER_HOLDER);

    await openAudit(page);
    await expect(
      auditRows(page).filter({ hasText: `${SECOND} added ${OTHER_HOLDER} to ${GROUP}.` }),
    ).toHaveCount(1);
    await expect(
      auditRows(page).filter({ hasText: `${ADMIN} added ${HOLDER} to ${GROUP}.` }),
    ).toHaveCount(1);
  });

  test("the act filter narrows to one stored kind, and names an act with no rows", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await admin.signIn(page);
    await openAudit(page);
    await openRail(page);

    await chooseOption(railFilters(page), "Act", "Granted");
    await applyFilters(page);

    // The filter is the API's own vocabulary, so the address carries the stored kind.
    await expect(page).toHaveURL(/[?&]kind=grant\b/u);
    await expect(auditTable(page)).toContainText(ADMIN);
    await expect(auditTable(page)).toContainText(SECOND);
    await expect(auditTable(page)).not.toContainText("created the access group");

    await chooseOption(railFilters(page), "Act", "Exported responses");
    await applyFilters(page);
    await expect(page).toHaveURL(/[?&]kind=export\b/u);
    await expect(auditTable(page)).toHaveCount(0);
    await expect(
      page.getByText("No row in this workspace's audit matches these filters."),
    ).toBeVisible();
  });

  test("the person filter narrows to one account's acts", async ({ page }) => {
    test.setTimeout(300_000);
    await admin.signIn(page);
    await openAudit(page, "?kind=grant");
    await openRail(page);

    await chooseOption(railFilters(page), "Person", ADMIN);
    await applyFilters(page);

    await expect(page).toHaveURL(/[?&]actor=/u);
    await expect(auditTable(page)).toContainText(ADMIN);
    await expect(auditTable(page)).not.toContainText(SECOND);
    await expect(page.getByTestId("qcms-list-filters-count")).toContainText("2 active");
  });
});

test("a non-administrator is shown the denied recovery, and the route refuses them too", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await enrollNewAdmin(page, NON_ADMIN);
  await openAudit(page);
  await expect(page.getByTestId("qcms-denied-recovery")).toBeVisible();
  await expect(auditTable(page)).toHaveCount(0);

  const response = await fetch(
    `${API_BASE_URL}/admin/workspaces/${encodeURIComponent(workspace.workspaceId)}/audit`,
    {
      headers: {
        "x-qcms-internal-token": FIXED_INTERNAL_TOKEN,
        "x-qcms-admin-session": await sessionTokenOf(NON_ADMIN),
        "x-qcms-environment": "prod",
      },
    },
  );
  expect(response.status).toBe(403);
  const body = (await response.json()) as { error?: { code?: string } };
  expect(body.error?.code).toBe("FORBIDDEN");
});
