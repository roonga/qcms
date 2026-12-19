import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  CONTAINER_BOOT_TIMEOUT_MS,
  SEED_WORKSPACE_ID,
  startTestDb,
  type TestDb,
} from "../testing/harness.js";
import {
  listAccessAudit,
  listFormAgentActions,
  listSiteAudit,
  writeAccessAuditRow,
  writeAgentActionRow,
  writeSiteAuditRow,
} from "./index.js";

let testDb: TestDb;

beforeAll(async () => {
  testDb = await startTestDb();
}, CONTAINER_BOOT_TIMEOUT_MS);

afterAll(async () => {
  await testDb?.teardown();
}, CONTAINER_BOOT_TIMEOUT_MS);

const TIED = new Date("2026-07-21T00:00:00.000Z");
const ORDER = ["1", "2", "3", "4", "5", "6"];

describe("audit reads under a tied clock", () => {
  it("read the access audit newest inserted first, and page from that order", async () => {
    for (const detail of ORDER) {
      await writeAccessAuditRow(testDb.db, {
        actor: "au_tied",
        workspaceId: SEED_WORKSPACE_ID,
        kind: "setting",
        detail,
        occurredAt: TIED,
      });
    }

    const all = await listAccessAudit(testDb.db, SEED_WORKSPACE_ID, { actor: "au_tied" });
    expect(all.rows.map((row) => row.detail)).toEqual([...ORDER].reverse());

    const second = await listAccessAudit(testDb.db, SEED_WORKSPACE_ID, {
      actor: "au_tied",
      limit: 2,
      offset: 2,
    });
    expect(second.rows.map((row) => row.detail)).toEqual(["4", "3"]);
  });

  it("read the site audit newest inserted first", async () => {
    for (const detail of ORDER) {
      await writeSiteAuditRow(testDb.db, {
        actor: "au_tied_site",
        kind: "administrator",
        detail,
        occurredAt: TIED,
      });
    }

    const { rows } = await listSiteAudit(testDb.db, { actor: "au_tied_site" });
    expect(rows.map((row) => row.detail)).toEqual([...ORDER].reverse());
  });

  it("keep a form's newest assistant steps by insertion, not by proposal id", async () => {
    for (const proposalId of ["prp_zzz_first", "prp_aaa_second"]) {
      await writeAgentActionRow(testDb.db, {
        proposalId,
        stepIndex: 0,
        stepCount: 1,
        actor: "au_tied_agent",
        workspaceId: SEED_WORKSPACE_ID,
        formId: "frm_tied_timeline",
        kind: "form.settings",
        screen: "/forms/[formId]",
        proposedAt: TIED,
        confirmedAt: TIED,
      });
    }

    const newest = await listFormAgentActions(testDb.db, "frm_tied_timeline", {
      kinds: ["form.settings"],
      limit: 1,
    });
    expect(newest.map((row) => row.proposalId)).toEqual(["prp_aaa_second"]);

    const both = await listFormAgentActions(testDb.db, "frm_tied_timeline", {
      kinds: ["form.settings"],
    });
    expect(both.map((row) => row.proposalId)).toEqual(["prp_zzz_first", "prp_aaa_second"]);
  });
});
