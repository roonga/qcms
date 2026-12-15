import type { Locator, Page } from "@playwright/test";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { expectAxeClean } from "./support/agent-card.js";
import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { enrollNewAdmin, signInWithTotp } from "./support/flow.js";
import { chooseOption, openRail } from "./support/forms.js";
import { waitForHydration } from "./support/hydration.js";
import { suspendHold } from "./support/membership.js";

test.describe.configure({ mode: "serial" });

const EMAIL = uniqueAdminEmail("membership069");

const MEMBER = uniqueAdminEmail("membership069member");

const WORKSPACE_ID = "org_default_workspace";

/** A group name is unique within its workspace, so each run names its own. */
const RUN = Date.now().toString(36);
const GROUP_NAME = `Response viewers ${RUN}`;
const RENAMED = `Response readers ${RUN}`;

let totpSecret = "";
let memberSecret = "";

test.beforeAll(async () => {
  await createTestAdmin(EMAIL, { siteAdministrator: true });
  await createTestAdmin(MEMBER, { grants: ["forms.viewer"], owner: false });
});

// React Aria hides the checkbox input, so each tick is a click on its label.
async function tick(scope: Locator, label: string, on: boolean): Promise<void> {
  await scope.getByText(label, { exact: true }).click();
  await expect(scope.getByRole("checkbox", { name: label, exact: true })).toBeChecked({
    checked: on,
  });
}

/** The environment set is a multi-select: its menu holds the choices and stays open across them. */
async function chooseEnvironment(page: Page, scope: Locator, name: string): Promise<void> {
  await scope.getByRole("button", { name: /^(?:Environments:|Choose environments)/u }).click();
  await page.getByRole("menuitemcheckbox", { name, exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(scope.getByTestId("qcms-environment-chips")).toContainText(name);
}

test("the membership area is reachable from the shell's navigation", async ({ page }) => {
  totpSecret = await enrollNewAdmin(page, EMAIL);

  // One workspace, so the area names itself in the singular.
  await page
    .getByRole("navigation", { name: "Primary" })
    .getByRole("link", { name: "Workspace", exact: true })
    .click();
  await expect(page).toHaveURL(/\/workspaces\/[^/]+\/members$/);

  await page.getByTestId("account-menu").getByRole("button").click();
  await page.getByRole("menuitem", { name: "My access" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Your own access" })).toBeVisible();
  await expect(page.getByText("You are a Site administrator", { exact: false })).toBeVisible();

  await expect(
    page.getByText("The role grants no response read, export or erasure anywhere", {
      exact: false,
    }),
  ).toBeVisible();
});

test("a workspace's old address lands on its first section, and each section is its own screen", async ({
  page,
}) => {
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.goto(`/workspaces/${WORKSPACE_ID}`);
  await expect(page).toHaveURL(new RegExp(`/workspaces/${WORKSPACE_ID}/members$`));

  const rail = page.getByTestId("qcms-workspaces-rail");
  // The switcher in the top bar is the only chooser, so the rail names sections, never a
  // workspace; with one workspace there is no list to go back to either.
  await expect(rail.getByTestId("qcms-rail-context")).toHaveCount(0);
  await expect(rail.locator(`[data-rail-item="workspace:${WORKSPACE_ID}"]`)).toHaveCount(0);
  await expect(page.getByTestId("qcms-workspace-context")).toHaveCount(0);

  const sections = [
    ["members", "Members"],
    ["access-groups", "Access groups"],
    ["settings", "Settings"],
    ["audit", "Audit"],
  ] as const;
  for (const [section, heading] of sections) {
    await rail.locator(`[data-rail-item="section:${section}"]`).click();
    await expect(page).toHaveURL(new RegExp(`/workspaces/${WORKSPACE_ID}/${section}$`));
    await expect(page.locator("main#main-content h1")).toHaveText(heading);
    await expect(rail.locator(`[data-rail-item="section:${section}"]`)).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(rail.locator('[aria-current="page"]')).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 2, name: heading })).toHaveCount(0);
    await expect(page.getByTestId("qcms-mode-exit")).toHaveCount(0);
  }

  // The rail lists the area's own screens: Grant and New access group are heading-row actions.
  await expect(rail.locator('[data-rail-item="section:members:grant"]')).toHaveCount(0);
  await expect(rail.locator('[data-rail-item="section:access-groups:new"]')).toHaveCount(0);

  for (const [section, action, heading] of [
    ["members", "Grant", "Grant"],
    ["access-groups", "New access group", "New access group"],
  ] as const) {
    await rail.locator(`[data-rail-item="section:${section}"]`).click();
    await page.locator("main#main-content").getByRole("link", { name: action }).click();
    await expect(page.locator("main#main-content h1")).toHaveText(heading);
    // The section it was reached from stays the one current row.
    await expect(rail.locator(`[data-rail-item="section:${section}"]`)).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(rail.locator('[aria-current="page"]')).toHaveCount(1);
    // The creating screen names itself in the trail and the tab title, not only its section.
    await expect(
      page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("listitem").last(),
    ).toHaveText(heading);
    await expect(page).toHaveTitle(new RegExp(`^${heading}: `, "u"));
  }

  await page.goto(`/workspaces/${WORKSPACE_ID}/members?grant=1`);
  await waitForHydration(page);
  const head = page.getByTestId("qcms-grant-form").locator(".qcms-heading-row");
  await expect(head.getByRole("heading", { level: 1, name: "Grant" })).toBeVisible();
  await expect(head.locator(".qcms-heading-row__actions > *")).toHaveText(["Cancel", "Grant"]);
  const fill = (name: string) =>
    head
      .getByRole(name === "Cancel" ? "link" : "button", { name, exact: true })
      .evaluate((node) => getComputedStyle(node).backgroundColor);
  expect(await fill("Cancel")).not.toBe(await fill("Grant"));
  // The access group chooser is named by its label; React Aria's native select stays hidden.
  const grantForm = page.getByTestId("qcms-grant-form");
  await expect(
    grantForm.getByRole("button", { name: "Choose an access group Access group", exact: true }),
  ).toBeVisible();
  await expect(grantForm.getByRole("combobox")).toHaveCount(0);
});

test("the Workspace rail lists its own screens at both widths, and the create actions are in the heading row", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  const rail = page.getByTestId("qcms-workspaces-rail");

  for (const width of [375, 1025]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [section, action, heading] of [
      ["members", "Grant", "Grant"],
      ["access-groups", "New access group", "New access group"],
    ] as const) {
      await page.goto(`/workspaces/${WORKSPACE_ID}/${section}`);
      await openRail(page);
      await expect(
        rail.locator('[data-rail-item$=":grant"], [data-rail-item$=":new"]'),
        `${width}px draws no create row`,
      ).toHaveCount(0);

      await page.locator("main#main-content").getByRole("link", { name: action }).click();
      await expect(page.locator("main#main-content h1"), `${width}px opens ${heading}`).toHaveText(
        heading,
      );
      await openRail(page);
      await expect(
        rail.locator(`[data-rail-item="section:${section}"]`),
        `${width}px marks the section it came from`,
      ).toHaveAttribute("aria-current", "page");
      await expect(rail.locator('[aria-current="page"]')).toHaveCount(1);
    }
  }
  await page.setViewportSize({ width: 1280, height: 900 });
});

test("one workspace draws no switcher and keeps the name in the crumb", async ({ page }) => {
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.goto(`/workspaces/${WORKSPACE_ID}/members`);

  // Counted over the workspaces this caller may open: with one there is no choice to offer.
  await expect(page.getByTestId("qcms-workspace-switcher")).toHaveCount(0);

  const crumbs = page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("listitem");
  await expect(crumbs).toHaveCount(3);
  await expect(crumbs.nth(0)).toContainText("Workspace");
  await expect(crumbs.nth(1)).toContainText("Default workspace");
  await expect(crumbs.nth(2)).toContainText("Members");

  // The list is the only screen carrying New workspace, so a Site administrator reads it even at one.
  await page.goto("/site/workspaces");
  await waitForHydration(page);
  await expect(page).toHaveURL(/\/site\/workspaces$/u);
  await expect(
    page.locator("main#main-content").getByRole("link", { name: "New workspace" }),
  ).toBeVisible();
});

test("the environment picker appears only for a role whose acts are bound to one", async ({
  page,
}) => {
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.goto(`/workspaces/${WORKSPACE_ID}/access-groups?new=1`);
  await waitForHydration(page);

  const create = page.getByTestId("qcms-access-group-create");
  // The Preview speaks for a draft that could be saved, so the group is named first.
  await create.getByRole("textbox", { name: "Name", exact: true }).fill(`Preview ${RUN}`);

  const heading = create.locator(".qcms-heading-row__actions");
  const nameField = create.getByRole("textbox", { name: "Name", exact: true });

  await tick(create, "View forms", true);
  await tick(create, "Edit forms", true);
  await expect(create.getByTestId("qcms-group-no-environments")).toHaveText(
    "This group applies in every environment.",
  );
  await expect(
    create.getByRole("button", { name: /^(?:Environments:|Choose environments)/u }),
  ).toHaveCount(0);

  // Revealing Environments must move nothing that was already on the screen.
  const before = { heading: await heading.boundingBox(), name: await nameField.boundingBox() };
  await tick(create, "Publish forms", true);
  await expect(create.getByTestId("qcms-group-no-environments")).toHaveCount(0);
  await expect(
    create.getByRole("button", { name: "Choose environments, none chosen" }),
  ).toBeVisible();
  expect(await heading.boundingBox()).toEqual(before.heading);
  expect(await nameField.boundingBox()).toEqual(before.name);

  // The chosen names are chips, and the Preview says what the group would give.
  await chooseEnvironment(page, create, "test");
  await expect(create.getByTestId("qcms-group-preview")).toContainText(
    "People in this group will be able to: View forms; Edit forms; Publish forms in test.",
  );
  await expect(create.getByTestId("qcms-group-preview")).toContainText(
    "Nobody is in this group, so it grants nobody anything.",
  );
  await expectAxeClean(page, "new access group", "[data-testid='qcms-access-group-create']");
});

test("the two-person switch states all three of its effects", async ({ page }) => {
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.goto(`/workspaces/${WORKSPACE_ID}/settings`);

  const twoPerson = page.getByLabel("Second approval in production");
  await expect(twoPerson).toBeVisible();
  await expect(twoPerson).not.toBeChecked();

  for (const effect of [
    "A publish to production is refused for the account that froze the version",
    "a production endpoint change takes an Approver's confirmation",
    "nobody can give themselves a response role",
  ]) {
    await expect(page.getByText(effect, { exact: false })).toBeVisible();
  }
});

test("a group is created, granted by address, re-confirmed, renamed, revoked and deleted", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.goto(`/workspaces/${WORKSPACE_ID}/access-groups?new=1`);
  await waitForHydration(page);

  const create = page.getByTestId("qcms-access-group-create");
  await create.getByRole("textbox", { name: "Name", exact: true }).fill(GROUP_NAME);
  await tick(create, "View responses", true);
  // A response role names its environments, so the group cannot be saved until one is ticked.
  await create.getByRole("button", { name: "Create group" }).click();
  await expect(create.getByRole("alert")).toContainText("Choose at least one environment");
  await chooseEnvironment(page, create, "test");
  await create.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByText(`The access group ${GROUP_NAME} was created`)).toBeVisible();

  // Grant by exact address; an address that cannot be added gets the one generic answer.
  await page.goto(`/workspaces/${WORKSPACE_ID}/members?grant=1`);
  await waitForHydration(page);
  const grant = page.getByTestId("qcms-grant-form");
  await grant.getByRole("textbox", { name: "Email address" }).fill(`nobody.${RUN}@admin.test`);
  await chooseOption(grant, "Access group", `${GROUP_NAME} - View responses, in test`);
  await grant.getByRole("button", { name: "Grant", exact: true }).click();
  await expect(
    page.getByText("No active account can be added with that address", { exact: false }),
  ).toBeVisible();

  await grant.getByRole("textbox", { name: "Email address" }).fill(MEMBER);
  await expect(grant.getByTestId("qcms-access-preview")).toContainText("View responses in test");
  await grant.getByRole("button", { name: "Grant", exact: true }).click();
  await expect(page.getByText(`${MEMBER} is now in ${GROUP_NAME}.`)).toBeVisible();

  // A reset suspends the hold; the person's sheet carries the tag and the re-confirm.
  await suspendHold(WORKSPACE_ID, GROUP_NAME, MEMBER, MEMBER);
  await page.goto(`/workspaces/${WORKSPACE_ID}/members?q=${encodeURIComponent(MEMBER)}`);
  await waitForHydration(page);
  const row = page
    .getByRole("table", { name: /members/iu })
    .getByRole("row")
    .filter({
      hasText: MEMBER,
    });
  await expect(row).toContainText(GROUP_NAME);
  await expect(row).toContainText("Suspended");
  await row.getByRole("button", { name: /^Open / }).click();
  const sheet = page.getByTestId("qcms-person-sheet");
  await expect(sheet.getByTestId("qcms-access-explanation")).toBeVisible();
  const viewport = page.viewportSize();
  const box = await page.locator(".qcms-sheet").boundingBox();
  expect(Math.round((box?.x ?? 0) + (box?.width ?? 0))).toBe(viewport?.width);
  expect(box?.height).toBe(viewport?.height);
  await sheet.getByRole("button", { name: new RegExp(`^Re-confirm .* in ${GROUP_NAME}$`) }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Re-confirm", exact: true }).click();
  await expect(page.getByText(`in ${GROUP_NAME}.`, { exact: false })).toBeVisible();
  await expect(row).not.toContainText("Suspended");

  await page.goto(`/workspaces/${WORKSPACE_ID}/access-groups`);
  await waitForHydration(page);
  await page.getByRole("button", { name: `Open ${GROUP_NAME}`, exact: true }).click();
  const groupSheet = page.getByRole("dialog", { name: GROUP_NAME });
  await expect(groupSheet.getByRole("button").first()).toHaveAccessibleName("Close");
  await groupSheet.getByRole("button", { name: "Change" }).click();
  const form = page.getByTestId("qcms-group-form");
  await expect(
    form.locator(".qcms-sheet__head").getByRole("button", { name: "Save group" }),
  ).toBeVisible();
  await form.getByRole("textbox", { name: "Name", exact: true }).fill(RENAMED);
  // Renaming names no environment, so the chips still carry the set the group was saved with.
  await expect(form.getByTestId("qcms-environment-chips")).toHaveText("test");
  await form.getByRole("button", { name: "Save group" }).click();
  await expect(page.getByText(`Saved ${RENAMED}.`)).toBeVisible();
  const renamed = page.locator(`[data-group-name="${RENAMED}"]`);
  await expect(renamed).toContainText("test");
  await expect(renamed).not.toContainText("prod");

  await page.getByRole("button", { name: `Open ${RENAMED}`, exact: true }).click();
  await page
    .getByTestId("qcms-group-sheet")
    .getByRole("button", { name: `Revoke this access group from ${MEMBER}` })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: `Revoke ${RENAMED}` })
    .click();
  await expect(renamed.getByTestId("qcms-group-people")).toHaveText("0");

  // A revoke leaves the group's sheet open, because the group is still its subject.
  await expect(
    page.getByRole("dialog", { name: RENAMED }).getByRole("button", { name: "Delete group" }),
  ).toHaveCount(0);
  await page
    .getByRole("dialog", { name: RENAMED })
    .getByRole("button", { name: `More actions for ${RENAMED}` })
    .click();
  await page.getByRole("menuitem", { name: "Delete group" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: `Delete ${RENAMED}` })
    .click();
  await expect(page.getByText("The group and every grant it carried were removed")).toBeVisible();
  await expect(renamed).toHaveCount(0);
});

test("Re-confirm is never offered on your own suspended membership", async ({ page }) => {
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.goto(`/workspaces/${WORKSPACE_ID}/access-groups?new=1`);
  await waitForHydration(page);
  const own = `Own hold ${RUN}`;
  const create = page.getByTestId("qcms-access-group-create");
  await create.getByRole("textbox", { name: "Name", exact: true }).fill(own);
  await tick(create, "View responses", true);
  await chooseEnvironment(page, create, "test");
  await create.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByText(`The access group ${own} was created`)).toBeVisible();

  await page.goto(`/workspaces/${WORKSPACE_ID}/members?grant=1`);
  await waitForHydration(page);
  const grant = page.getByTestId("qcms-grant-form");
  await grant.getByRole("textbox", { name: "Email address" }).fill(EMAIL);
  await chooseOption(grant, "Access group", `${own} - View responses, in test`);
  await grant.getByRole("button", { name: "Grant", exact: true }).click();
  await expect(page.getByText(`${EMAIL} is now in ${own}.`)).toBeVisible();

  await suspendHold(WORKSPACE_ID, own, EMAIL, MEMBER);
  await page.goto(`/workspaces/${WORKSPACE_ID}/access-groups`);
  await waitForHydration(page);
  await page.getByRole("button", { name: `Open ${own}`, exact: true }).click();
  const sheet = page.getByTestId("qcms-group-sheet");
  await expect(sheet.getByTestId("qcms-suspended-tag")).toBeVisible();
  await expect(sheet.getByRole("button", { name: /^Re-confirm/u })).toHaveCount(0);
  await expect(sheet).toContainText("You cannot re-confirm your own membership.");

  await page
    .getByRole("dialog", { name: own })
    .getByRole("button", { name: `More actions for ${own}` })
    .click();
  await page.getByRole("menuitem", { name: "Delete group" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: `Delete ${own}` })
    .click();
  await expect(page.locator(`[data-group-name="${own}"]`)).toHaveCount(0);
});

test("a suspension names its act, and its performer is refused while another could", async ({
  page,
}) => {
  await signInWithTotp(page, EMAIL, totpSecret);
  const held = `Reactivated hold ${RUN}`;
  await page.goto(`/workspaces/${WORKSPACE_ID}/access-groups?new=1`);
  await waitForHydration(page);
  const create = page.getByTestId("qcms-access-group-create");
  await create.getByRole("textbox", { name: "Name", exact: true }).fill(held);
  await tick(create, "View responses", true);
  await chooseEnvironment(page, create, "test");
  await create.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByText(`The access group ${held} was created`)).toBeVisible();

  await page.goto(`/workspaces/${WORKSPACE_ID}/members?grant=1`);
  await waitForHydration(page);
  const grant = page.getByTestId("qcms-grant-form");
  await grant.getByRole("textbox", { name: "Email address" }).fill(MEMBER);
  await chooseOption(grant, "Access group", `${held} - View responses, in test`);
  await grant.getByRole("button", { name: "Grant", exact: true }).click();
  await expect(page.getByText(`${MEMBER} is now in ${held}.`)).toBeVisible();

  // The signed-in administrator performed the reactivation, so the control is refused to them.
  await suspendHold(WORKSPACE_ID, held, MEMBER, EMAIL, "reactivated");

  await page.goto(`/workspaces/${WORKSPACE_ID}/members?q=${encodeURIComponent(MEMBER)}`);
  await waitForHydration(page);
  await page
    .getByRole("table", { name: /members/iu })
    .getByRole("row")
    .filter({ hasText: MEMBER })
    .getByRole("button", { name: /^Open / })
    .click();
  const sheet = page.getByTestId("qcms-person-sheet");
  await expect(sheet.getByTestId("qcms-hold-suspended-reason")).toHaveText("After a reactivation");
  await expect(sheet.getByTestId("qcms-hold-reconfirm-blocked")).toContainText(
    "another administrator re-confirms its memberships",
  );
  await expect(
    sheet.getByRole("button", { name: new RegExp(`^Re-confirm .* in ${held}$`, "u") }),
  ).toBeDisabled();

  await page.goto(`/workspaces/${WORKSPACE_ID}/access-groups`);
  await waitForHydration(page);
  await page.getByRole("button", { name: `Open ${held}`, exact: true }).click();
  const groupSheet = page.getByTestId("qcms-group-sheet");
  await expect(groupSheet.getByTestId("qcms-holder-suspended-reason")).toHaveText(
    "After a reactivation",
  );
  await expect(
    groupSheet.getByRole("button", { name: new RegExp(`^Re-confirm .* in ${held}$`, "u") }),
  ).toBeDisabled();

  await page
    .getByRole("dialog", { name: held })
    .getByRole("button", { name: `More actions for ${held}` })
    .click();
  await page.getByRole("menuitem", { name: "Delete group" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: `Delete ${held}` })
    .click();
  await expect(page.locator(`[data-group-name="${held}"]`)).toHaveCount(0);
});

test("a person who administers nothing is shown the denied recovery, not the lists", async ({
  page,
}) => {
  memberSecret = await enrollNewAdmin(page, MEMBER);
  expect(memberSecret).not.toBe("");
  for (const section of ["members", "access-groups"]) {
    await page.goto(`/workspaces/${WORKSPACE_ID}/${section}`);
    await expect(page.getByTestId("qcms-denied-recovery")).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
  }
});
