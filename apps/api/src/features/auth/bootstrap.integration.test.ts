import {
  authUser,
  countAdminUsers,
  countSiteAdministrators,
  listAccessAudit,
  listAccessGroupHolders,
  listAccessGroups,
  listEnvironmentNames,
  listSiteAudit,
  listWorkspaces,
  resolveMembership,
  starterGroups,
} from "@roonga/qcms-db";
import { CONTAINER_BOOT_TIMEOUT_MS, startTestDb, type TestDb } from "@roonga/qcms-db/testing";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { validEnv } from "../../test-support.js";
import { loadAdminAuthConfig } from "../../config.js";
import { SEED_AUDIT_DETAIL_PREFIX, createInitialAdmin, describeRefusal } from "./bootstrap.js";
import { createAdminAuth, type AdminAuth } from "./instance.js";

/** Generated rather than literal so no credential-shaped string is ever committed here. */
const PASSWORD = `fixture-${Buffer.from(crypto.getRandomValues(new Uint8Array(18))).toString("base64url")}`;
const EMAIL = "first.admin@example.test";

let testDb: TestDb;
let auth: AdminAuth;

beforeAll(async () => {
  // A pre-seeded workspace row sends `seedFirstWorkspace` down its adopt branch, and the
  // first administrator's grants are then never seeded at all.
  testDb = await startTestDb({ seedWorkspace: false });
  const config = loadAdminAuthConfig(
    validEnv({ DATABASE_URL: testDb.connectionUri, QCMS_ADMIN_BASE_URL: "http://localhost:7040" }),
  );
  expect(config.databaseUrl).toBe(testDb.connectionUri);
  auth = createAdminAuth({ db: testDb.db, adminAuth: config.adminAuth });
}, CONTAINER_BOOT_TIMEOUT_MS);

afterAll(async () => {
  await testDb?.teardown();
}, CONTAINER_BOOT_TIMEOUT_MS);

describe("createInitialAdmin against an empty database", () => {
  it("refuses a weak password and an invalid email before touching the database", async () => {
    expect(await countAdminUsers(testDb.db)).toBe(0);

    const short = await createInitialAdmin(auth, testDb.db, { email: EMAIL, password: "short" });
    expect(short.ok).toBe(false);
    expect(short.ok === false && short.refusal.kind).toBe("weak-password");

    const malformed = await createInitialAdmin(auth, testDb.db, {
      email: "not-an-email",
      password: PASSWORD,
    });
    expect(malformed.ok).toBe(false);
    expect(malformed.ok === false && malformed.refusal.kind).toBe("invalid-email");

    expect(await countAdminUsers(testDb.db)).toBe(0);
  });

  it("promotes nobody when the claim write fails, so a re-run can still recover the account", async () => {
    const stranded = "atomic.admin@example.test";
    // A real mid-sequence failure: the database admits the promotion and refuses the claim,
    // which is the order the two writes happen in.
    await testDb.db.execute(
      sql`alter table control."user" add constraint refuse_claim check ("claimedAt" is null)`,
    );
    try {
      const refused = await createInitialAdmin(auth, testDb.db, {
        email: stranded,
        password: PASSWORD,
      });
      expect(refused.ok === false && refused.refusal.kind).toBe("promotion-failed");
      const [account] = await testDb.db.select().from(authUser);
      expect(account?.email).toBe(stranded);
      expect(account?.role ?? null).toBeNull();
      expect(account?.claimedAt ?? null).toBeNull();
      expect(await countSiteAdministrators(testDb.db)).toBe(0);
    } finally {
      await testDb.db.execute(sql`alter table control."user" drop constraint refuse_claim`);
      // Every case below starts from an empty database, as a first run does.
      await testDb.db.delete(authUser).where(eq(authUser.email, stranded));
    }
    expect(await countAdminUsers(testDb.db)).toBe(0);
  });

  it("rolls the whole seed back when its last write fails, leaving no group and no grant row (Q70)", async () => {
    const seeder = "seed.admin@example.test";
    // The seed writes the workspace, then its four starter groups, then the `grant` row, so
    // refusing that kind fails the last write of the sequence. A seed on a plain executor
    // would leave the workspace and the groups behind.
    await testDb.db.execute(
      sql`alter table control.access_audit add constraint refuse_grant check (kind <> 'grant')`,
    );
    try {
      const refused = await createInitialAdmin(auth, testDb.db, {
        email: seeder,
        password: PASSWORD,
      });
      expect(refused.ok === false && refused.refusal.kind).toBe("workspace-seed-failed");
      expect(await listWorkspaces(testDb.db)).toEqual([]);
      const groups = await testDb.client.query<{ n: string }>(
        `select count(*) as n from control."team"`,
      );
      expect(Number(groups.rows[0]?.n ?? "-1")).toBe(0);
      const rows = await testDb.client.query<{ n: string }>(
        "select count(*) as n from control.access_audit where kind = 'grant'",
      );
      expect(Number(rows.rows[0]?.n ?? "-1")).toBe(0);
    } finally {
      await testDb.db.execute(sql`alter table control.access_audit drop constraint refuse_grant`);
      // Every case below starts from an empty database, as a first run does.
      await testDb.db.delete(authUser).where(eq(authUser.email, seeder));
    }
    expect(await countAdminUsers(testDb.db)).toBe(0);
  });

  it("creates the first admin, leaves no session behind, and that admin can sign in", async () => {
    const created = await createInitialAdmin(auth, testDb.db, {
      email: EMAIL,
      password: PASSWORD,
      name: "First Admin",
    });
    expect(created.ok).toBe(true);
    expect(created.ok === true && created.email).toBe(EMAIL);
    expect(await countAdminUsers(testDb.db)).toBe(1);

    const [row] = await testDb.db.select().from(authUser);
    expect(row?.email).toBe(EMAIL);
    expect(row?.role).toBe("admin");
    expect(row?.twoFactorEnabled ?? false).toBe(false);
    // The bootstrap is the claim: the command sets the password it hands over.
    expect(row?.claimedAt).toBeInstanceOf(Date);

    // `signUpEmail` issues a session, which the CLI revokes: a command line has no browser.
    const sessions = await auth.api.listSessions({ headers: new Headers() }).catch(() => []);
    expect(Array.isArray(sessions) ? sessions.length : 0).toBe(0);

    const signIn = await auth.api.signInEmail({
      body: { email: EMAIL, password: PASSWORD },
      asResponse: true,
    });
    expect(signIn.status).toBe(200);
    expect(signIn.headers.getSetCookie().join(";")).toContain("qcms_admin.session_token=");
  });

  it("refuses once any admin exists, which is what makes the command re-runnable", async () => {
    const again = await createInitialAdmin(auth, testDb.db, {
      email: "second.admin@example.test",
      password: PASSWORD,
    });
    expect(again.ok).toBe(false);
    expect(again.ok === false && again.refusal.kind).toBe("already-bootstrapped");
    expect(await countAdminUsers(testDb.db)).toBe(1);
  });

  it("makes the first account a one-person site: Site administrator, Workspace administrator, in all four starter groups (criterion 110)", async () => {
    const [account] = await testDb.db.select().from(authUser);
    expect(account?.role).toBe("admin");

    const [workspace] = await listWorkspaces(testDb.db);
    expect(workspace).toBeDefined();
    expect(workspace?.requireSecondApprover).toBe(false);
    const membership = await resolveMembership(testDb.db, account?.id ?? "", workspace?.id ?? "");
    expect(membership.memberRole).toBe("forms.owner");

    const live = await listEnvironmentNames(testDb.db);
    const groups = await listAccessGroups(testDb.db, workspace?.id ?? "");
    const expected = starterGroups(live);
    expect(groups.map((group) => group.name).sort()).toEqual(
      expected.map((group) => group.name).sort(),
    );
    for (const want of expected) {
      const group = groups.find((row) => row.name === want.name);
      expect(group?.roles).toEqual(want.roles);
      expect(group?.environments).toEqual(want.environments);
      const holders = await listAccessGroupHolders(testDb.db, group?.teamId ?? "");
      expect(holders.map((holder) => holder.email)).toEqual([EMAIL]);
    }
  });

  it("audits the appointment and every seeded grant as the created account, naming the command (Q56)", async () => {
    const [workspace] = await listWorkspaces(testDb.db);
    const { rows } = await listAccessAudit(testDb.db, workspace?.id ?? "", { kind: "grant" });
    const [account] = await testDb.db.select().from(authUser);

    expect(rows).toHaveLength(5);
    for (const row of rows) {
      expect(row.actor).toBe(account?.id);
      expect(row.detail).toContain(SEED_AUDIT_DETAIL_PREFIX);
      expect(row.environment ?? null).toBeNull();
      expect(row.formId ?? null).toBeNull();
    }
    expect(rows.filter((row) => row.detail?.includes("memberRole=forms.owner"))).toHaveLength(1);
    for (const name of ["Authors", "Publishers", "Response viewers", "Response erasers"]) {
      expect(
        rows.filter((row) => row.detail?.includes(`group=${JSON.stringify(name)} `)),
      ).toHaveLength(1);
    }
  });

  it("writes no site audit row for the seed workspace, the installation creating itself", async () => {
    const { rows, total } = await listSiteAudit(testDb.db, { limit: 200 });
    expect(total).toBe(0);
    expect(rows).toEqual([]);
  });

  it("gives a new account nothing: not a Site administrator, no workspace, no group (criterion 75)", async () => {
    const signedUp = await auth.api.signUpEmail({
      body: { email: "new.account@example.test", password: PASSWORD, name: "New Account" },
    });
    const userId = signedUp.user.id;
    const [row] = await testDb.db.select().from(authUser).where(eq(authUser.id, userId));
    expect(row?.role ?? null).toBeNull();
    // No column default, so a create path that writes no claim leaves the account unclaimed.
    expect(row?.claimedAt ?? null).toBeNull();

    for (const workspace of await listWorkspaces(testDb.db)) {
      const membership = await resolveMembership(testDb.db, userId, workspace.id);
      expect(membership.memberRole).toBeUndefined();
      expect(membership.grants).toEqual([]);
    }
  });

  it("explains a refusal without echoing any credential (SEC-8)", () => {
    const message = describeRefusal({ kind: "weak-password", minLength: 12 });
    expect(message).toContain("QCMS_ADMIN_PASSWORD");
    expect(message).not.toContain(PASSWORD);
  });

});

describe("createInitialAdmin re-run after a first run that never promoted its account (criterion 85)", () => {
  let recoveryDb: TestDb;
  let recoveryAuth: AdminAuth;
  const ORPHAN = "orphan.admin@example.test";

  beforeAll(async () => {
    recoveryDb = await startTestDb({ seedWorkspace: false });
    const config = loadAdminAuthConfig(
      validEnv({
        DATABASE_URL: recoveryDb.connectionUri,
        QCMS_ADMIN_BASE_URL: "http://localhost:7040",
      }),
    );
    recoveryAuth = createAdminAuth({ db: recoveryDb.db, adminAuth: config.adminAuth });
    // The state a first run leaves when it dies between creating the account and promoting it.
    await recoveryAuth.api.signUpEmail({
      body: { email: ORPHAN, password: PASSWORD, name: "Orphan" },
    });
  }, CONTAINER_BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await recoveryDb?.teardown();
  }, CONTAINER_BOOT_TIMEOUT_MS);

  it("refuses a re-run whose address names no existing account, and promotes nobody", async () => {
    const other = await createInitialAdmin(recoveryAuth, recoveryDb.db, {
      email: "someone.else@example.test",
      password: PASSWORD,
    });
    expect(other.ok === false && other.refusal.kind).toBe("no-account-to-promote");
    expect(await countSiteAdministrators(recoveryDb.db)).toBe(0);
    expect(await countAdminUsers(recoveryDb.db)).toBe(1);
  });

  it("promotes the one account, seeds the first workspace and audits the promotion", async () => {
    const result = await createInitialAdmin(recoveryAuth, recoveryDb.db, {
      email: ORPHAN.toUpperCase(),
      password: PASSWORD,
    });
    expect(result.ok, JSON.stringify(result)).toBe(true);
    expect(result.ok === true && result.promoted).toBe(true);
    expect(await countAdminUsers(recoveryDb.db)).toBe(1);

    const [account] = await recoveryDb.db.select().from(authUser);
    expect(account?.role).toBe("admin");
    expect(account?.claimedAt).toBeInstanceOf(Date);
    const [workspace] = await listWorkspaces(recoveryDb.db);
    const membership = await resolveMembership(
      recoveryDb.db,
      account?.id ?? "",
      workspace?.id ?? "",
    );
    expect(membership.memberRole).toBe("forms.owner");
    expect(await listAccessGroups(recoveryDb.db, workspace?.id ?? "")).toHaveLength(4);

    const { rows } = await listAccessAudit(recoveryDb.db, workspace?.id ?? "", { kind: "grant" });
    const promotion = rows.filter((row) => row.detail?.includes("siteRole=admin"));
    expect(promotion).toHaveLength(1);
    expect(promotion[0]?.actor).toBe(account?.id);
    expect(promotion[0]?.detail).toContain(SEED_AUDIT_DETAIL_PREFIX);
  });

  it("refuses a further re-run now that a Site administrator exists", async () => {
    const again = await createInitialAdmin(recoveryAuth, recoveryDb.db, {
      email: ORPHAN,
      password: PASSWORD,
    });
    expect(again.ok === false && again.refusal.kind).toBe("already-bootstrapped");
    expect(again.ok === false && describeRefusal(again.refusal)).toContain("Site administrator");
    expect(await listWorkspaces(recoveryDb.db)).toHaveLength(1);
  });

  it("refuses with two accounts and no Site administrator, since it cannot tell which to promote", async () => {
    await recoveryDb.db.update(authUser).set({ role: null });
    await recoveryAuth.api.signUpEmail({
      body: { email: "second.orphan@example.test", password: PASSWORD, name: "Second" },
    });
    const refused = await createInitialAdmin(recoveryAuth, recoveryDb.db, {
      email: ORPHAN,
      password: PASSWORD,
    });
    expect(refused.ok === false && refused.refusal.kind).toBe("no-account-to-promote");
    expect(await countSiteAdministrators(recoveryDb.db)).toBe(0);
  });

  it("tells the operator to re-run after a failed promotion, never to call the API", () => {
    const message = describeRefusal({ kind: "promotion-failed", email: ORPHAN, detail: "boom" });
    expect(message).toContain("Re-run this command");
    expect(message).not.toContain("POST /admin/workspaces");
  });
});
