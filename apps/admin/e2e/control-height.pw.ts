import type { Page } from "@playwright/test";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { workerAdmin } from "./support/flow.js";
import {
  addRule,
  addStep,
  createForm,
  openRulePhase,
  openStep,
  pinQuestion,
  waitForSaved,
} from "./support/forms.js";
import { waitForHydration } from "./support/hydration.js";

const EMAIL = uniqueAdminEmail("controlheight1492");

const WIDE = 1280;

const ROOMY = 1600;

const PHONE = 375;

const FORM_ID = "frm_auto_quote";

const WORKSPACE_ID = "org_default_workspace";

const admin = workerAdmin(EMAIL);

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

/* Left out on purpose: the round and icon buttons, the environment chip, a row's name, its inline
   act and a step's menu, which are their own sizes; a respondent preview, which keeps the respondent's control
   height; and anything inside a control group, whose box is the control. */
async function outliers(page: Page): Promise<readonly string[]> {
  await waitForHydration(page);
  return page.evaluate(() => {
    const EXEMPT =
      ".qcms-round, .qcms-iconbutton, .qcms-avatar, .qcms-envtrigger, .qcms-rule-action, .qcms-navigator__menu, .qcms-rowopen";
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

/* Every field's height, text and width. A column's fields are as wide as its widest; the ones
   sharing a row are as wide as each other. The assistant's composer and an option's label grow with
   their text, and a text size, a colour and a cell of a table are short on purpose. */
async function fieldFaults(page: Page): Promise<readonly string[]> {
  await waitForHydration(page);
  return page.evaluate(() => {
    const BOX = '[role="group"][data-rac], .qcms-combobox__control';
    const FIELD = `input, select, textarea, button[aria-haspopup="listbox"], ${BOX}`;
    const EXEMPT =
      ".qcms-assistant__composer, .qcms-opt-grid, .qcms-adrawer__number, table, [data-qcms-theme-scope]";
    const SHARED = ".qcms-fieldrow__fields, .qcms-constraints, .qcms-constraints__wide";
    const COLUMN = `${SHARED}, .qcms-form-column, .qcms-editor-column, [role="dialog"], form`;
    const root = getComputedStyle(document.documentElement);
    const height = Number.parseFloat(root.getPropertyValue("--admin-control-h"));
    const nameOf = (node: Element): string =>
      `${node.tagName.toLowerCase()} "${(node.textContent || node.getAttribute("name") || node.id).trim().slice(0, 24)}"`;

    const fields = [...document.querySelectorAll<HTMLElement>(FIELD)].filter((node) => {
      const box = node.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return false;
      if (node.closest(EXEMPT) !== null || node.closest('[aria-hidden="true"]') !== null)
        return false;
      if (node instanceof HTMLInputElement)
        return !["checkbox", "radio", "hidden", "file", "color"].includes(node.type);
      return !node.matches('[role="group"]') || node.querySelector(":scope > input") !== null;
    });

    const textFaults = (node: Element): readonly string[] => {
      const parts = [...node.querySelectorAll("[data-type]")];
      return (parts.length > 0 ? parts : [node])
        .filter((part) => !part.matches(BOX))
        .map((part) => getComputedStyle(part))
        .map((style) => `${style.fontSize}/${style.lineHeight}/${style.fontWeight}`)
        .filter((text) => text !== "15px/22px/400")
        .map((text) => `${nameOf(node)} is set in ${text}`);
    };

    const boxes = fields.filter((node) => node.parentElement?.closest(BOX) == null);
    const sizeOf = (node: Element): { readonly tall: number; readonly wide: number } => {
      const box = node.getBoundingClientRect();
      return { tall: Math.round(box.height), wide: Math.round(box.width) };
    };
    const columnOf = (node: Element): Element => node.closest(COLUMN) ?? document.body;
    const widest = new Map<Element, number>();
    for (const node of boxes)
      widest.set(columnOf(node), Math.max(widest.get(columnOf(node)) ?? 0, sizeOf(node).wide));
    const sizeFaults = (node: Element): readonly string[] => {
      const { tall, wide } = sizeOf(node);
      const want = widest.get(columnOf(node)) ?? 0;
      return [
        ...(node.tagName !== "TEXTAREA" && tall !== height
          ? [`${nameOf(node)} is ${String(tall)} tall, not ${String(height)}`]
          : []),
        ...(want - wide > 1
          ? [`${nameOf(node)} is ${String(wide)} wide beside ${String(want)}`]
          : []),
      ];
    };

    const faults = [...fields.flatMap(textFaults), ...boxes.flatMap(sizeFaults)];
    return boxes.length === 0 ? ["no field was found to measure"] : faults;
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
  await admin.signIn(page);
  await page.setViewportSize({ width: WIDE, height: 900 });

  for (const path of screens()) {
    await page.goto(path);
    expect.soft(await outliers(page), `${path} draws one control height`).toEqual([]);
  }
});

test("1492 lines a filter row's controls up on one top and one bottom", async ({ page }) => {
  test.setTimeout(600_000);
  await admin.signIn(page);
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

test("sets every field in one text size and one width per column, on a desktop and a phone", async ({
  page,
}) => {
  test.setTimeout(600_000);
  await admin.signIn(page);

  for (const width of [WIDE, PHONE]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of [
      ...(width === WIDE ? ["/forms", "/questions"] : []),
      "/forms/new",
      "/questions/new",
      `/workspaces/${WORKSPACE_ID}/members?grant=1`,
      `/workspaces/${WORKSPACE_ID}/settings`,
      "/site/administrators",
      "/site/accounts/new",
      `/operations/forms/${FORM_ID}/responses`,
      `/operations/forms/${FORM_ID}/erase`,
      `/forms/${FORM_ID}/versions`,
      "/settings",
    ]) {
      await page.goto(path);
      expect.soft(await fieldFaults(page), `${path} at ${String(width)}`).toEqual([]);
    }

    await page.goto(`/operations/forms/${FORM_ID}/responses`);
    await waitForHydration(page);
    await page.getByRole("button", { name: "Export", exact: false }).first().click();
    await expect(page.getByTestId("qcms-export-dialog")).toBeVisible();
    expect.soft(await fieldFaults(page), `the export dialog at ${String(width)}`).toEqual([]);
  }
});

test("caps a stacked form at 576 and stacks a filter row below 640", async ({ page }) => {
  test.setTimeout(600_000);
  await admin.signIn(page);
  await page.setViewportSize({ width: WIDE, height: 900 });
  await page.goto(`/workspaces/${WORKSPACE_ID}/members?grant=1`);
  const email = page.getByTestId("qcms-grant-form").getByRole("textbox");
  expect(Math.round((await email.boundingBox())?.width ?? 0)).toBe(576);

  const row = page.getByTestId("qcms-response-filters");
  const lefts = (): Promise<number> =>
    row
      .locator(".qcms-fieldrow__fields > *")
      .evaluateAll(
        (cells) =>
          new Set(
            cells
              .filter((cell) => cell.getBoundingClientRect().width > 1)
              .map((cell) => Math.round(cell.getBoundingClientRect().left)),
          ).size,
      );
  await page.goto(`/operations/forms/${FORM_ID}/responses`);
  await waitForHydration(page);
  await page.setViewportSize({ width: 641, height: 900 });
  expect(await lefts(), "the fields share a line from the compact width up").toBeGreaterThan(1);
  await page.setViewportSize({ width: 639, height: 900 });
  expect(await lefts(), "the fields take one column below it").toBe(1);
  const apply = row.getByRole("button", { name: "Apply" });
  const [applyBox, rowBox] = [await apply.boundingBox(), await row.boundingBox()];
  expect(applyBox?.width ?? 0).toBeLessThan((rowBox?.width ?? 0) / 2);
});

test("keeps the rule editor's combobox and a long choice to one control height", async ({
  page,
}) => {
  test.setTimeout(600_000);
  await admin.signIn(page);
  await page.setViewportSize({ width: WIDE, height: 900 });
  await createForm(page, "control-height-rule", "Control height rule");
  await addStep(page, "First");
  await openStep(page, "First");
  await pinQuestion(page, "q_at_fault_accident", 1);
  await pinQuestion(page, "q_accident_count", 1);
  await waitForSaved(page);
  await addRule(page);

  for (const width of [WIDE, PHONE]) {
    await page.setViewportSize({ width, height: 900 });
    for (const phase of ["when", "then", "test"] as const) {
      await openRulePhase(page, phase);
      expect.soft(await fieldFaults(page), `${phase} at ${String(width)}`).toEqual([]);
    }
  }

  await openRulePhase(page, "when");
  const question = page.getByRole("button", { name: /Any at-fault accident/ }).first();
  const shown = question.locator(".react-aria-SelectValue");
  expect(
    await shown.evaluate((value) => value.scrollWidth > value.clientWidth),
    "the question is longer than the field, or this proves nothing",
  ).toBe(true);
  await question.click();
  const option = page.getByRole("option", { name: /Any at-fault accident/ });
  await expect(option).toBeVisible();
  expect(
    await option.evaluate((node) => node.scrollWidth <= node.clientWidth),
    "the open list shows the whole choice",
  ).toBe(true);
});

test("sets a row's name as text, so a long one wraps without a tall filled button", async ({
  page,
}) => {
  await admin.signIn(page);
  await page.setViewportSize({ width: PHONE, height: 900 });
  for (const section of ["members", "access-groups"]) {
    await page.goto(`/workspaces/${WORKSPACE_ID}/${section}`);
    const name = page.locator(".qcms-table tbody").getByRole("button").first();
    await expect(name).toBeVisible();
    await expect(name).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(name).toHaveCSS("padding-top", "0px");
    expect((await name.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(24);
  }
});
