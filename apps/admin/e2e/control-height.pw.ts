import type { Page } from "@playwright/test";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { enrollNewAdmin, signInWithTotp } from "./support/flow.js";
import { waitForHydration } from "./support/hydration.js";

test.describe.configure({ mode: "serial" });

const EMAIL = uniqueAdminEmail("controlheight1492");

const WIDE = 1280;

const ROOMY = 1600;

const FORM_ID = "frm_auto_quote";

const WORKSPACE_ID = "org_default_workspace";

let totpSecret = "";

/** Screens whose controls are the chrome's own, with no respondent rendering and no wrapping label. */
function screens(): readonly string[] {
  return [
    "/forms",
    "/questions",
    "/forms/new",
    "/questions/new",
    "/operations",
    `/operations/forms/${FORM_ID}/responses`,
    "/webhooks",
    "/site/accounts",
    "/site/accounts/new",
    "/site/audit",
    `/workspaces/${WORKSPACE_ID}/members`,
    `/workspaces/${WORKSPACE_ID}/audit`,
  ];
}

/** Each filter row, and the form or group that holds it. */
function rows(): readonly { readonly path: string; readonly testId: string }[] {
  return [
    { path: "/operations", testId: "qcms-list-filters" },
    { path: "/site/accounts", testId: "qcms-list-filters" },
    { path: `/workspaces/${WORKSPACE_ID}/members`, testId: "qcms-list-filters" },
    { path: `/operations/forms/${FORM_ID}/responses`, testId: "qcms-response-filters" },
  ];
}

/* Left out on purpose: the round and icon buttons, the environment chip, a row's inline act and a
   step's menu, which are their own sizes; a respondent preview, which keeps the respondent's control
   height; and anything inside a control group, whose box is the control. */
async function outliers(page: Page): Promise<readonly string[]> {
  await waitForHydration(page);
  return page.evaluate(() => {
    const EXEMPT =
      ".qcms-round, .qcms-iconbutton, .qcms-avatar, .qcms-envtrigger, .qcms-rule-action, .qcms-rail-steps__menu";
    const GROUP = '[role="group"][data-rac]';
    const counted = (node: Element): boolean => {
      const box = node.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return false;
      if (node.closest("[data-qcms-theme-scope]") !== null) return false;
      if (node.closest('[aria-hidden="true"]') !== null) return false;
      if (node.closest(EXEMPT) !== null) return false;
      if (node.tagName !== "DIV" && node.closest(GROUP) !== null) return false;
      if (node instanceof HTMLInputElement)
        return !["checkbox", "radio", "hidden", "file"].includes(node.type);
      return node.tagName !== "BUTTON" || (node.textContent ?? "").trim() !== "";
    };
    const token = Number.parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue("--admin-control-h"),
    );
    if (!Number.isFinite(token) || token <= 0) return ["the control-height token is unreadable"];
    return [...document.querySelectorAll(`input, button, ${GROUP}`)]
      .filter((node) => counted(node) && Math.round(node.getBoundingClientRect().height) !== token)
      .map(
        (node) =>
          `${node.tagName.toLowerCase()} "${(node.textContent ?? "").trim().slice(0, 20)}" is ` +
          `${String(Math.round(node.getBoundingClientRect().height))}, not ${String(token)}`,
      );
  });
}

async function filterEdges(
  page: Page,
  testId: string,
): Promise<readonly { readonly top: number; readonly bottom: number }[]> {
  await waitForHydration(page);
  return page.getByTestId(testId).evaluate((root) => {
    const GROUP = '[role="group"][data-rac]';
    return [...root.querySelectorAll(`input, button, ${GROUP}`)]
      .filter(
        (node) =>
          node.closest(".qcms-help") === null &&
          // The kit mirrors a select and a date into an offscreen native control for form submission.
          node.closest('[aria-hidden="true"]') === null &&
          !(
            node instanceof HTMLInputElement && ["checkbox", "radio", "hidden"].includes(node.type)
          ) &&
          // A group is the control; what it holds is part of that one box.
          (node.tagName === "DIV" || node.closest(GROUP) === null) &&
          node.getBoundingClientRect().height > 0,
      )
      .map((node) => {
        const box = node.getBoundingClientRect();
        return { top: Math.round(box.top), bottom: Math.round(box.bottom) };
      });
  });
}

test.beforeAll(async () => {
  await createTestAdmin(EMAIL, { siteAdministrator: true });
});

test("1492 draws every single-line control at the admin control height", async ({ page }) => {
  test.setTimeout(600_000);
  totpSecret = await enrollNewAdmin(page, EMAIL);
  await page.setViewportSize({ width: WIDE, height: 900 });

  for (const path of screens()) {
    await page.goto(path);
    expect.soft(await outliers(page), `${path} draws one control height`).toEqual([]);
  }
});

test("1492 lines a filter row's controls up on one top and one bottom", async ({ page }) => {
  test.setTimeout(600_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  // Wide enough that every row here is one line; a narrower one wraps, and each line keeps its own.
  await page.setViewportSize({ width: ROOMY, height: 900 });

  for (const { path, testId } of rows()) {
    await page.goto(path);
    const edges = await filterEdges(page, testId);
    expect(edges.length, `${path} has a filter row`).toBeGreaterThan(1);
    expect.soft(new Set(edges.map((one) => one.top)).size, `${path} shares one top`).toBe(1);
    expect.soft(new Set(edges.map((one) => one.bottom)).size, `${path} shares one bottom`).toBe(1);
  }
});
