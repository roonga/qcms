import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { trackedFilesUnder } from "../../../../scripts/tracked-files.mjs";

import { breadcrumbTrail, type Crumb } from "./breadcrumbs.ts";

const SHELL = fileURLToPath(new URL("../../app/(shell)", import.meta.url));

function labels(trail: readonly Crumb[]): string[] {
  return trail.map((crumb) => crumb.label);
}

/** The top bar's Operations group names that area, so its own roots carry no crumb of their own. */
const NO_TRAIL: readonly string[] = ["/operations", "/responses"];

describe("the breadcrumb", () => {
  it("reads area, then section, then item, and links every crumb but the page itself", () => {
    const trail = breadcrumbTrail("/operations/forms/frm_a/responses/ses_1", { form: "Quote" });
    expect(trail).toEqual([
      { label: "Quote" },
      { label: "Responses", href: "/operations/forms/frm_a/responses" },
      { label: "ses_1", code: true },
    ]);
  });

  it("names the editor's screens of one form under Forms", () => {
    expect(labels(breadcrumbTrail("/forms/frm_a", { form: "Quote" }))).toEqual([
      "Forms",
      "Quote",
      "Form details",
    ]);
    expect(breadcrumbTrail("/forms/frm_a/rules", { form: "Quote" })[1]).toEqual({
      label: "Quote",
      href: "/forms/frm_a",
    });
    expect(labels(breadcrumbTrail("/forms/frm_a/versions/3"))).toEqual([
      "Forms",
      "frm_a",
      "Versions",
      "Version 3",
    ]);
    expect(labels(breadcrumbTrail("/forms/new"))).toEqual(["Forms", "New form"]);
  });

  it("puts the global queues under Operations", () => {
    expect(labels(breadcrumbTrail("/webhooks"))).toEqual(["Delivery failures"]);
    expect(labels(breadcrumbTrail("/responses/erasures"))).toEqual(["Erasure log"]);
    expect(breadcrumbTrail("/operations")).toEqual([]);
  });

  it("names a workspace's section beneath the workspace", () => {
    expect(breadcrumbTrail("/workspaces/org_a/access-groups", { workspace: "Default" })).toEqual([
      { label: "Workspace", href: "/workspaces" },
      { label: "Default", href: "/workspaces/org_a/members" },
      { label: "Access groups" },
    ]);
  });

  it("takes the area's own name from the rail, which knows how many workspaces there are", () => {
    expect(
      labels(
        breadcrumbTrail("/workspaces/org_a/members", {
          workspace: "Default",
          workspaceArea: "Workspace",
        }),
      ),
    ).toEqual(["Workspace", "Default", "Members"]);
  });

  it("names a section's level-2 screen, such as Grant, after the section it sits under", () => {
    expect(
      breadcrumbTrail("/workspaces/org_a/members", {
        workspace: "Default",
        workspaceArea: "Workspace",
        sub: "Grant",
      }),
    ).toEqual([
      { label: "Workspace", href: "/workspaces" },
      { label: "Default", href: "/workspaces/org_a/members" },
      { label: "Members", href: "/workspaces/org_a/members" },
      { label: "Grant" },
    ]);
  });

  it("shows an identifier the address carries in the page's own face", () => {
    expect(breadcrumbTrail("/questions/q_age")).toEqual([
      { label: "Questions", href: "/questions" },
      { label: "q_age", code: true },
    ]);
  });

  it("has a trail for every screen in the shell but the roots the top bar names", () => {
    const pages = trackedFilesUnder(SHELL, { match: /(?:^|\/)page\.tsx$/u }).filter(
      (file: string) => !file.startsWith("@rail/"),
    );
    expect(pages.length).toBeGreaterThan(20);
    for (const page of pages) {
      const address = page
        .replace(/(?:^|\/)page\.tsx$/u, "")
        .replace(/^/u, "/")
        .replace(/\[([A-Za-z]+)\]/gu, "x_$1")
        .replace(/(?<=.)\/$/u, "");
      const trail = breadcrumbTrail(address);
      if (NO_TRAIL.includes(address)) expect(trail, address).toEqual([]);
      else expect(trail.length, address).toBeGreaterThan(0);
    }
  });
});

describe("the Site configuration trail", () => {
  it("names the area, then Accounts, then the account or the new one", () => {
    expect(breadcrumbTrail("/site/accounts")).toEqual([
      { label: "Site configuration" },
      { label: "Accounts" },
    ]);
    expect(breadcrumbTrail("/site/accounts/new")).toEqual([
      { label: "Site configuration" },
      { label: "Accounts", href: "/site/accounts" },
      { label: "New account" },
    ]);
    expect(labels(breadcrumbTrail("/site/accounts/usr_a", { account: "Grace Mensah" }))).toEqual([
      "Site configuration",
      "Accounts",
      "Grace Mensah",
    ]);
  });

  it("names the area, then the shared question library", () => {
    expect(breadcrumbTrail("/site/shared-library")).toEqual([
      { label: "Site configuration" },
      { label: "Shared question library" },
    ]);
  });
});

describe("the rest of the Site configuration trail", () => {
  it("names each screen under the area", () => {
    expect(labels(breadcrumbTrail("/site/administrators"))).toEqual([
      "Site configuration",
      "Site administrators",
    ]);
    expect(labels(breadcrumbTrail("/site/approval-requests"))).toEqual([
      "Site configuration",
      "Approval requests",
    ]);
    expect(labels(breadcrumbTrail("/site/audit"))).toEqual(["Site configuration", "Site audit"]);
  });

  it("names the workspaces list under Site configuration", () => {
    expect(breadcrumbTrail("/site/workspaces")).toEqual([
      { label: "Site configuration" },
      { label: "Workspaces" },
    ]);
  });

  it("puts New workspace under Site configuration, its Workspaces crumb linking the list", () => {
    expect(breadcrumbTrail("/site/workspaces/new")).toEqual([
      { label: "Site configuration" },
      { label: "Workspaces", href: "/site/workspaces" },
      { label: "New workspace" },
    ]);
  });
});
