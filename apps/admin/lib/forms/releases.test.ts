import { describe, expect, it } from "vitest";

import { accountNamesOf, type ReleaseRecord } from "./releases.ts";

function release(overrides: Partial<ReleaseRecord> = {}): ReleaseRecord {
  return {
    formId: "frm_quote",
    environment: "test",
    version: 1,
    sequence: 1,
    fromEnvironment: null,
    releasedBy: "usr_author",
    releasedByEmail: "author@qcms.test",
    releasedAt: "2026-08-01T10:00:00.000Z",
    approvedBy: null,
    approvedByEmail: null,
    replacedVersion: null,
    rollback: false,
    closed: false,
    ...overrides,
  };
}

describe("the accounts a release history names", () => {
  it("names nobody for an empty history", () => {
    expect(accountNamesOf([])).toEqual({});
  });

  it("names who released and who approved, each by id", () => {
    expect(
      accountNamesOf([
        release({ approvedBy: "usr_approver", approvedByEmail: "approver@qcms.test" }),
      ]),
    ).toEqual({ usr_author: "author@qcms.test", usr_approver: "approver@qcms.test" });
  });

  it("leaves out an actor no account holds, so the screen shows the id it has", () => {
    expect(
      accountNamesOf([
        release({ releasedBy: "seed", releasedByEmail: null }),
        release({ releasedBy: "usr_author", approvedBy: "usr_gone", approvedByEmail: null }),
      ]),
    ).toEqual({ usr_author: "author@qcms.test" });
  });

  it("names an account once however many releases it made", () => {
    const names = accountNamesOf([
      release({ sequence: 1 }),
      release({ sequence: 2, environment: "prod" }),
      release({ sequence: 3, releasedBy: "usr_other", releasedByEmail: "other@qcms.test" }),
    ]);
    expect(Object.keys(names).sort()).toEqual(["usr_author", "usr_other"]);
  });

  it("keeps a name read from one row when another row for the same account has none", () => {
    expect(accountNamesOf([release(), release({ sequence: 2, releasedByEmail: null })])).toEqual({
      usr_author: "author@qcms.test",
    });
  });
});
