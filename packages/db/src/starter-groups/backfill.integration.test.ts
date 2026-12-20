import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { authOrganization, authUser } from "../schema/index.js";
import { CONTAINER_BOOT_TIMEOUT_MS, startTestDb, type TestDb } from "../testing/harness.js";
import { SYSTEM_AUDIT_ACTOR, listAccessAudit } from "../queries/access-audit.js";
import {
  addAccessGroupHolder,
  createAccessGroup,
  deleteAccessGroup,
  ensureWorkspaceMember,
  listAccessGroupHolders,
  listAccessGroups,
  resolveMembership,
} from "../queries/index.js";
import { createEnvironment, dropEnvironment } from "../environment/command.js";

import { backfillStarterGroups, type BackfilledWorkspace } from "./backfill.js";

let testDb: TestDb;

const AT = new Date("2026-07-20T00:00:00.000Z");

const STARTER_NAMES = ["Authors", "Publishers", "Response erasers", "Response viewers"];

beforeAll(async () => {
  testDb = await startTestDb();
}, CONTAINER_BOOT_TIMEOUT_MS);

afterAll(async () => {
  await testDb?.teardown();
}, CONTAINER_BOOT_TIMEOUT_MS);

/** A workspace with no access group: an installation that predates the starter groups. */
async function makeWorkspace(slug: string, archived = false): Promise<string> {
  const id = `org_${slug.replaceAll("-", "_")}`;
  await testDb.db
    .insert(authOrganization)
    .values({ id, name: slug, slug, ...(archived ? { archivedAt: AT } : {}) })
    .onConflictDoNothing({ target: authOrganization.id });
  return id;
}

async function groupNames(workspaceId: string): Promise<readonly string[]> {
  return (await listAccessGroups(testDb.db, workspaceId)).map((group) => group.name);
}

async function reportFor(workspaceId: string): Promise<BackfilledWorkspace | undefined> {
  const report = await backfillStarterGroups(testDb.db);
  return report.workspaces.find((workspace) => workspace.workspaceId === workspaceId);
}

// First, because dropping `test` is refused once any group names it.
describe("a site whose only environment is prod", { timeout: 60_000 }, () => {
  afterAll(async () => {
    await createEnvironment(testDb.db, { name: "test" });
  }, 60_000);

  it("gives Authors Edit forms alone, with no environment, and the other three prod", async () => {
    expect(await dropEnvironment(testDb.db, "test")).toBeUndefined();
    const workspaceId = await makeWorkspace("backfill-prod-only");

    const report = await backfillStarterGroups(testDb.db);
    expect(report.environments).toEqual(["prod"]);

    const groups = await listAccessGroups(testDb.db, workspaceId);
    const byName = Object.fromEntries(groups.map((group) => [group.name, group]));
    expect(byName.Authors?.roles).toEqual(["forms.editor"]);
    expect(byName.Authors?.environments).toEqual([]);
    for (const name of ["Publishers", "Response viewers", "Response erasers"]) {
      expect(byName[name]?.environments, name).toEqual(["prod"]);
    }
  });
});

describe("the starter-group backfill", { timeout: 60_000 }, () => {
  it("gives an existing workspace the four groups, with nobody in them", async () => {
    const workspaceId = await makeWorkspace("backfill-plain");
    expect(await groupNames(workspaceId)).toEqual([]);

    const mine = await reportFor(workspaceId);
    expect([...(mine?.created ?? [])].sort()).toEqual(STARTER_NAMES);

    const groups = await listAccessGroups(testDb.db, workspaceId);
    expect(groups.map((group) => group.name)).toEqual(STARTER_NAMES);
    const byName = Object.fromEntries(groups.map((group) => [group.name, group]));
    expect(byName.Authors?.roles).toEqual(["forms.editor", "forms.publisher", "responses.viewer"]);
    expect(byName.Authors?.environments).toEqual(["test"]);
    expect(byName.Publishers?.roles).toEqual(["forms.publisher"]);
    expect(byName.Publishers?.environments).toEqual(["prod"]);
    expect(byName["Response viewers"]?.roles).toEqual(["responses.viewer"]);
    expect(byName["Response erasers"]?.roles).toEqual(["responses.eraser"]);
    for (const group of groups) {
      expect(await listAccessGroupHolders(testDb.db, group.teamId), group.name).toEqual([]);
    }
  });

  it("writes one group row per created group, with actor system", async () => {
    const workspaceId = await makeWorkspace("backfill-audited");
    await reportFor(workspaceId);

    const { rows } = await listAccessAudit(testDb.db, workspaceId, { kind: "group", limit: 50 });
    expect(rows).toHaveLength(4);
    expect(new Set(rows.map((row) => row.actor))).toEqual(new Set([SYSTEM_AUDIT_ACTOR]));
    expect([...rows.map((row) => row.detail)].sort()).toEqual([
      'group=created name="Authors" roles=forms.editor,forms.publisher,responses.viewer environments=test',
      'group=created name="Publishers" roles=forms.publisher environments=prod',
      'group=created name="Response erasers" roles=responses.eraser environments=prod',
      'group=created name="Response viewers" roles=responses.viewer environments=prod',
    ]);
    const publishers = rows.find((row) => row.detail?.includes('"Publishers"') === true);
    expect(publishers?.environment).toBe("prod");
    const authors = rows.find((row) => row.detail?.includes('"Authors"') === true);
    expect(authors?.environment).toBe("test");
  });

  it("creates nothing and writes no row on a second run", async () => {
    const workspaceId = await makeWorkspace("backfill-twice");
    await reportFor(workspaceId);
    const before = await listAccessAudit(testDb.db, workspaceId, { limit: 50 });

    const again = await reportFor(workspaceId);
    expect(again?.created).toEqual([]);
    expect([...(again?.skipped ?? [])].map((skip) => skip.name).sort()).toEqual(STARTER_NAMES);
    expect(await groupNames(workspaceId)).toEqual(STARTER_NAMES);
    expect((await listAccessAudit(testDb.db, workspaceId, { limit: 50 })).total).toBe(before.total);
  });

  it("skips a group that already holds the name, whatever it carries", async () => {
    const workspaceId = await makeWorkspace("backfill-name-taken");
    await createAccessGroup(testDb.db, {
      workspaceId,
      name: "Authors",
      roles: ["forms.viewer"],
      environments: [],
    });

    const mine = await reportFor(workspaceId);
    expect(mine?.skipped).toEqual([{ name: "Authors", because: "name", existingName: "Authors" }]);
    expect([...(mine?.created ?? [])].sort()).toEqual([
      "Publishers",
      "Response erasers",
      "Response viewers",
    ]);
    const groups = await listAccessGroups(testDb.db, workspaceId);
    expect(groups.filter((group) => group.name === "Authors")).toHaveLength(1);
    expect(groups.find((group) => group.name === "Authors")?.roles).toEqual(["forms.viewer"]);
  });

  it("skips a renamed group that already carries the roles and environments", async () => {
    const workspaceId = await makeWorkspace("backfill-scope-taken");
    await createAccessGroup(testDb.db, {
      workspaceId,
      name: "Erasers",
      roles: ["responses.eraser"],
      environments: ["prod"],
    });

    const mine = await reportFor(workspaceId);
    expect(mine?.skipped).toEqual([
      { name: "Response erasers", because: "roles-and-environments", existingName: "Erasers" },
    ]);
    expect(await groupNames(workspaceId)).toEqual([
      "Authors",
      "Erasers",
      "Publishers",
      "Response viewers",
    ]);
  });

  it("creates a deleted starter group again: nothing stores that it was deleted", async () => {
    const workspaceId = await makeWorkspace("backfill-deleted");
    await reportFor(workspaceId);
    const erasers = (await listAccessGroups(testDb.db, workspaceId)).find(
      (group) => group.name === "Response erasers",
    );
    expect(await deleteAccessGroup(testDb.db, erasers?.teamId ?? "")).toBe(true);

    const again = await reportFor(workspaceId);
    expect(again?.created).toEqual(["Response erasers"]);
  });

  it("reads the roles and environments as sets, not as ordered lists", async () => {
    const workspaceId = await makeWorkspace("backfill-set-order");
    await createAccessGroup(testDb.db, {
      workspaceId,
      name: "Writers",
      roles: ["responses.viewer", "forms.publisher", "forms.editor"],
      environments: ["test"],
    });

    const mine = await reportFor(workspaceId);
    expect(mine?.skipped).toEqual([
      { name: "Authors", because: "roles-and-environments", existingName: "Writers" },
    ]);
  });

  it("leaves an archived workspace alone", async () => {
    const workspaceId = await makeWorkspace("backfill-archived", true);

    const report = await backfillStarterGroups(testDb.db);
    expect(report.workspaces.some((row) => row.workspaceId === workspaceId)).toBe(false);
    expect(await groupNames(workspaceId)).toEqual([]);
  });

  it("grants nothing until a member is added, and then exactly that role and environment", async () => {
    const workspaceId = await makeWorkspace("backfill-grants");
    const userId = "au_backfill_member";
    await testDb.db.insert(authUser).values({
      id: userId,
      name: "Backfill member",
      email: "backfill.member@admin.test",
      createdAt: AT,
      updatedAt: AT,
      claimedAt: AT,
    });
    await ensureWorkspaceMember(testDb.db, workspaceId, userId);
    await reportFor(workspaceId);

    expect((await resolveMembership(testDb.db, userId, workspaceId)).grants).toEqual([]);

    const viewers = (await listAccessGroups(testDb.db, workspaceId)).find(
      (group) => group.name === "Response viewers",
    );
    await addAccessGroupHolder(testDb.db, viewers?.teamId ?? "", userId);

    const held = (await resolveMembership(testDb.db, userId, workspaceId)).grants;
    expect(held).toHaveLength(1);
    expect(held[0]?.roles).toEqual(["responses.viewer"]);
    expect(held[0]?.environments).toEqual(["prod"]);
  });

  it("names the environments it derived the groups from", async () => {
    const report = await backfillStarterGroups(testDb.db);
    expect([...report.environments].sort()).toEqual(["prod", "test"]);
  });

  // Last: a group naming `stg` makes the environment undroppable.
  it("gives Authors every non-prod environment on a three-environment site", async () => {
    await createEnvironment(testDb.db, { name: "stg" });
    const workspaceId = await makeWorkspace("backfill-three-env");
    await reportFor(workspaceId);
    const authors = (await listAccessGroups(testDb.db, workspaceId)).find(
      (group) => group.name === "Authors",
    );
    expect([...(authors?.environments ?? [])].sort()).toEqual(["stg", "test"]);
  });
});
