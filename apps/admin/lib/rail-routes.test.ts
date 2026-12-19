import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { trackedFilesUnder } from "../../../scripts/tracked-files.mjs";

import { FORM_TABS, formTabOf } from "./forms/form-tabs.ts";

const SHELL = fileURLToPath(new URL("../app/(shell)", import.meta.url));

const CURRENT_SECTION: Readonly<Record<string, string>> = {
  "/forms/[formId]": "builder",
  "/forms/[formId]/rules": "rules",
  "/forms/[formId]/preview": "preview",
  "/forms/[formId]/versions": "versions",
  "/forms/[formId]/versions/[version]": "versions",
  "/forms/[formId]/publish": "builder",
  "/forms/[formId]/move": "builder",
};

// A form's authoring screens are rows of its rail. Operations' rail is the area's own on every
// one of its screens, so there a form's context is marked by the tabs the screen draws.
const CURRENT_CONTEXT: Readonly<Record<string, string>> = {
  "/operations/forms/[formId]/responses": "responses",
  "/operations/forms/[formId]/responses/[sessionId]": "responses",
  "/operations/forms/[formId]/links": "links",
  "/operations/forms/[formId]/webhooks": "webhooks",
  "/operations/forms/[formId]/availability": "availability",
  "/operations/forms/[formId]/erase": "erase",
};

/* The agent builder is the one screen whose slot draws nothing at all, breadcrumb included. */
const NO_SECTION: readonly string[] = ["/forms/[formId]/build", "/forms/new/build"];

/* New form has no form yet, so no authoring screens or steps to list: it keeps the breadcrumb
   the slot owns and no rail. */
const CRUMBS_ONLY: readonly string[] = ["/forms/new"];

function routePatternsUnder(directory: string, prefix: string): string[] {
  const patterns: string[] = [];
  for (const relative of trackedFilesUnder(directory, { match: /(?:^|\/)page\.tsx$/ })) {
    const segments = relative.split("/").slice(0, -1);
    if (segments.some((segment) => segment.startsWith("@"))) continue;
    const route = segments
      .filter((segment) => !segment.startsWith("("))
      .map((segment) => `/${segment}`)
      .join("");
    patterns.push(`${prefix}${route}`);
  }
  return patterns;
}

function sorted(values: readonly string[]): string[] {
  return [...values].sort((a, b) => a.localeCompare(b));
}

function shellScreens(): string[] {
  return routePatternsUnder(SHELL, "");
}

function railSlotRoutes(): string[] {
  return routePatternsUnder(`${SHELL}/@rail`, "");
}

function formScopedScreens(): string[] {
  return shellScreens().filter(
    (pattern) => pattern.startsWith("/forms/[formId]") && !NO_SECTION.includes(pattern),
  );
}

function formContextScreens(): string[] {
  return shellScreens().filter((pattern) => pattern.startsWith("/operations/forms/[formId]"));
}

function slotSource(route: string): string {
  return readFileSync(`${SHELL}/@rail${route}/page.tsx`, "utf8");
}

/* A slot that can find its subject draws a rail and falls back to the breadcrumb alone, so
   only a slot that never draws the frame is a crumbs-only one. */
function drawsCrumbsOnly(route: string): boolean {
  const source = slotSource(route);
  return source.includes("RailCrumbsOnly") && !source.includes("RailFrame");
}

function formRailSlot(): string {
  return readFileSync(`${SHELL}/@rail/forms/[formId]/rail-slot.tsx`, "utf8");
}

function formLayout(): string {
  return readFileSync(`${SHELL}/forms/[formId]/layout.tsx`, "utf8");
}

function operationsFormLayout(): string {
  return readFileSync(`${SHELL}/operations/forms/[formId]/layout.tsx`, "utf8");
}

describe("every screen has a page in the slot, whether or not it has a rail", () => {
  it("gives the slot a page for every authenticated route, and none for a route that is not one", () => {
    expect(sorted(railSlotRoutes())).toEqual(sorted(shellScreens()));
  });

  it("accounts for every route as either carrying a rail or deliberately not", () => {
    const withRail = [
      ...Object.keys(CURRENT_SECTION),
      ...Object.keys(CURRENT_CONTEXT),
      "/settings",
      "/site/shared-library",

      "/questions",
      "/questions/new",
      "/questions/[questionId]",
      "/forms",
      "/me/access",
      "/operations",
      "/responses",
      "/responses/erasures",
      "/webhooks",
      "/site/accounts",
      "/site/accounts/new",
      "/site/accounts/[accountId]",
      "/site/administrators",
      "/site/approval-requests",
      "/site/audit",
      "/site/workspaces",
      "/site/workspaces/new",
      "/workspaces",
      "/workspaces/[workspaceId]/members",
      "/workspaces/[workspaceId]/access-groups",
      "/workspaces/[workspaceId]/settings",
      "/workspaces/[workspaceId]/audit",
      "/workspaces/[workspaceId]/assistant-actions",
      "/workspaces/[workspaceId]/archive",
    ];
    expect(sorted([...withRail, ...CRUMBS_ONLY, ...NO_SECTION])).toEqual(sorted(shellScreens()));
  });

  it("returns null from every slot page that carries no section, and only those", () => {
    const empty = railSlotRoutes().filter((route) => slotSource(route).includes("NoRailSection"));
    expect(sorted(empty)).toEqual(sorted(NO_SECTION));
  });

  it("draws the breadcrumb and no rail where there is no form yet to list the screens of", () => {
    expect(sorted(railSlotRoutes().filter(drawsCrumbsOnly))).toEqual(sorted(CRUMBS_ONLY));
  });

  it("lists a question's editor panels in the rail, on a new question and a saved one", () => {
    expect(slotSource("/questions/new")).toContain("QuestionPanelJumpList");
    expect(slotSource("/questions/[questionId]")).toContain("QuestionNavigator");
    for (const route of ["/questions/new", "/questions/[questionId]"]) {
      expect(slotSource(route), `${route} draws the rail frame`).toContain("RailFrame");
    }
  });
});

describe("which screens carry the form-subtree section", () => {
  it("counts the screens about one form, split between the editor's and Operations'", () => {
    expect(sorted(formContextScreens())).toEqual([
      "/operations/forms/[formId]/availability",
      "/operations/forms/[formId]/erase",
      "/operations/forms/[formId]/links",
      "/operations/forms/[formId]/responses",
      "/operations/forms/[formId]/responses/[sessionId]",
      "/operations/forms/[formId]/webhooks",
    ]);
    expect(sorted(formScopedScreens())).toEqual([
      "/forms/[formId]",
      "/forms/[formId]/move",
      "/forms/[formId]/preview",
      "/forms/[formId]/publish",
      "/forms/[formId]/rules",
      "/forms/[formId]/versions",
      "/forms/[formId]/versions/[version]",
    ]);
  });

  it("carries a rail on every root in the shell, with no screen left out", () => {
    const roots = new Set(
      railSlotRoutes()
        .filter((route) => !slotSource(route).includes("NoRailSection") && !drawsCrumbsOnly(route))
        .map((route) => route.split("/")[1] ?? ""),
    );
    expect(sorted([...roots])).toEqual([
      "forms",
      "me",
      "operations",
      "questions",
      "responses",
      "settings",
      "site",
      "webhooks",
      "workspaces",
    ]);
  });
});

describe("which of the rail's rows each screen's section carries", () => {
  it("asks for the same rail on every one of them, with nothing per-screen to keep in step", () => {
    for (const route of Object.keys(CURRENT_SECTION)) {
      expect(slotSource(route), `${route} renders the shared form rail`).toContain("FormRailSlot");
    }
    for (const route of Object.keys(CURRENT_CONTEXT)) {
      expect(slotSource(route), `${route} renders the Operations rail`).toContain(
        "OperationsFormRailSlot",
      );
      expect(slotSource(route)).not.toContain("interactiveSteps");
    }
  });
});

describe("which row or tab each screen marks", () => {
  it("lists a form's authoring screens as rail rows, marking the row read from the address", () => {
    expect(formRailSlot()).toContain("FormRailSections");
    expect(formLayout()).not.toContain("Tabs");
    for (const [route, row] of Object.entries(CURRENT_SECTION)) {
      const address = route.replace("[formId]", "frm_one").replace("[version]", "3");
      expect(formTabOf(address), `${route} marks the ${row} row`).toBe(row);
    }
  });

  it("offers a rail row for every authoring screen a form screen can mark", () => {
    expect(sorted([...FORM_TABS])).toEqual(sorted([...new Set(Object.values(CURRENT_SECTION))]));
  });

  it("draws one strip of tabs for every operational screen, read from the address", () => {
    expect(operationsFormLayout()).toContain("OperationsFormTabs");
    for (const [route, context] of Object.entries(CURRENT_CONTEXT)) {
      expect(route.split("/")[4], `${route} is the ${context} screen`).toBe(context);
    }
  });

  it("expects a current row for every slot about one form, so none can arrive unstated", () => {
    expect(sorted(Object.keys(CURRENT_SECTION))).toEqual(sorted(formScopedScreens()));
    expect(sorted(Object.keys(CURRENT_CONTEXT))).toEqual(sorted(formContextScreens()));
  });

  it("marks a step as current on no screen at all", () => {
    for (const route of Object.keys(CURRENT_SECTION)) {
      expect(slotSource(route)).not.toContain('kind: "step"');
    }
  });
});
