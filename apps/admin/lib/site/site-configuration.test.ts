import { describe, expect, it } from "vitest";

import { t } from "../i18n/en.ts";

import type { Account } from "./accounts.ts";
import {
  demoteControl,
  promoteCandidates,
  promoteControl,
  readPromoteSearch,
  roleBlockText,
} from "./administrators.ts";
import { auditActorChoices } from "../membership/audit-filters.ts";

import {
  approvalKindLabel,
  approvalRequestsHref,
  approvalRequestsQuery,
  decisionControl,
  readApprovalFilters,
  requestSentence,
  type SiteApprovalRequest,
} from "./approvals.ts";
import { readSiteAuditFilters, siteAuditHref, siteAuditQuery } from "./audit.ts";
import {
  administratorNames,
  slugCandidates,
  starterEnvironments,
  workspaceSlugFrom,
} from "./workspaces.ts";

const account = (overrides: Partial<Account>): Account => ({
  userId: "usr_a",
  email: "a@example.test",
  name: "Aiko Tanaka",
  siteAdministrator: false,
  status: "active",
  ...overrides,
});

describe("promote and demote controls", () => {
  const viewer = (count: number) => ({ userId: "usr_me", activeSiteAdministrators: count });

  it("promotes on step-up alone while the viewer is the only Site administrator", () => {
    expect(promoteControl(account({}), viewer(1))).toEqual({ approval: "stepUpAlone" });
    expect(promoteControl(account({}), viewer(2))).toEqual({ approval: "needsApprover" });
  });

  it("refuses to promote an unclaimed or a disabled account, with the reason", () => {
    expect(promoteControl(account({ status: "unclaimed" }), viewer(1)).blocked).toBe("unclaimed");
    expect(promoteControl(account({ status: "disabled" }), viewer(3)).blocked).toBe("disabled");
  });

  it("demotes the other of exactly two on step-up alone, and waits at three", () => {
    const other = account({ siteAdministrator: true });
    expect(demoteControl(other, viewer(2))).toEqual({ approval: "stepUpAlone" });
    expect(demoteControl(other, viewer(3))).toEqual({ approval: "needsApprover" });
  });

  it("never demotes the last active Site administrator, nor the viewer's own account", () => {
    const me = account({ userId: "usr_me", siteAdministrator: true });
    expect(demoteControl(me, viewer(1)).blocked).toBe("lastSiteAdministrator");
    expect(demoteControl(me, viewer(2)).blocked).toBe("ownAccount");
    expect(demoteControl(me, viewer(3)).blocked).toBe("ownAccount");
    expect(roleBlockText("ownAccount", "Me")).toBe(t("site.accounts.error.ownAccount"));
  });

  it("offers only accounts that are not Site administrators yet, and reads a bounded search", () => {
    const candidates = promoteCandidates([
      account({ userId: "usr_1", siteAdministrator: true }),
      account({ userId: "usr_2" }),
    ]);
    expect(candidates.map((entry) => entry.userId)).toEqual(["usr_2"]);
    expect(readPromoteSearch({ q: `  ${"x".repeat(300)}` }).search).toHaveLength(200);
  });
});

const request = (overrides: Partial<SiteApprovalRequest>): SiteApprovalRequest => ({
  requestId: "apr_1",
  scope: "site",
  workspaceId: null,
  kind: "promote",
  target: "usr_target",
  payload: {},
  requestedBy: "usr_asker",
  requestedAt: "2026-11-10T09:00:00.000Z",
  expiresAt: "2026-11-17T09:00:00.000Z",
  status: "pending",
  decidedBy: null,
  decidedAt: null,
  ...overrides,
});

describe("approval request decisions", () => {
  it("never offers the requester an Approve, whatever the scope", () => {
    expect(decisionControl(request({}), "usr_asker")).toEqual({
      kind: "blocked",
      reason: "ownRequest",
    });
    expect(
      decisionControl(request({ scope: "workspace", workspaceId: "org_1" }), "usr_asker"),
    ).toEqual({ kind: "blocked", reason: "ownRequest" });
  });

  it("never lets the target decide a site request about them", () => {
    expect(decisionControl(request({}), "usr_target")).toEqual({
      kind: "blocked",
      reason: "target",
    });
  });

  it("asks a step-up to approve a site request, and none for a workspace one", () => {
    expect(decisionControl(request({}), "usr_other")).toEqual({
      kind: "decide",
      stepUp: true,
    });
    expect(
      decisionControl(request({ scope: "workspace", workspaceId: "org_1" }), "usr_other"),
    ).toEqual({ kind: "decide", stepUp: false });
  });

  it("offers nothing once the request was decided or the sweep expired it", () => {
    expect(decisionControl(request({ status: "expired" }), "usr_other")).toEqual({
      kind: "decided",
    });
    expect(decisionControl(request({ status: "rejected" }), "usr_other")).toEqual({
      kind: "decided",
    });
  });

  it("names who asked, about whom and where", () => {
    const names = {
      person: (id: string) => ({ usr_asker: "Sam Okafor", usr_target: "Priya Shah" })[id] ?? id,
      workspace: (id: string | null) => (id === "org_1" ? "Clinical" : ""),
    };
    expect(requestSentence(request({}), names)).toBe(
      "Sam Okafor asked to make Priya Shah a Site administrator.",
    );
    expect(
      requestSentence(
        request({ scope: "workspace", workspaceId: "org_1", kind: "second-approval-off" }),
        names,
      ),
    ).toBe("Sam Okafor asked to turn Second approval off in Clinical.");
  });

  it("lists pending requests unless asked otherwise, and keeps the filters across pages", () => {
    const fresh = readApprovalFilters({});
    expect(fresh).toMatchObject({ status: "pending", scope: undefined, activeCount: 0 });
    expect(approvalRequestsQuery(fresh)).toBe("?status=pending");
    const all = readApprovalFilters({ status: "all", scope: "workspace", page: "2" });
    expect(all).toMatchObject({ status: undefined, scope: "workspace", page: 2, activeCount: 2 });
    expect(approvalRequestsQuery(all)).toBe("?scope=workspace&page=2");
    expect(approvalRequestsHref(all, 3)).toBe(
      "/site/approval-requests?scope=workspace&status=all&page=3",
    );
    expect(readApprovalFilters({ status: "bogus" }).status).toBe("pending");
  });

  it("narrows to one act, and never asks for the kind decided on a form", () => {
    const held = readApprovalFilters({ kind: "second-approval-off" });
    expect(held).toMatchObject({ kind: "second-approval-off", activeCount: 1 });
    expect(approvalRequestsQuery(held)).toBe("?status=pending&kind=second-approval-off");
    expect(approvalRequestsHref(held, 2)).toBe(
      "/site/approval-requests?kind=second-approval-off&page=2",
    );
    expect(readApprovalFilters({ kind: "draft-publish" }).kind).toBeUndefined();
    expect(readApprovalFilters({ kind: "nope" })).toMatchObject({
      kind: undefined,
      activeCount: 0,
    });
    expect(approvalKindLabel("self-grant")).toBe(t("site.requests.kind.selfGrant"));
  });
});

describe("site audit rows", () => {
  it("filters by kind and pages", () => {
    const filters = readSiteAuditFilters({ kind: "approval", page: "2" });
    expect(filters).toMatchObject({ kind: "approval", page: 2, activeCount: 1 });
    expect(siteAuditHref(filters, 3)).toBe("/site/audit?kind=approval&page=3");
    expect(readSiteAuditFilters({ kind: "nope" }).kind).toBeUndefined();
  });

  it("narrows by person and by workspace, and carries both across pages", () => {
    const filters = readSiteAuditFilters({
      kind: "workspace",
      actor: " usr_aiko ",
      workspaceId: "org_1",
    });
    expect(filters).toMatchObject({ actor: "usr_aiko", workspaceId: "org_1", activeCount: 3 });
    expect(siteAuditQuery(filters)).toBe(
      "?kind=workspace&actor=usr_aiko&workspaceId=org_1&pageSize=25",
    );
    expect(siteAuditHref(filters, 2)).toBe(
      "/site/audit?kind=workspace&actor=usr_aiko&workspaceId=org_1&page=2",
    );
    expect(readSiteAuditFilters({ actor: "   " }).actor).toBeUndefined();
    expect(readSiteAuditFilters({ actor: "x".repeat(400) }).actor).toHaveLength(200);
  });

  it("keeps a chosen account the page's own rows do not name", () => {
    const actors = [{ actor: "usr_b", actorEmail: "b@qcms.test" }];
    expect(auditActorChoices(actors, "usr_a")).toEqual([
      { actor: "usr_a", actorEmail: null },
      { actor: "usr_b", actorEmail: "b@qcms.test" },
    ]);
  });
});

describe("the Workspace administrators column", () => {
  const owner = { userId: "usr_a", email: "a@qcms.test", name: "Ada Lovelace", counts: true };

  it("names them, and says so where a workspace has none", () => {
    expect(administratorNames([owner], "en-GB")).toBe("Ada Lovelace");
    expect(
      administratorNames(
        [owner, { userId: "usr_b", email: "b@qcms.test", name: "", counts: true }],
        "en-GB",
      ),
    ).toBe("Ada Lovelace and b@qcms.test");
    expect(administratorNames([], "en-GB")).toBe(t("membership.allWorkspaces.noAdministrator"));
  });

  it("marks one that administers nothing, and claims nothing where the caller was told nothing", () => {
    expect(administratorNames([{ ...owner, counts: false }], "en-GB")).toBe(
      t("membership.allWorkspaces.administratorNotActive", { person: "Ada Lovelace" }),
    );
    expect(administratorNames(undefined, "en-GB")).toBe("");
  });
});

describe("a new workspace's identifier and starter groups", () => {
  it("makes a stored identifier from the name", () => {
    expect(workspaceSlugFrom("Clinical Trials (EU)")).toBe("clinical-trials-eu");
    expect(workspaceSlugFrom("Équipe Née")).toBe("equipe-nee");
    expect(workspaceSlugFrom("日本")).toBe("");
    expect(workspaceSlugFrom("a".repeat(80))).toHaveLength(48);
  });

  it("tries numbered identifiers after the name's own, each within the limit", () => {
    const candidates = slugCandidates("x".repeat(60));
    expect(candidates).toHaveLength(5);
    expect(candidates[1]).toMatch(/-2$/u);
    for (const slug of candidates) expect(slug.length).toBeLessThanOrEqual(48);
  });

  it("gives a name with no Latin letter or digit fresh random identifiers on every create", () => {
    const first = slugCandidates("日本");
    const second = slugCandidates("日本");
    expect(first).toHaveLength(5);
    for (const slug of [...first, ...second]) expect(slug).toMatch(/^workspace-[0-9a-f]{8}$/u);
    expect(new Set([...first, ...second]).size).toBe(10);
  });

  it("says when a starter group has no environment set", () => {
    expect(
      starterEnvironments({ name: "Authors", roles: ["forms.editor"], environments: [] }, "en-GB"),
    ).toBe("No environment set");
    expect(
      starterEnvironments(
        { name: "Publishers", roles: ["forms.publisher"], environments: ["prod"] },
        "en-GB",
      ),
    ).toBe("prod");
  });
});
