import { describe, expect, it, vi } from "vitest";

import type { MyAccess } from "../membership/types.ts";
import type { ApiResult } from "../server/api-result.ts";
import { lookUpTombstone } from "./tombstone-lookup.ts";
import type { ErasureScope, Tombstone } from "./types.ts";

const SESSION = "ses_gone";

const tombstone: Tombstone = {
  sessionId: SESSION,
  formId: "frm_a",
  formVersion: 1,
  erasedAt: "2026-12-01T00:00:00.000Z",
  reason: "subject_request",
};

function access(installationAdmin: boolean): ApiResult<MyAccess> {
  return {
    ok: true,
    data: {
      userId: "au_a",
      installationAdmin,
      capabilities: {} as MyAccess["capabilities"],
      workspaces: [],
      siteAdministrators: [],
      multipleWorkspaces: false,
    },
  };
}

function scope(withTombstone: boolean): ApiResult<ErasureScope> {
  return {
    ok: true,
    data: {
      sessionId: SESSION,
      environment: "prod",
      alreadyErased: withTombstone,
      otherEnvironments: [],
      ...(withTombstone ? { tombstone } : {}),
    },
  };
}

const refused = () =>
  Promise.resolve<ApiResult<Tombstone>>({ ok: false, code: "FORBIDDEN", message: "", issues: [] });

function log(rows: readonly Tombstone[]) {
  return vi.fn(() => Promise.resolve<ApiResult<readonly Tombstone[]>>({ ok: true, data: rows }));
}

describe("the erased response's tombstone lookup", () => {
  it("takes the scope read's tombstone and never asks the log", async () => {
    const readLog = log([]);
    const found = await lookUpTombstone({
      sessionId: SESSION,
      scope: scope(true),
      mine: access(true),
      readOne: refused,
      readLog,
    });
    expect(found).toEqual(tombstone);
    expect(readLog).not.toHaveBeenCalled();
  });

  it("falls back to the log for a Site administrator the scope gave nothing", async () => {
    const readLog = log([tombstone]);
    const found = await lookUpTombstone({
      sessionId: SESSION,
      scope: undefined,
      mine: access(true),
      readOne: refused,
      readLog,
    });
    expect(found).toEqual(tombstone);
    expect(readLog).toHaveBeenCalledTimes(1);
  });

  it("never asks the log for a caller without the claim", async () => {
    const readLog = log([tombstone]);
    for (const held of [undefined, scope(false)]) {
      expect(
        await lookUpTombstone({
          sessionId: SESSION,
          scope: held,
          mine: access(false),
          readOne: refused,
          readLog,
        }),
      ).toBeUndefined();
    }
    expect(readLog).not.toHaveBeenCalled();
  });

  it("takes the read cell's tombstone for a viewer, before the log", async () => {
    const readLog = log([]);
    const found = await lookUpTombstone({
      sessionId: SESSION,
      scope: undefined,
      mine: access(false),
      readOne: () => Promise.resolve<ApiResult<Tombstone>>({ ok: true, data: tombstone }),
      readLog,
    });
    expect(found).toEqual(tombstone);
    expect(readLog).not.toHaveBeenCalled();
  });
});
