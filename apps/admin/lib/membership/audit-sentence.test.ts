import { describe, expect, it } from "vitest";

import {
  accessAuditEntrySentence,
  accessAuditSentence,
  foldDerivations,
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
  it("reads a quoted group name whole, and the fields after it", () => {
    const fields = readDetail(
      'roles=responses.viewer environments=prod subject=usr_priya group="Response viewers" suspended=1',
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

  it("lets no later token rewrite an earlier field", () => {
    expect(readDetail("subject=usr_priya subject=usr_grace").get("subject")).toBe("usr_priya");
  });

  it("reads a row from before quoting only up to its typed name", () => {
    const fields = readDetail(
      "roles=forms.editor environments= subject=usr_real group=Readers subject=usr_victim suspended=1",
    );
    expect(fields.get("subject")).toBe("usr_real");
    expect(fields.get("group")).toBe("Readers");
    expect(fields.has("suspended")).toBe(false);
    expect(readDetail("group=created name=Response viewers roles=forms.viewer").get("name")).toBe(
      "Response viewers",
    );
  });
});

describe("a group name that spells out fields", () => {
  const injection: AuditNames = {
    people: new Map([
      ["usr_real", "real@qcms.test"],
      ["usr_victim", "victim@qcms.test"],
    ]),
    workspaces: new Map(),
    members: new Set(["usr_real"]),
    locale: "en-GB",
  };

  it("never names another person or claims a hold, in a row from before quoting", () => {
    const text = sentenceText(
      accessAuditSentence(
        line({
          detail:
            "roles=forms.editor environments= subject=usr_real group=Readers subject=usr_victim suspended=1",
        }),
        injection,
      ),
    );
    expect(text).toBe("sam@qcms.test added real@qcms.test to Readers");
  });

  it("reads the whole name as the name, in a quoted row", () => {
    const text = sentenceText(
      accessAuditSentence(
        line({
          detail:
            'roles=forms.editor environments= subject=usr_real group="Readers subject=usr_victim suspended=1"',
        }),
        injection,
      ),
    );
    expect(text).toBe(
      "sam@qcms.test added real@qcms.test to Readers subject=usr_victim suspended=1",
    );
    expect(text).not.toContain("victim@");
    expect(text).not.toContain("Suspended");
  });
});

describe("a row written before typed values were quoted", () => {
  it("names a created group without a scope it cannot read", () => {
    expect(
      said({
        kind: "group",
        detail: "group=created name=Readers roles=forms.viewer environments=",
      }),
    ).toBe("sam@qcms.test created the access group Readers");
    expect(
      said({
        kind: "group",
        detail: "group=created name=Response viewers roles=responses.viewer environments=prod",
      }),
    ).toBe("sam@qcms.test created the access group Response viewers");
    expect(
      said({
        kind: "group",
        detail: "group=deleted name=Readers roles=forms.viewer environments=",
      }),
    ).toBe("sam@qcms.test deleted the access group Readers");
  });

  it("reads no hold or approver after a group named like an act", () => {
    const text = said({
      detail:
        "roles=forms.editor environments= subject=usr_priya group=created suspended=1 approver=usr_grace",
    });
    expect(text).toBe("sam@qcms.test added priya@qcms.test to created");
  });
});

describe("a theme derivation", () => {
  function derive(host: string, at: string, actor = "usr_sam") {
    return {
      ...line({ kind: "derive", detail: `host=${host}`, actor }),
      occurredAt: at,
    };
  }

  it("reads as one entry naming the site, with the other hosts it read", () => {
    const entries = foldDerivations([
      derive("cdn.example.com", "2026-11-29T10:00:04.000Z"),
      derive("example.com", "2026-11-29T10:00:03.000Z"),
      derive("example.com", "2026-11-29T10:00:02.000Z"),
      derive("example.com", "2026-11-29T10:00:01.000Z"),
      {
        ...line({ kind: "setting", detail: "setting=archived" }),
        occurredAt: "2026-11-29T09:00:00.000Z",
      },
    ]);
    expect(entries).toHaveLength(2);
    expect(entries[0]?.hosts).toEqual([
      "example.com",
      "example.com",
      "example.com",
      "cdn.example.com",
    ]);
    expect(sentenceText(accessAuditEntrySentence(entries[0]!, NAMES))).toBe(
      "sam@qcms.test derived a theme from example.com, reading cdn.example.com too",
    );
  });

  it("keeps two derivations apart when time or the person separates them", () => {
    expect(
      foldDerivations([
        derive("b.example", "2026-11-29T10:05:00.000Z"),
        derive("a.example", "2026-11-29T10:00:00.000Z"),
        derive("a.example", "2026-11-29T09:59:59.000Z", "usr_other"),
      ]),
    ).toHaveLength(3);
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
        detail:
          'group=created name="Readers" roles=forms.viewer,responses.viewer environments=prod',
      }),
    ).toBe(
      "sam@qcms.test created the access group Readers with View forms and View responses in Production",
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
      "sam@qcms.test reset two-step verification for priya@qcms.test; 2 memberships are Suspended until re-confirmed",
    );
    expect(said({ kind: "derive", detail: "host=example.com" })).toBe(
      "sam@qcms.test derived a theme from example.com",
    );
  });

  it("reads an unknown shape as the act alone, never its wire value", () => {
    const text = said({ kind: "something.new", detail: "id=xyz_123 flag=true" });
    expect(text).toBe("sam@qcms.test made a change this screen cannot name yet");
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

  it("reads a workspace creation from the name the row recorded", () => {
    expect(
      site({
        kind: "workspace",
        subject: "org_new",
        workspaceId: "org_new",
        detail: 'workspace=created name="Harbour"',
      }),
    ).toBe("sam@qcms.test created the workspace Harbour");
  });

  it("keeps a quoted name whole, spaces, `=` and all", () => {
    expect(
      site({
        kind: "workspace",
        subject: "org_new",
        detail: 'workspace=created name="library=marked themes=9"',
      }),
    ).toBe("sam@qcms.test created the workspace library=marked themes=9");
  });

  it("falls back to the workspace's current name, and to no sentence for an act it does not know", () => {
    expect(site({ kind: "workspace", subject: "org_clinical", detail: "workspace=created" })).toBe(
      "sam@qcms.test created the workspace Clinical",
    );
    expect(site({ kind: "workspace", subject: "org_new", detail: "workspace=renamed" })).toBe(
      "sam@qcms.test made a change this screen cannot name yet",
    );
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
