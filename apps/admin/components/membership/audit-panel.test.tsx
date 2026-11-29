import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { readAuditFilters } from "@/lib/membership/audit-filters";
import type { AuditNames } from "@/lib/membership/audit-sentence";
import type { AuditPage, AuditRow } from "@/lib/membership/types";

import { AuditPanel } from "./audit-panel";

const BASE = "/workspaces/ws_1/audit";

const NAMES: AuditNames = {
  people: new Map(),
  workspaces: new Map(),
  members: new Set(["usr_2"]),
  locale: "en-GB",
};

function row(overrides: Partial<AuditRow> = {}): AuditRow {
  return {
    id: "aa_1",
    actor: "usr_1",
    actorEmail: "grace@qcms.test",
    environment: null,
    formId: null,
    kind: "grant",
    occurredAt: "2026-11-20T00:00:00.000Z",
    detail: "roles=forms.editor environments= subject=usr_2 group=Authors",
    ...overrides,
  };
}

function page(rows: readonly AuditRow[], overrides: Partial<AuditPage> = {}): AuditPage {
  return {
    workspaceId: "ws_1",
    rows,
    page: 1,
    pageSize: 50,
    total: rows.length,
    actors: [],
    people: [{ userId: "usr_2", email: "priya@qcms.test" }],
    ...overrides,
  };
}

function renderPanel(
  audit: AuditPage | undefined,
  params: Record<string, string> = {},
  message?: string,
) {
  render(
    <AuditPanel
      audit={audit}
      message={message}
      filters={readAuditFilters(params)}
      basePath={BASE}
      names={NAMES}
    />,
  );
}

describe("the workspace audit panel", () => {
  it("says each act as one sentence with the people and group in bold", () => {
    renderPanel(page([row()]));
    const [item] = screen.getAllByRole("listitem");
    expect(item?.textContent).toContain("grace@qcms.test added priya@qcms.test to Authors.");
    expect(
      within(item!)
        .getAllByText((_, element) => element?.tagName === "STRONG")
        .map((element) => element.textContent),
    ).toEqual(["grace@qcms.test", "priya@qcms.test", "Authors"]);
    expect(item?.textContent).not.toMatch(/usr_|=/u);
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("tags a mirrored site act, and tags nothing else", () => {
    renderPanel(
      page([
        row({ kind: "account", detail: "subject=usr_2 act=disable" }),
        row({ id: "aa_2", kind: "setting", detail: "setting=archived" }),
      ]),
    );
    expect(screen.getAllByText("From Site audit")).toHaveLength(1);
  });

  it("draws every row the API sent, because the API did the narrowing", () => {
    renderPanel(page([row(), row({ id: "aa_2" })], { total: 2 }), { actor: "usr_1" });
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("says nothing matches, rather than nothing recorded, over a filtered empty audit", () => {
    renderPanel(page([]), { actor: "usr_9" });
    expect(
      screen.getByText("No row in this workspace's audit matches these filters."),
    ).toBeTruthy();
    expect(screen.queryByText("Nothing has been recorded in this workspace yet.")).toBeNull();
  });

  it("pages the audit, keeping the filters on the next page's address", () => {
    renderPanel(page([row()], { total: 120, pageSize: 50 }), { kind: "grant", actor: "usr_1" });
    const next = screen.getByRole("link", { name: "Next" });
    expect(next.getAttribute("href")).toBe(`${BASE}?kind=grant&actor=usr_1&page=2`);
    expect(screen.getByText("1 to 50 of 120")).toBeTruthy();
  });

  it("reports a refused read as a refusal, never as an empty audit", () => {
    renderPanel(undefined, {}, "403");
    expect(screen.getByText(/could not be read: 403/u)).toBeTruthy();
    expect(screen.queryByText("Nothing has been recorded in this workspace yet.")).toBeNull();
  });

  it("says nothing has been recorded over an empty page", () => {
    renderPanel(page([]));
    expect(screen.getByText("Nothing has been recorded in this workspace yet.")).toBeTruthy();
  });
});
