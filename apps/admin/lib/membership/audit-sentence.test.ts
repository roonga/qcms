import { describe, expect, it } from "vitest";

import {
  accessAuditSentence,
  isMirroredSiteRow,
  readDetail,
  sentence,
  sentenceText,
  siteAuditAccounts,
  siteAuditSentence,
  type AccessAuditLine,
  type AuditNames,
  type SiteAuditLine,
} from "./audit-sentence.ts";

const NAMES: AuditNames = {
  people: new Map([
    ["usr_priya", "priya@qcms.test"],
    ["usr_grace", "grace@qcms.test"],
  ]),
  workspaces: new Map([
    ["org_clinical", "Clinical"],
    ["org_finance", "Finance"],
  ]),
  forms: new Map([["frm_intake", "Patient intake"]]),
  members: new Set(["usr_priya"]),
  locale: "en-GB",
};

function line(overrides: Partial<AccessAuditLine>): AccessAuditLine {
  return {
    actor: "usr_sam",
    actorEmail: "sam@qcms.test",
    kind: "grant",
    environment: null,
    formId: null,
    detail: null,
    ...overrides,
  };
}

function said(row: Partial<AccessAuditLine>): string {
  return sentenceText(accessAuditSentence(line(row), NAMES));
}

function bold(row: Partial<AccessAuditLine>): readonly string[] {
  return accessAuditSentence(line(row), NAMES)
    .filter((part) => part.strong === true)
    .map((part) => part.text);
}

const RAW = /\b[a-z]+_[a-z0-9]+\b|\w=\S/u;

describe("reading a stored detail", () => {
  it("keeps a group name with spaces whole and stops at the next field", () => {
    const fields = readDetail(
      "roles=responses.viewer environments=prod subject=usr_priya group=Response viewers suspended=1",
    );
    expect(fields.get("group")).toBe("Response viewers");
    expect(fields.get("subject")).toBe("usr_priya");
    expect(fields.get("suspended")).toBe("1");
  });

  it("reads quoted names and leaves free words after an id out of it", () => {
    expect(readDetail('setting=name from="Old name" to="New name"').get("from")).toBe("Old name");
    expect(
      readDetail(
        "memberRole=forms.owner subject=usr_priya workspace created with starter groups",
      ).get("subject"),
    ).toBe("usr_priya");
  });
});

describe("a workspace audit row as one sentence", () => {
  it("names the people and the group in bold, with no id or key=value", () => {
    const row = {
      detail: "roles=forms.editor environments= subject=usr_priya group=Authors",
    };
    expect(said(row)).toBe("sam@qcms.test added priya@qcms.test to Authors");
    expect(bold(row)).toEqual(["sam@qcms.test", "priya@qcms.test", "Authors"]);
  });

  it("marks a person no longer in the workspace as removed", () => {
    expect(said({ kind: "revoke", detail: "member=removed subject=usr_grace" })).toBe(
      "sam@qcms.test removed grace@qcms.test (removed) from this workspace",
    );
  });

  it("uses the glossary's role names, never Owner", () => {
    const row = { kind: "administrator", detail: "administrator=appointed subject=usr_priya" };
    expect(said(row)).toBe("sam@qcms.test appointed priya@qcms.test as Workspace administrator");
    expect(
      said({ detail: "memberRole=forms.owner subject=usr_priya workspace created" }),
    ).toContain("appointed priya@qcms.test as Workspace administrator");
    expect(
      said({
        kind: "group",
        detail: "group=created name=Readers roles=forms.viewer,responses.viewer environments=prod",
      }),
    ).toBe(
      "sam@qcms.test created the access group Readers with View forms and View responses in prod",
    );
  });

  it("names the workspace a form moved to, and the form", () => {
    expect(
      said({
        kind: "setting",
        formId: "frm_intake",
        detail: "setting=form-moved-out to=org_finance",
      }),
    ).toBe("sam@qcms.test moved Patient intake to Finance");
    expect(
      said({ kind: "setting", formId: "frm_gone", detail: "setting=form-moved-in from=org_x" }),
    ).toBe("sam@qcms.test moved a form here from another workspace");
  });

  it("says each setting and site mirror in words", () => {
    expect(said({ kind: "setting", detail: "setting=requireSecondApprover value=false" })).toBe(
      "sam@qcms.test turned Second approval off",
    );
    expect(said({ kind: "setting", detail: "subject=org_clinical library=marked" })).toBe(
      "sam@qcms.test marked this workspace as the shared question library",
    );
    expect(
      said({ kind: "account", detail: "subject=usr_priya act=reset reset=factor suspended=2" }),
    ).toBe(
      "sam@qcms.test reset the second factor of priya@qcms.test; 2 memberships are Suspended until re-confirmed",
    );
    expect(said({ kind: "derive", detail: "host=example.com" })).toBe(
      "sam@qcms.test read example.com for a theme",
    );
  });

  it("reads an unknown shape as the act alone, never its wire value", () => {
    const text = said({ kind: "something.new", detail: "id=xyz_123 flag=true" });
    expect(text).toBe("sam@qcms.test made a change this screen does not name yet");
    expect(text).not.toMatch(RAW);
  });

  it("tags a site act mirrored here, and nothing else", () => {
    expect(isMirroredSiteRow({ kind: "account", detail: null })).toBe(true);
    expect(isMirroredSiteRow({ kind: "setting", detail: "subject=org_1 library=marked" })).toBe(
      true,
    );
    expect(isMirroredSiteRow({ kind: "setting", detail: "setting=archived" })).toBe(false);
  });
});

describe("a site audit row as one sentence", () => {
  function site(overrides: Partial<SiteAuditLine>): string {
    return sentenceText(
      siteAuditSentence(
        {
          actor: "usr_sam",
          actorEmail: "sam@qcms.test",
          subject: "usr_priya",
          workspaceId: null,
          kind: "account",
          detail: "act=create",
          ...overrides,
        },
        { people: NAMES.people, workspaces: NAMES.workspaces, locale: NAMES.locale },
      ),
    );
  }

  it("names the account, the request and the workspace", () => {
    expect(site({})).toBe("sam@qcms.test created an account for priya@qcms.test");
    expect(
      site({
        kind: "approval",
        subject: "apr_1",
        detail: "act=approve kind=promote target=usr_priya requester=usr_grace",
      }),
    ).toBe(
      "sam@qcms.test approved grace@qcms.test's request to make priya@qcms.test a Site administrator",
    );
    expect(site({ kind: "library", subject: "org_clinical", detail: "library=marked" })).toBe(
      "sam@qcms.test marked Clinical as the shared question library",
    );
    expect(
      site({
        actor: "system",
        actorEmail: null,
        kind: "approval",
        detail: "act=expire kind=demote target=usr_priya requester=usr_grace",
      }),
    ).toBe("grace@qcms.test's request to demote priya@qcms.test expired");
  });

  it("asks for every account a page names", () => {
    expect(
      siteAuditAccounts([
        {
          actor: "usr_sam",
          actorEmail: null,
          subject: "apr_1",
          workspaceId: null,
          kind: "approval",
          detail: "act=request kind=reset target=usr_priya requester=usr_grace",
        },
      ]),
    ).toEqual(["usr_sam", "usr_priya", "usr_grace"]);
  });
});

describe("a message with bold slots", () => {
  it("fills plain, bold and nested values in order", () => {
    expect(
      sentence("audit.sentence.added", {
        actor: "Sam",
        person: { strong: "Priya" },
        group: [{ text: "Authors", strong: true }],
      }),
    ).toEqual([
      { text: "Sam" },
      { text: " added " },
      { text: "Priya", strong: true },
      { text: " to " },
      { text: "Authors", strong: true },
    ]);
  });
});
