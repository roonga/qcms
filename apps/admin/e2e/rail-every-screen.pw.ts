import type { Page } from "@playwright/test";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { enrollNewAdmin, signInWithTotp } from "./support/flow.js";

test.describe.configure({ mode: "serial" });

const EMAIL = uniqueAdminEmail("raileveryscreen1117");

const SIDEBAR = 1024;

const COMPACT = 640;

const WIDE = 1440;

const FORM_ID = "frm_auto_quote";

const WORKSPACE_ID = "org_default_workspace";

let totpSecret = "";

function screens(): readonly { readonly path: string; readonly testId: string }[] {
  return [
    { path: "/questions", testId: "qcms-questions-rail" },
    // Inside one question or one form the rail holds that item's own rows.
    { path: "/questions/new", testId: "qcms-rail" },
    { path: "/forms", testId: "qcms-forms-rail" },
    { path: `/forms/${FORM_ID}`, testId: "qcms-rail" },
    { path: `/forms/${FORM_ID}/rules`, testId: "qcms-rail" },
    { path: "/me/access", testId: "qcms-account-rail" },
    { path: "/operations", testId: "qcms-operations-rail" },
    // One operational screen of a form stands for the six its own sweep walks: they carry
    // the area's rail, with the form's own screens in tabs.
    { path: `/operations/forms/${FORM_ID}/responses`, testId: "qcms-operations-rail" },
    { path: "/responses", testId: "qcms-operations-rail" },
    { path: "/responses/erasures", testId: "qcms-operations-rail" },
    { path: "/webhooks", testId: "qcms-operations-rail" },
    { path: "/workspaces", testId: "qcms-workspaces-rail" },
    { path: "/site/workspaces", testId: "qcms-site-rail" },
    { path: `/workspaces/${WORKSPACE_ID}/members`, testId: "qcms-workspaces-rail" },
    { path: "/settings", testId: "qcms-account-rail" },
  ];
}

/** New form is one short task with nothing to move between: the breadcrumb and no rail. */
function raillessScreens(): readonly string[] {
  return ["/forms/new"];
}

/** Screens that narrow no list, so neither the rail nor the column offers a filter. */
function unfilteredScreens(): readonly string[] {
  return [
    "/questions/new",
    "/forms/new",
    `/forms/${FORM_ID}`,
    `/forms/${FORM_ID}/rules`,
    "/me/access",
  ];
}

/** Each area, and the screens of it whose rails must hold the same rows. */
function areas(): readonly { readonly area: string; readonly paths: readonly string[] }[] {
  return [
    { area: "Account", paths: ["/settings", "/me/access"] },
    {
      area: "Site configuration",
      paths: [
        "/site/workspaces",
        "/site/workspaces/new",
        "/site/accounts",
        "/site/administrators",
        "/site/approval-requests",
        "/site/audit",
      ],
    },
    {
      area: "Operations",
      paths: [
        "/operations",
        "/webhooks",
        "/responses/erasures",
        `/operations/forms/${FORM_ID}/responses`,
      ],
    },
    {
      area: "One form",
      paths: [
        `/forms/${FORM_ID}`,
        `/forms/${FORM_ID}/rules`,
        `/forms/${FORM_ID}/preview`,
        `/forms/${FORM_ID}/versions`,
      ],
    },
    {
      area: "Workspace",
      paths: [
        `/workspaces/${WORKSPACE_ID}/members`,
        `/workspaces/${WORKSPACE_ID}/access-groups`,
        `/workspaces/${WORKSPACE_ID}/settings`,
        `/workspaces/${WORKSPACE_ID}/audit`,
      ],
    },
  ];
}

/** The two areas whose list filters are the rail's whole content. */
function railFilterScreens(): readonly string[] {
  return ["/questions", "/forms"];
}

/** The list screens whose filters belong in the content column. */
function filteredScreens(): readonly string[] {
  return [
    "/operations",
    "/webhooks",
    "/site/accounts",
    "/site/approval-requests",
    "/site/audit",
    `/workspaces/${WORKSPACE_ID}/members`,
    `/workspaces/${WORKSPACE_ID}/audit`,
  ];
}

async function railRows(page: Page): Promise<readonly string[]> {
  return page
    .locator("aside.qcms-rail [data-rail-item]")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-rail-item") ?? ""));
}

async function currentRows(page: Page): Promise<readonly string[]> {
  return page
    .locator('aside.qcms-rail [data-rail-item][aria-current="page"]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-rail-item") ?? ""));
}

async function columnStart(page: Page): Promise<{ readonly left: number; readonly rail: number }> {
  return page.evaluate(() => {
    const main = document.querySelector("main#main-content")?.getBoundingClientRect();
    const rail = document.querySelector("aside.qcms-rail")?.getBoundingClientRect();
    return {
      left: Math.round(main?.left ?? -1),
      rail: Math.round(rail?.width ?? 0),
    };
  });
}

test.beforeAll(async () => {
  await createTestAdmin(EMAIL, { siteAdministrator: true });
});

test("1117 gives every shell screen one rail, and the content column the same left edge at 1440", async ({
  page,
}) => {
  test.setTimeout(600_000);
  totpSecret = await enrollNewAdmin(page, EMAIL);
  await page.setViewportSize({ width: WIDE, height: 900 });

  const measured: Record<string, { readonly left: number; readonly rail: number }> = {};
  for (const screen of screens()) {
    await page.goto(screen.path);

    await expect(
      page.getByTestId(screen.testId),
      `${screen.path} renders its own rail`,
    ).toBeVisible();
    await expect
      .soft(page.locator("aside.qcms-rail"), `${screen.path} renders exactly one rail`)
      .toHaveCount(1);
    measured[screen.path] = await columnStart(page);
  }

  const edges = new Set(Object.values(measured).map((one) => one.left));
  expect(
    [...edges],
    `the content column starts at one x on every screen: ${JSON.stringify(measured)}`,
  ).toHaveLength(1);
  for (const [path, one] of Object.entries(measured)) {
    expect.soft(one.rail, `${path} gives the rail its own track`).toBeGreaterThan(200);
  }

  for (const path of raillessScreens()) {
    await page.goto(path);
    await expect
      .soft(page.locator("aside.qcms-rail"), `${path} draws no rail, so its area has no rows`)
      .toHaveCount(0);
    await expect
      .soft(page.getByTestId("qcms-breadcrumb"), `${path} keeps the way back`)
      .toBeVisible();
  }
});

test("1479 draws the same rows on every screen of an area, moving only the current mark", async ({
  page,
}) => {
  test.setTimeout(600_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.setViewportSize({ width: WIDE, height: 900 });

  for (const { area, paths } of areas()) {
    const seen: Record<string, readonly string[]> = {};
    const marks: string[] = [];
    for (const path of paths) {
      await page.goto(path);
      await expect(page.locator("aside.qcms-rail"), `${path} carries one rail`).toHaveCount(1);
      seen[path] = await railRows(page);
      const current = await currentRows(page);
      expect.soft(current.length, `${path} marks exactly one row current`).toBeLessThanOrEqual(1);
      marks.push(current[0] ?? "");
    }
    const rows = new Set(Object.values(seen).map((entry) => entry.join(",")));
    expect([...rows], `${area} draws one set of rows: ${JSON.stringify(seen)}`).toHaveLength(1);
    expect(
      marks.filter((mark) => mark === ""),
      `${area} marks a row on every screen: ${marks.join(" | ")}`,
    ).toHaveLength(0);
    // An area with one screen has one row, and the mark has nowhere else to go.
    const rowCount = Object.values(seen)[0]?.length ?? 0;
    if (rowCount > 1) {
      expect(
        new Set(marks).size,
        `${area} moves the current mark: ${marks.join(" | ")}`,
      ).toBeGreaterThan(1);
    }
  }
});

test("1492 filters Forms and Questions from the rail, and every other list from its own row", async ({
  page,
}) => {
  test.setTimeout(600_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.setViewportSize({ width: WIDE, height: 900 });

  for (const path of filteredScreens()) {
    await page.goto(path);
    const filters = page.getByTestId("qcms-list-filters");
    // Count first: a screen that streams its list holds a second, hidden copy until the swap.
    await expect(filters, `${path} has one Filters row`).toHaveCount(1);
    await expect(filters, `${path} has the Filters row`).toBeVisible();
    await expect
      .soft(
        page.locator('main#main-content [data-testid="qcms-list-filters"]'),
        `${path} puts them in the content column`,
      )
      .toHaveCount(1);
    await expect
      .soft(page.locator("aside.qcms-rail form"), `${path} leaves no form in the rail`)
      .toHaveCount(0);
    await expect.soft(filters, `${path} is a search region`).toHaveAttribute("role", "search");
    await expect.soft(filters, `${path} names the row`).toHaveAttribute("aria-label", "Filters");
  }

  for (const path of railFilterScreens()) {
    await page.goto(path);
    const filters = page.getByTestId("qcms-rail-filters");
    await expect(filters, `${path} has one rail filter form`).toHaveCount(1);
    await expect(filters, `${path} filters from the rail`).toBeVisible();
    await expect
      .soft(
        page.locator('aside.qcms-rail [data-testid="qcms-rail-filters"]'),
        `${path} puts them in the rail`,
      )
      .toHaveCount(1);
    await expect
      .soft(page.getByTestId("qcms-list-filters"), `${path} keeps no row above the list`)
      .toHaveCount(0);
    await expect.soft(filters, `${path} is a search region`).toHaveAttribute("role", "search");
    await expect.soft(filters, `${path} names the form`).toHaveAttribute("aria-label", "Filters");
    await expect
      .soft(filters.locator("h1, h2, h3, h4, h5, h6"), `${path} shows no title above the fields`)
      .toHaveCount(0);
    await expect
      .soft(page.locator("aside.qcms-rail [data-rail-item]"), `${path} keeps the rail row-less`)
      .toHaveCount(0);
  }

  for (const path of unfilteredScreens()) {
    await page.goto(path);
    await expect
      .soft(page.getByTestId("qcms-list-filters"), `${path} narrows no list, so it filters none`)
      .toHaveCount(0);
    await expect.soft(page.getByTestId("qcms-rail-filters")).toHaveCount(0);
  }
});

test("1117 applies a filter into the URL, and reloads the URL back into it", async ({ page }) => {
  test.setTimeout(300_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.setViewportSize({ width: WIDE, height: 900 });

  await page.goto("/questions");
  const filters = page.getByTestId("qcms-rail-filters");
  await filters.getByLabel("Search").fill("smoking");
  await filters.getByRole("button", { name: "Apply" }).click();

  await expect(page).toHaveURL(/[?&]q=smoking/u);
  await expect(
    page.getByTestId("qcms-rail-filters-count"),
    "and the rail states how many filters are in force",
  ).toHaveText("1 active");

  const url = page.url();
  await page.goto(url);
  await expect(page.getByTestId("qcms-rail-filters").getByLabel("Search")).toHaveValue("smoking");
  await expect(page.getByTestId("qcms-rail-filters-count")).toHaveText("1 active");

  const clear = page.getByTestId("qcms-rail-filters").getByRole("link", { name: "Clear filters" });
  await expect(clear).toHaveCount(1);
  await clear.click();
  await expect(page).not.toHaveURL(/[?&]q=/u);
  await expect(page.getByTestId("qcms-rail-filters-count")).toHaveCount(0);
});

test("1479 shuts the filter row below --bp-compact and the rail below --bp-sidebar", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await signInWithTotp(page, EMAIL, totpSecret);

  const filters = page.locator("details.qcms-list-filters__disclosure");
  const rail = page.locator("details.qcms-rail__disclosure");

  await page.setViewportSize({ width: COMPACT - 1, height: 900 });
  await page.goto("/operations?q=auto&availability=open");
  await expect(filters).toHaveAttribute("data-ready", "");
  expect(
    await filters.evaluate((element) => (element as HTMLDetailsElement).open),
    "the filter row is shut below the boundary",
  ).toBe(false);

  const summary = page.locator("summary.qcms-list-filters__summary");
  await expect(summary).toContainText("Filters");
  await expect(summary.getByTestId("qcms-list-filters-count")).toHaveText("2 active");
  await summary.click();
  await expect(page.getByTestId("qcms-list-filters").getByLabel("Search")).toHaveValue("auto");

  await page.setViewportSize({ width: COMPACT + 1, height: 900 });
  await page.goto("/operations?q=auto&availability=open");
  await expect(filters).toHaveAttribute("data-ready", "");
  expect(
    await filters.evaluate((element) => (element as HTMLDetailsElement).open),
    "and open above it",
  ).toBe(true);

  await page.setViewportSize({ width: SIDEBAR - 1, height: 900 });
  await page.goto("/questions");
  await expect(rail).toHaveAttribute("data-ready", "");
  expect(
    await rail.evaluate((element) => (element as HTMLDetailsElement).open),
    "the rail is shut below the sidebar boundary",
  ).toBe(false);
  await expect(page.locator("summary.qcms-rail__summary")).toContainText("Filters");
  await expect(page.getByTestId("qcms-rail-filters")).toBeHidden();

  await page.setViewportSize({ width: SIDEBAR, height: 900 });
  await page.goto("/questions");
  await expect(rail).toHaveAttribute("data-ready", "");
  expect(
    await rail.evaluate((element) => (element as HTMLDetailsElement).open),
    "and open at and above it",
  ).toBe(true);
  await expect(page.getByTestId("qcms-rail-filters")).toBeVisible();
  await expect(
    page.locator("summary.qcms-rail__summary"),
    "above the boundary the rail needs no name of its own",
  ).toBeHidden();
});
