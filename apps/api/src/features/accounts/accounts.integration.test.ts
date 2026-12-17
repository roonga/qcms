import {
  authSession,
  authTwoFactor,
  authUser,
  issueSignInLink,
  listSiteAudit,
  lockAccount,
  signInLinks,
} from "@roonga/qcms-db";
import { CONTAINER_BOOT_TIMEOUT_MS, startTestDb, type TestDb } from "@roonga/qcms-db/testing";
import { and, eq, isNull } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createApp } from "../../app.js";
import type { Deps } from "../../deps.js";
import { ADMIN_SESSION_HEADER } from "../../middleware/admin-auth.js";
import { appGroups } from "../../registrars.js";
import { BREACH_LOOKUP_FAILED_CODE, BREACH_LOOKUP_TIMEOUT_MS } from "../auth/instance.js";
import {
  freshTotpCode,
  internalTokenFor,
  makeDeps,
  seedAdminSession,
  validEnv,
} from "../../test-support.js";
import type { Mailer, MailMessage } from "../email/mailer.js";
import { SIGN_IN_LINK_TTL_HOURS } from "../email/templates.js";
import { claimAfterFactorVerified } from "./claim.js";
import { mintSignInToken, signInTokenHash } from "./tokens.js";

// A real clock, as in `auth.integration.test.ts`: better-auth stamps the rows it writes
// with wall time, and this suite signs accounts in through the library.

const ALL = { public: true, internal: true, admin: true } as const;

/** Generated per run: a literal password is a hard-coded credential the lint gate flags. */
function freshPassword(): string {
  return `fixture-${Buffer.from(crypto.getRandomValues(new Uint8Array(18))).toString("base64url")}`;
}

const RELAY = {
  QCMS_SMTP_HOST: "smtp.example.test",
  QCMS_SMTP_FROM: "QCMS <no-reply@example.test>",
};

/**
 * A claim hashes a password and then verifies it to sign in, which is two deliberately slow
 * derivations; five seconds is not a realistic budget for one on a loaded machine.
 */
const CLAIM_TIMEOUT_MS = 30_000;

/**
 * A replacement's narrative needs more codes from one secret than the helper can mint inside a
 * single time step, so it waits out a real 30-second boundary: where in that window the test
 * starts decides whether it runs for fifteen seconds or forty-five (issue 604).
 */
const REPLACEMENT_TIMEOUT_MS = 120_000;

/** The verify's own bound, per account, for the life of one hold (`me-route.ts`). */
const REPLACEMENT_VERIFY_TRIES = 10;

const HIBP_PREFIX = "https://api.pwnedpasswords.com/range/";

async function sha1Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

/**
 * Stand in for the corpus so the suite depends on no live third party, and record every
 * prefix asked for, which is what proves the lookup ran at all.
 */
function stubCorpus(breached: readonly string[]): { prefixes: string[]; restore: () => void } {
  const prefixes: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.startsWith(HIBP_PREFIX)) return original(input, init);
    prefixes.push(url.slice(HIBP_PREFIX.length));
    const lines = [...breached.map((hash) => `${hash.slice(5)}:42`), `${"0".repeat(35)}:0`];
    return new Response(lines.join("\r\n"), { status: 200 });
  };
  return {
    prefixes,
    restore: () => {
      globalThis.fetch = original;
    },
  };
}

/** A corpus that never answers until it is restored, when every pending lookup rejects. */
function hangCorpus(): { restore: () => void } {
  const original = globalThis.fetch;
  const pending: ((reason: Error) => void)[] = [];
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.startsWith(HIBP_PREFIX)) return original(input, init);
    return new Promise<Response>((_resolve, reject) => {
      pending.push(reject);
    });
  };
  return {
    restore: () => {
      globalThis.fetch = original;
      for (const reject of pending) reject(new TypeError("fetch failed"));
    },
  };
}

let testDb: TestDb;
let deps: Deps;
let app: ReturnType<typeof createApp>;
/** A second composition over the same database, with no relay configured at all. */
let mailless: ReturnType<typeof createApp>;
/** A third with the SEC-1 breach check on, which is the shipped default. */
let breachChecked: ReturnType<typeof createApp>;
/** A fourth with the second-factor escape hatch on, which never relaxes a claim. */
let factorOptional: ReturnType<typeof createApp>;
let internalToken: string;
let adminOrigin: string;
let siteAdminToken = "";
let workspaceAdminToken = "";
let workspaceId = "";
let editorGroupId = "";

const mailbox: MailMessage[] = [];

const recordingMailer: Mailer = {
  configured: true,
  send: (message) => {
    mailbox.push(message);
    return Promise.resolve({ ok: true });
  },
};

function adminHeaders(token: string): Record<string, string> {
  return {
    "x-qcms-internal-token": internalToken,
    [ADMIN_SESSION_HEADER]: token,
    "content-type": "application/json",
  };
}

async function adminGet(path: string, token: string): Promise<Response> {
  return app.request(path, { headers: adminHeaders(token) });
}

async function adminPost(path: string, token: string, body: unknown = {}): Promise<Response> {
  return app.request(path, {
    method: "POST",
    headers: adminHeaders(token),
    body: JSON.stringify(body),
  });
}

async function adminPut(path: string, token: string, body: unknown): Promise<Response> {
  return app.request(path, {
    method: "PUT",
    headers: adminHeaders(token),
    body: JSON.stringify(body),
  });
}

async function adminDelete(path: string, token: string): Promise<Response> {
  return app.request(path, { method: "DELETE", headers: adminHeaders(token) });
}

async function errorCodeOf(response: Response): Promise<string> {
  const body = (await response.json()) as { error?: { code?: string } };
  return body.error?.code ?? "";
}

function authHeaders(cookie?: string): Record<string, string> {
  return {
    "x-qcms-internal-token": internalToken,
    origin: adminOrigin,
    "content-type": "application/json",
    ...(cookie === undefined ? {} : { cookie }),
  };
}

async function authPost(path: string, body: unknown, cookie?: string): Promise<Response> {
  return app.request(`/api/auth${path}`, {
    method: "POST",
    headers: authHeaders(cookie),
    body: JSON.stringify(body),
  });
}

function cookieHeader(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .filter((value): value is string => value !== undefined && value !== "")
    .join("; ");
}

/** The token in the message's own body, which is the only place it exists. */
function tokenFromNewestMessage(): string {
  const message = mailbox.at(-1);
  if (message === undefined) throw new Error("no message was sent");
  const match = /\/claim\?token=([A-Za-z0-9._~%-]+)/.exec(message.text);
  if (match?.[1] === undefined) throw new Error(`no claim link in the message: ${message.text}`);
  return decodeURIComponent(match[1]);
}

async function createAccount(email: string): Promise<{ userId: string; token: string }> {
  const response = await adminPost("/admin/accounts", siteAdminToken, { email });
  expect(response.status, await response.clone().text()).toBe(201);
  const { account } = (await response.json()) as { account: { userId: string } };
  return { userId: account.userId, token: tokenFromNewestMessage() };
}

async function liveSessionTokenFor(userId: string): Promise<string> {
  const rows = await testDb.db
    .select({ token: authSession.token })
    .from(authSession)
    .where(eq(authSession.userId, userId));
  const newest = rows.at(-1)?.token;
  if (newest === undefined) throw new Error("no session was minted");
  return newest;
}

async function sessionTokensFor(userId: string): Promise<string[]> {
  const rows = await testDb.db
    .select({ token: authSession.token })
    .from(authSession)
    .where(eq(authSession.userId, userId));
  return rows.map((row) => row.token);
}

/** The session token a cookie header carries, without the signature better-auth appends. */
function sessionTokenOf(cookie: string): string {
  const match = /session_token=([^;]+)/.exec(cookie);
  if (match?.[1] === undefined) throw new Error(`no session cookie in: ${cookie}`);
  return decodeURIComponent(match[1]).split(".")[0] ?? "";
}

/**
 * Drive the claim to completion: the password, then the factor that finishes it. The
 * cookie is carried forward step by step, because verifying the factor replaces the
 * session the claim minted.
 */
async function finishClaim(
  token: string,
  password: string,
): Promise<{ cookie: string; backupCodes: readonly string[]; secret: string }> {
  const claimed = await authPost("/claim", { token, password });
  expect(claimed.status, await claimed.clone().text()).toBe(200);
  let cookie = cookieHeader(claimed);

  const enabled = await authPost("/two-factor/enable", { password }, cookie);
  expect(enabled.status, await enabled.clone().text()).toBe(200);
  const { totpURI, backupCodes } = (await enabled.json()) as {
    totpURI: string;
    backupCodes: string[];
  };
  cookie = cookieHeader(enabled) === "" ? cookie : cookieHeader(enabled);

  const secret = new URL(totpURI).searchParams.get("secret") ?? "";
  const verified = await authPost(
    "/two-factor/verify-totp",
    { code: await freshTotpCode(secret) },
    cookie,
  );
  expect(verified.status, await verified.clone().text()).toBe(200);
  return {
    cookie: cookieHeader(verified) === "" ? cookie : cookieHeader(verified),
    backupCodes,
    secret,
  };
}

async function accountRow(userId: string): Promise<typeof authUser.$inferSelect> {
  const [row] = await testDb.db.select().from(authUser).where(eq(authUser.id, userId));
  if (row === undefined) throw new Error("no such account");
  return row;
}

async function siteAuditDetails(subject: string): Promise<string[]> {
  const { rows } = await listSiteAudit(testDb.db, { limit: 200 });
  return rows.filter((row) => row.subject === subject).map((row) => row.detail ?? "");
}

async function factorRow(userId: string): Promise<typeof authTwoFactor.$inferSelect | undefined> {
  const [row] = await testDb.db
    .select()
    .from(authTwoFactor)
    .where(eq(authTwoFactor.userId, userId));
  return row;
}

/** A vendor refusal arrives as the library's own body, not the QCMS error envelope. */
async function vendorCodeOf(response: Response): Promise<string> {
  const body = (await response.json()) as { code?: string };
  return body.code ?? "";
}

beforeAll(async () => {
  testDb = await startTestDb();
  const env = validEnv({ DATABASE_URL: testDb.connectionUri, ...RELAY });
  deps = makeDeps({
    db: testDb.db,
    env,
    clock: { now: () => new Date() },
    mailer: recordingMailer,
  });
  app = createApp(deps, ALL, { groups: appGroups });
  // The same environment with the relay removed, so the two compositions share this
  // suite's internal token and auth secret and differ only in whether mail is configured.
  const withoutRelay = { ...env, QCMS_SMTP_HOST: undefined, QCMS_SMTP_FROM: undefined };
  mailless = createApp(
    makeDeps({ db: testDb.db, env: withoutRelay, clock: { now: () => new Date() } }),
    ALL,
    { groups: appGroups },
  );
  breachChecked = createApp(
    makeDeps({
      db: testDb.db,
      env: { ...env, QCMS_ADMIN_PASSWORD_BREACH_CHECK: "true" },
      clock: { now: () => new Date() },
      mailer: recordingMailer,
    }),
    ALL,
    { groups: appGroups },
  );
  factorOptional = createApp(
    makeDeps({
      db: testDb.db,
      env: { ...env, QCMS_ADMIN_2FA: "optional" },
      clock: { now: () => new Date() },
      mailer: recordingMailer,
    }),
    ALL,
    { groups: appGroups },
  );
  internalToken = internalTokenFor(deps.config);
  adminOrigin = deps.config.adminAuth.baseUrl;

  const at = new Date();
  const siteAdmin = await seedAdminSession(testDb.db, {
    label: "site",
    at,
    siteAdministrator: true,
  });
  siteAdminToken = siteAdmin.token;
  const workspaceAdmin = await seedAdminSession(testDb.db, {
    label: "wsadmin",
    at,
    owner: true,
    grants: ["forms.editor"],
  });
  workspaceAdminToken = workspaceAdmin.token;

  const groups = await adminGet("/admin/workspaces", siteAdminToken);
  const { workspaces } = (await groups.json()) as { workspaces: { workspaceId: string }[] };
  workspaceId = workspaces[0]?.workspaceId ?? "";
  const listed = await adminGet(`/admin/workspaces/${workspaceId}/access-groups`, siteAdminToken);
  const { groups: accessGroups } = (await listed.json()) as {
    groups: { teamId: string; roles: string[] }[];
  };
  editorGroupId = accessGroups.find((group) => group.roles.includes("forms.editor"))?.teamId ?? "";
  expect(editorGroupId).not.toBe("");
}, CONTAINER_BOOT_TIMEOUT_MS);

afterAll(async () => {
  await testDb?.teardown();
}, CONTAINER_BOOT_TIMEOUT_MS);

describe("creating an account (criteria 50, 51)", () => {
  it("is refused while outbound email is not configured", async () => {
    const refused = await mailless.request("/admin/accounts", {
      method: "POST",
      headers: adminHeaders(siteAdminToken),
      body: JSON.stringify({ email: "mailless@example.test" }),
    });
    expect(refused.status).toBe(409);
    expect((await refused.json()) as { error: { code: string } }).toMatchObject({
      error: { code: "MAIL_NOT_CONFIGURED" },
    });
    const [row] = await testDb.db
      .select()
      .from(authUser)
      .where(eq(authUser.email, "mailless@example.test"));
    expect(row).toBeUndefined();
  });

  it("emails a single-use link and shows it to nobody", async () => {
    const before = mailbox.length;
    const response = await adminPost("/admin/accounts", siteAdminToken, {
      email: "Ada@Example.test",
      name: "Ada",
    });
    expect(response.status).toBe(201);
    const body = (await response.json()) as {
      account: { userId: string; email: string; status: string; role: string };
      delivery: string;
    };
    expect(body.account.email).toBe("ada@example.test");
    expect(body.account.status).toBe("unclaimed");
    expect(body.account.role).toBe("member");
    expect(body.delivery).toBe("sent");

    expect(mailbox).toHaveLength(before + 1);
    const message = mailbox.at(-1);
    expect(message?.to).toBe("ada@example.test");
    const token = tokenFromNewestMessage();
    expect(JSON.stringify(body)).not.toContain(token);

    const row = await accountRow(body.account.userId);
    expect(row.claimedAt).toBeNull();
    expect(row.disabledAt).toBeNull();
    expect(row.role).toBeNull();
  });

  it("keeps only the digest at rest, with a 72-hour expiry and an unused flag", async () => {
    const created = await createAccount("digest@example.test");
    const [link] = await testDb.db
      .select()
      .from(signInLinks)
      .where(eq(signInLinks.userId, created.userId));
    expect(link?.tokenHash).toBe(await signInTokenHash(created.token));
    expect(JSON.stringify(link)).not.toContain(created.token);
    expect(link?.usedAt).toBeNull();
    expect(link?.delivery).toBe("sent");
    const hours =
      ((link?.expiresAt.getTime() ?? 0) - (link?.createdAt.getTime() ?? 0)) / (60 * 60 * 1000);
    expect(Math.round(hours)).toBe(SIGN_IN_LINK_TTL_HOURS);
  });

  it("writes a create row to the site audit that carries no token", async () => {
    const created = await createAccount("audited@example.test");
    const details = await siteAuditDetails(created.userId);
    expect(details).toContain("act=create");
    expect(details.join(" ")).not.toContain(created.token);
  });

  it("refuses a second account on the same address, ignoring case", async () => {
    await createAccount("twice@example.test");
    const again = await adminPost("/admin/accounts", siteAdminToken, {
      email: "TWICE@example.test",
    });
    expect(again.status).toBe(409);
    expect((await again.json()) as { error: { code: string } }).toMatchObject({
      error: { code: "ACCOUNT_EXISTS" },
    });
  });
});

describe("claiming an account (criteria 52, 53, 54)", { timeout: CLAIM_TIMEOUT_MS }, () => {
  it("holds nothing until the factor is verified, then holds its grants", async () => {
    const password = freshPassword();
    const created = await createAccount("claimer@example.test");

    const claimed = await authPost("/claim", { token: created.token, password });
    expect(claimed.status).toBe(200);
    expect((await accountRow(created.userId)).claimedAt).toBeNull();

    // A session exists, and it reaches no admin route at all while the claim is unfinished.
    const halfway = await liveSessionTokenFor(created.userId);
    expect((await adminGet("/admin/me/access", halfway)).status).toBe(401);

    const cookie = cookieHeader(claimed);
    const enabled = await authPost("/two-factor/enable", { password }, cookie);
    expect(enabled.status).toBe(200);
    const { totpURI } = (await enabled.json()) as { totpURI: string };
    const secret = new URL(totpURI).searchParams.get("secret") ?? "";
    const verified = await authPost(
      "/two-factor/verify-totp",
      { code: await freshTotpCode(secret) },
      cookieHeader(enabled) === "" ? cookie : cookieHeader(enabled),
    );
    expect(verified.status).toBe(200);

    expect((await accountRow(created.userId)).claimedAt).toBeInstanceOf(Date);
    expect(await siteAuditDetails(created.userId)).toContain("act=claim");
    const usable = await liveSessionTokenFor(created.userId);
    expect((await adminGet("/admin/me/access", usable)).status).toBe(200);
  });

  it("refuses the link a second time", async () => {
    const created = await createAccount("reuse@example.test");
    await finishClaim(created.token, freshPassword());
    const again = await authPost("/claim", { token: created.token, password: freshPassword() });
    expect(again.status).toBe(400);
    expect((await again.json()) as { error: { code: string } }).toMatchObject({
      error: { code: "CLAIM_LINK_REFUSED" },
    });
  });

  it("refuses a link more than 72 hours old", async () => {
    const created = await createAccount("stale@example.test");
    await testDb.db
      .update(signInLinks)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(signInLinks.userId, created.userId));
    const claimed = await authPost("/claim", { token: created.token, password: freshPassword() });
    expect(claimed.status).toBe(400);
    expect(await errorCodeOf(claimed)).toBe("CLAIM_LINK_REFUSED");
    expect((await accountRow(created.userId)).claimedAt).toBeNull();
  });

  it(
    "answers a reset link as a reset, never as a creation",
    async () => {
      const created = await createAccount("wrong.purpose@example.test");
      const password = freshPassword();
      const claimed = await authPost("/claim", { token: created.token, password });
      expect(claimed.status, await claimed.clone().text()).toBe(200);

      const other = mintSignInToken();
      await issueSignInLink(testDb.db, {
        userId: created.userId,
        tokenHash: await signInTokenHash(other),
        purpose: "reset",
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        issuedBy: created.userId,
        now: new Date(),
      });
      // A reset that kept the password only signs in with it, so this one sets nothing, and
      // a wrong password spends the link.
      const replaced = await authPost("/claim", { token: other, password: freshPassword() });
      expect(replaced.status).toBe(400);
      expect(await errorCodeOf(replaced)).toBe("CLAIM_PASSWORD_INCORRECT");
      expect((await accountRow(created.userId)).claimedAt).toBeNull();
      const spent = await authPost("/claim", { token: other, password });
      expect(await errorCodeOf(spent)).toBe("CLAIM_LINK_REFUSED");

      const next = mintSignInToken();
      await issueSignInLink(testDb.db, {
        userId: created.userId,
        tokenHash: await signInTokenHash(next),
        purpose: "reset",
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        issuedBy: created.userId,
        now: new Date(),
      });
      const kept = await authPost("/claim", { token: next, password });
      expect(kept.status, await kept.clone().text()).toBe(200);
    },
    CLAIM_TIMEOUT_MS,
  );

  it(
    "never lets a creation link set a password over one a reset kept",
    async () => {
      const created = await createAccount("creation.after.reset@example.test");
      const password = freshPassword();
      const claimed = await authPost("/claim", { token: created.token, password });
      expect(claimed.status, await claimed.clone().text()).toBe(200);

      for (const purpose of ["reset", "account-created"] as const) {
        const token = mintSignInToken();
        await issueSignInLink(testDb.db, {
          userId: created.userId,
          tokenHash: await signInTokenHash(token),
          purpose,
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
          issuedBy: created.userId,
          now: new Date(),
        });
        if (purpose === "reset") continue;
        const replaced = await authPost("/claim", { token, password: freshPassword() });
        expect(replaced.status).toBe(400);
        expect(await errorCodeOf(replaced)).toBe("CLAIM_LINK_REFUSED");
      }

      const next = mintSignInToken();
      await issueSignInLink(testDb.db, {
        userId: created.userId,
        tokenHash: await signInTokenHash(next),
        purpose: "reset",
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        issuedBy: created.userId,
        now: new Date(),
      });
      const kept = await authPost("/claim", { token: next, password });
      expect(kept.status, await kept.clone().text()).toBe(200);
    },
    CLAIM_TIMEOUT_MS,
  );

  it("refuses an unknown token and never consumes anything", async () => {
    const claimed = await authPost("/claim", {
      token: "not-a-token-that-was-ever-issued",
      password: freshPassword(),
    });
    expect(claimed.status).toBe(400);
  });

  describe("the hint the link carries (issue 1319)", () => {
    async function resetLinkFor(userId: string): Promise<string> {
      const token = mintSignInToken();
      await issueSignInLink(testDb.db, {
        userId,
        tokenHash: await signInTokenHash(token),
        purpose: "reset",
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        issuedBy: userId,
        now: new Date(),
      });
      return token;
    }

    it("is read by no endpoint: nothing tells a caller what a live link is for", async () => {
      const created = await createAccount("hint.noroute@example.test");
      const probe = await authPost("/claim/context", { token: created.token });
      expect(probe.status).toBe(404);
    });

    it(
      "admits a factor-only reset whose carried hint matches the record",
      async () => {
        const created = await createAccount("hint.match@example.test");
        const password = freshPassword();
        expect((await authPost("/claim", { token: created.token, password })).status).toBe(200);

        const token = await resetLinkFor(created.userId);
        const claimed = await authPost("/claim", {
          token,
          password,
          purpose: "reset",
          passwordUse: "verify",
        });
        expect(claimed.status, await claimed.clone().text()).toBe(200);
      },
      CLAIM_TIMEOUT_MS,
    );

    it(
      "refuses a tampered hint with the one refusal, and leaves the link live",
      async () => {
        const created = await createAccount("hint.tampered@example.test");
        const password = freshPassword();
        expect((await authPost("/claim", { token: created.token, password })).status).toBe(200);
        const token = await resetLinkFor(created.userId);

        // Drawn as a link that sets a password, so the person would be asked for a new one.
        for (const hint of [
          { purpose: "account-created", passwordUse: "set" },
          { purpose: "reset", passwordUse: "set" },
          { purpose: "reactivated", passwordUse: "verify" },
        ]) {
          const refused = await authPost("/claim", { token, password, ...hint });
          expect(refused.status, JSON.stringify(hint)).toBe(400);
          expect(await errorCodeOf(refused)).toBe("CLAIM_LINK_REFUSED");
        }

        // Every refusal above rolled back, so the link the person was sent still works.
        const claimed = await authPost("/claim", {
          token,
          password,
          purpose: "reset",
          passwordUse: "verify",
        });
        expect(claimed.status, await claimed.clone().text()).toBe(200);
      },
      CLAIM_TIMEOUT_MS,
    );

    it("refuses a hint swapped in from another live link", async () => {
      const creation = await createAccount("hint.swap.creation@example.test");
      const other = await createAccount("hint.swap.other@example.test");
      const otherReset = await resetLinkFor(other.userId);

      // The creation link, drawn as the other account's reset link.
      const refused = await authPost("/claim", {
        token: creation.token,
        password: freshPassword(),
        purpose: "reset",
        passwordUse: "verify",
      });
      expect(refused.status).toBe(400);
      expect(await errorCodeOf(refused)).toBe("CLAIM_LINK_REFUSED");
      expect(otherReset).not.toBe(creation.token);
    });

    it("admits a link that carries no hint, which is every link minted before it", async () => {
      const created = await createAccount("hint.legacy@example.test");
      const claimed = await authPost("/claim", { token: created.token, password: freshPassword() });
      expect(claimed.status, await claimed.clone().text()).toBe(200);
    });

    it("refuses a body carrying a hint that is not one of the two uses", async () => {
      const created = await createAccount("hint.body@example.test");
      const refused = await authPost("/claim", {
        token: created.token,
        password: freshPassword(),
        purpose: "account-created",
        passwordUse: "sideways",
      });
      expect(refused.status).toBe(400);
    });
  });

  it("refuses a link used from another account's session", async () => {
    const owner = await createAccount("owner.of.link@example.test");
    const other = await createAccount("other.claimer@example.test");
    const otherSignedIn = await finishClaim(other.token, freshPassword());

    const wrong = await authPost(
      "/claim",
      { token: owner.token, password: freshPassword() },
      otherSignedIn.cookie,
    );
    expect(wrong.status).toBe(400);
    expect((await accountRow(owner.userId)).claimedAt).toBeNull();
    // The link was not consumed, so its own account can still use it.
    const right = await authPost("/claim", { token: owner.token, password: freshPassword() });
    expect(right.status).toBe(200);
  });

  it("refuses a password the length rule rejects, leaving the link usable", async () => {
    const created = await createAccount("weak@example.test");
    const short = await authPost("/claim", { token: created.token, password: "short" });
    expect(short.status).toBe(400);
    const password = freshPassword();
    expect((await authPost("/claim", { token: created.token, password })).status).toBe(200);
  });

  it("always needs the second factor, and the escape hatch does not stand in for it", async () => {
    const password = freshPassword();
    const created = await createAccount("optional.factor@example.test");
    const claimed = await factorOptional.request("/api/auth/claim", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ token: created.token, password }),
    });
    expect(claimed.status, await claimed.clone().text()).toBe(200);
    expect((await accountRow(created.userId)).claimedAt).toBeNull();
    expect(await siteAuditDetails(created.userId)).not.toContain("act=claim");

    // Read back through the same composition, so the only thing refusing this session
    // is the claim the hatch did not write.
    const session = await liveSessionTokenFor(created.userId);
    const refused = await factorOptional.request("/admin/me/access", {
      headers: adminHeaders(session),
    });
    expect(refused.status).toBe(401);
  });

  it("completes a claim whose write did not land, on the next sign-in and factor check", async () => {
    const password = freshPassword();
    const created = await createAccount("late.claim@example.test");
    const { secret } = await finishClaim(created.token, password);

    // The state a failed claim write leaves behind: the factor is enrolled and nothing
    // on the account says so.
    await testDb.db
      .update(authUser)
      .set({ claimedAt: null })
      .where(eq(authUser.id, created.userId));
    await testDb.db.delete(authSession).where(eq(authSession.userId, created.userId));

    const signedIn = await authPost("/sign-in/email", {
      email: "late.claim@example.test",
      password,
    });
    expect(signedIn.status).toBe(200);
    const verified = await authPost(
      "/two-factor/verify-totp",
      { code: await freshTotpCode(secret) },
      cookieHeader(signedIn),
    );
    expect(verified.status, await verified.clone().text()).toBe(200);
    expect((await accountRow(created.userId)).claimedAt).toBeInstanceOf(Date);
  });
});

describe("sessions minted before the factor", { timeout: CLAIM_TIMEOUT_MS }, () => {
  it("does not carry an earlier link's session into the account", async () => {
    const created = await createAccount("stale.session@example.test");
    const first = await authPost("/claim", { token: created.token, password: freshPassword() });
    expect(first.status, await first.clone().text()).toBe(200);
    const [stale] = await sessionTokensFor(created.userId);
    if (stale === undefined) throw new Error("the first claim minted no session");

    expect(
      (await adminPost(`/admin/accounts/${created.userId}/sign-in-link`, siteAdminToken)).status,
    ).toBe(200);
    const { cookie } = await finishClaim(tokenFromNewestMessage(), freshPassword());
    expect((await accountRow(created.userId)).claimedAt).toBeInstanceOf(Date);

    expect(await sessionTokensFor(created.userId)).not.toContain(stale);
    expect((await adminGet("/admin/me/access", stale)).status).toBe(401);

    const kept = sessionTokenOf(cookie);
    expect(await sessionTokensFor(created.userId)).toEqual([kept]);
    expect((await adminGet("/admin/me/access", kept)).status).toBe(200);
  });

  it("revokes a password sign-in made before the factor was enrolled", async () => {
    const password = freshPassword();
    const created = await createAccount("early.sign-in@example.test");
    const claimed = await authPost("/claim", { token: created.token, password });
    expect(claimed.status, await claimed.clone().text()).toBe(200);
    const claiming = sessionTokenOf(cookieHeader(claimed));

    const early = await authPost("/sign-in/email", {
      email: "early.sign-in@example.test",
      password,
    });
    expect(early.status, await early.clone().text()).toBe(200);
    const earlyToken = sessionTokenOf(cookieHeader(early));
    expect(earlyToken).not.toBe(claiming);
    expect(await sessionTokensFor(created.userId)).toContain(earlyToken);

    let cookie = cookieHeader(claimed);
    const enabled = await authPost("/two-factor/enable", { password }, cookie);
    expect(enabled.status, await enabled.clone().text()).toBe(200);
    const { totpURI } = (await enabled.json()) as { totpURI: string };
    cookie = cookieHeader(enabled) === "" ? cookie : cookieHeader(enabled);
    const secret = new URL(totpURI).searchParams.get("secret") ?? "";
    const verified = await authPost(
      "/two-factor/verify-totp",
      { code: await freshTotpCode(secret) },
      cookie,
    );
    expect(verified.status, await verified.clone().text()).toBe(200);
    expect((await accountRow(created.userId)).claimedAt).toBeInstanceOf(Date);

    expect(await sessionTokensFor(created.userId)).not.toContain(earlyToken);
    expect((await adminGet("/admin/me/access", earlyToken)).status).toBe(401);
    const kept = sessionTokenOf(cookieHeader(verified));
    expect(await sessionTokensFor(created.userId)).toEqual([kept]);
    expect((await adminGet("/admin/me/access", kept)).status).toBe(200);
  });
});

describe("claims at once", { timeout: CLAIM_TIMEOUT_MS }, () => {
  /** Well over the control pool's ten connections, which is what a held wait would exhaust. */
  const PARALLEL_CLAIMS = 25;
  const SETTLE_BOUND_MS = 20_000;

  async function withinBound<T>(work: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const bound = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`not settled within ${String(SETTLE_BOUND_MS)} ms`));
      }, SETTLE_BOUND_MS);
    });
    try {
      return await Promise.race([work, bound]);
    } finally {
      clearTimeout(timer);
    }
  }

  it("settles many claims on one live link, admits one, and leaves the pool answering", async () => {
    const created = await createAccount("parallel.claim@example.test");
    const claims = Promise.all(
      Array.from({ length: PARALLEL_CLAIMS }, () =>
        authPost("/claim", { token: created.token, password: freshPassword() }),
      ),
    );
    const during = await withinBound(adminGet("/admin/me/access", siteAdminToken));
    expect(during.status).toBe(200);

    const results = await withinBound(claims);
    const statuses = results.map((response) => response.status);
    expect(statuses.filter((status) => status === 200)).toHaveLength(1);
    expect(statuses.filter((status) => status === 400)).toHaveLength(PARALLEL_CLAIMS - 1);
    for (const refused of results.filter((response) => response.status === 400)) {
      expect(await errorCodeOf(refused)).toBe("CLAIM_LINK_REFUSED");
    }

    const after = await withinBound(adminGet("/admin/me/access", siteAdminToken));
    expect(after.status).toBe(200);
  });

  it("settles claims for more accounts than the pool holds, all of them admitted", async () => {
    // One at a time: each link is read back from the newest message.
    const accounts: { userId: string; token: string }[] = [];
    for (let index = 0; index < 12; index += 1) {
      accounts.push(await createAccount(`many.claims.${String(index)}@example.test`));
    }
    const results = await withinBound(
      Promise.all(
        accounts.map((account) =>
          authPost("/claim", { token: account.token, password: freshPassword() }),
        ),
      ),
    );
    expect(results.map((response) => response.status)).toEqual(accounts.map(() => 200));
    expect((await adminGet("/admin/me/access", siteAdminToken)).status).toBe(200);
  });

  it("writes no password for a claim refused behind a resend", async () => {
    const password = freshPassword();
    const created = await createAccount("refused.behind.resend@example.test");
    const fresh = mintSignInToken();

    let refused: Response | undefined;
    await testDb.db.transaction(async (tx) => {
      await lockAccount(tx, created.userId);
      await issueSignInLink(tx, {
        userId: created.userId,
        tokenHash: await signInTokenHash(fresh),
        purpose: "account-created",
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        issuedBy: created.userId,
        now: new Date(),
      });
      refused = await withinBound(authPost("/claim", { token: created.token, password }));
    });
    expect(refused?.status).toBe(400);
    if (refused !== undefined) expect(await errorCodeOf(refused)).toBe("CLAIM_LINK_REFUSED");

    const withRefused = await authPost("/sign-in/email", {
      email: "refused.behind.resend@example.test",
      password,
    });
    expect(withRefused.status).toBe(401);
    expect(await sessionTokensFor(created.userId)).toEqual([]);
    expect((await authPost("/claim", { token: fresh, password: freshPassword() })).status).toBe(
      200,
    );
  });
});

describe(
  "the claim needs the factor the verification proved",
  { timeout: CLAIM_TIMEOUT_MS },
  () => {
    it("is not written for an account with no enrolled factor", async () => {
      const created = await createAccount("no.factor.claim@example.test");
      const claimed = await authPost("/claim", { token: created.token, password: freshPassword() });
      expect(claimed.status, await claimed.clone().text()).toBe(200);

      await claimAfterFactorVerified(deps, created.userId, undefined);
      expect((await accountRow(created.userId)).claimedAt).toBeNull();
      expect(await siteAuditDetails(created.userId)).not.toContain("act=claim");
    });

    it("claims the account the verification completed for, never the session's under the hatch", async () => {
      const unclaimed = await createAccount("hatch.target@example.test");
      const claimed = await factorOptional.request("/api/auth/claim", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ token: unclaimed.token, password: freshPassword() }),
      });
      expect(claimed.status, await claimed.clone().text()).toBe(200);
      const targetCookie = cookieHeader(claimed);

      const otherPassword = freshPassword();
      const other = await createAccount("hatch.other@example.test");
      const { secret } = await finishClaim(other.token, otherPassword);
      const pending = await factorOptional.request("/api/auth/sign-in/email", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ email: "hatch.other@example.test", password: otherPassword }),
      });
      expect(pending.status, await pending.clone().text()).toBe(200);
      const pendingCookie = cookieHeader(pending)
        .split("; ")
        .filter((part) => part.includes("two_factor") && !part.endsWith("="))
        .join("; ");
      expect(pendingCookie).not.toBe("");

      // The race the vendor's own fallback opens: the target's session no longer resolves
      // by the time the vendor reads it, so it verifies the other account's pending cookie.
      const signedOut = await factorOptional.request("/api/auth/sign-out", {
        method: "POST",
        headers: authHeaders(targetCookie),
        body: "{}",
      });
      expect(signedOut.status, await signedOut.clone().text()).toBe(200);

      const verified = await factorOptional.request("/api/auth/two-factor/verify-totp", {
        method: "POST",
        headers: authHeaders(`${targetCookie}; ${pendingCookie}`),
        body: JSON.stringify({ code: await freshTotpCode(secret) }),
      });
      expect(verified.status, await verified.clone().text()).toBe(200);

      expect((await accountRow(unclaimed.userId)).claimedAt).toBeNull();
      expect(await siteAuditDetails(unclaimed.userId)).not.toContain("act=claim");
    });
  },
);

describe(
  "the SEC-1 breach lookup runs on the chosen password",
  { timeout: CLAIM_TIMEOUT_MS },
  () => {
    let corpus: { prefixes: string[]; restore: () => void } | undefined;

    afterEach(() => {
      corpus?.restore();
      corpus = undefined;
    });

    async function claimWithCheck(token: string, password: string): Promise<Response> {
      return breachChecked.request("/api/auth/claim", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ token, password }),
      });
    }

    it(
      "refuses a password the corpus holds and leaves the link unspent",
      async () => {
        const password = freshPassword();
        corpus = stubCorpus([await sha1Hex(password)]);
        const created = await createAccount("breached@example.test");

        const refused = await claimWithCheck(created.token, password);
        expect(refused.status).toBe(400);
        expect(await errorCodeOf(refused)).toBe("PASSWORD_COMPROMISED");
        expect(corpus.prefixes).toHaveLength(1);
        expect(corpus.prefixes[0]).toBe((await sha1Hex(password)).slice(0, 5));

        const [link] = await testDb.db
          .select()
          .from(signInLinks)
          .where(eq(signInLinks.userId, created.userId));
        expect(link?.usedAt).toBeNull();
        expect((await accountRow(created.userId)).claimedAt).toBeNull();
      },
      CLAIM_TIMEOUT_MS,
    );

    it("bounds a hung lookup: twelve claims answer 503, the API keeps answering, every link survives", async () => {
      const accounts: { userId: string; token: string }[] = [];
      for (let index = 0; index < 12; index += 1) {
        accounts.push(await createAccount(`hung.lookup.${String(index)}@example.test`));
      }
      const margin = 4_000;
      const hung = hangCorpus();
      try {
        const started = performance.now();
        const claims = Promise.all(
          accounts.map(async (account) => {
            const response = await claimWithCheck(account.token, freshPassword());
            return { status: response.status, code: await errorCodeOf(response) };
          }),
        );
        const access = await adminGet("/admin/me/access", siteAdminToken);
        const accessMs = performance.now() - started;
        const answered = await claims;
        const settledMs = performance.now() - started;

        expect(access.status).toBe(200);
        expect(accessMs).toBeLessThan(BREACH_LOOKUP_TIMEOUT_MS + margin);
        // The control pool holds ten connections, so twelve claims run in two waves.
        expect(settledMs).toBeLessThan(2 * BREACH_LOOKUP_TIMEOUT_MS + margin);
        expect(answered).toEqual(
          accounts.map(() => ({ status: 503, code: BREACH_LOOKUP_FAILED_CODE })),
        );
      } finally {
        hung.restore();
      }

      corpus = stubCorpus([]);
      const reclaimed = await Promise.all(
        accounts.map(async (account) => {
          const response = await claimWithCheck(account.token, freshPassword());
          return response.status;
        }),
      );
      expect(reclaimed).toEqual(accounts.map(() => 200));
    }, 90_000);

    it(
      "accepts a password the corpus does not hold, having asked",
      async () => {
        const password = freshPassword();
        corpus = stubCorpus([await sha1Hex(`other-${password}`)]);
        const created = await createAccount("not.breached@example.test");

        const claimed = await claimWithCheck(created.token, password);
        expect(claimed.status, await claimed.clone().text()).toBe(200);
        expect(corpus.prefixes).toHaveLength(1);

        const signedIn = await authPost("/sign-in/email", {
          email: "not.breached@example.test",
          password,
        });
        expect(signedIn.status).toBe(200);
      },
      CLAIM_TIMEOUT_MS,
    );
  },
);

describe("resending the link", { timeout: CLAIM_TIMEOUT_MS }, () => {
  const linkPath = (userId: string): string => `/admin/accounts/${userId}/sign-in-link`;

  async function liveLinkCount(userId: string): Promise<number> {
    const rows = await testDb.db
      .select()
      .from(signInLinks)
      .where(
        and(
          eq(signInLinks.userId, userId),
          isNull(signInLinks.usedAt),
          isNull(signInLinks.invalidatedAt),
        ),
      );
    return rows.length;
  }

  it(
    "invalidates the link before it",
    async () => {
      const created = await createAccount("resend@example.test");
      const resent = await adminPost(linkPath(created.userId), siteAdminToken);
      expect(resent.status).toBe(200);
      const fresh = tokenFromNewestMessage();
      expect(fresh).not.toBe(created.token);

      const stale = await authPost("/claim", { token: created.token, password: freshPassword() });
      expect(stale.status).toBe(400);
      expect((await authPost("/claim", { token: fresh, password: freshPassword() })).status).toBe(
        200,
      );
      expect(await siteAuditDetails(created.userId)).toContain("act=resend");
    },
    CLAIM_TIMEOUT_MS,
  );

  it("leaves one live link however many resends run at once", async () => {
    const created = await createAccount("parallel.resend@example.test");
    const results = await Promise.all(
      Array.from({ length: 6 }, () => adminPost(linkPath(created.userId), siteAdminToken)),
    );
    expect(results.map((response) => response.status)).toEqual([200, 200, 200, 200, 200, 200]);
    expect(await liveLinkCount(created.userId)).toBe(1);
  });

  it(
    "is refused once the account is claimed, and the link it crossed is dead",
    async () => {
      const password = freshPassword();
      const created = await createAccount("claimed.already@example.test");

      // The window the resend guard alone does not close: the password is set and the
      // factor is not, so the account is still unclaimed and a resend is still allowed.
      const claimed = await authPost("/claim", { token: created.token, password });
      expect(claimed.status, await claimed.clone().text()).toBe(200);
      const crossing = await adminPost(linkPath(created.userId), siteAdminToken);
      expect(crossing.status).toBe(200);
      const second = tokenFromNewestMessage();

      let cookie = cookieHeader(claimed);
      const enabled = await authPost("/two-factor/enable", { password }, cookie);
      expect(enabled.status, await enabled.clone().text()).toBe(200);
      const { totpURI } = (await enabled.json()) as { totpURI: string };
      cookie = cookieHeader(enabled) === "" ? cookie : cookieHeader(enabled);
      const secret = new URL(totpURI).searchParams.get("secret") ?? "";
      const verified = await authPost(
        "/two-factor/verify-totp",
        { code: await freshTotpCode(secret) },
        cookie,
      );
      expect(verified.status).toBe(200);
      expect((await accountRow(created.userId)).claimedAt).toBeInstanceOf(Date);

      // The claim killed it, so the password it was emailed for cannot be replaced.
      expect(await liveLinkCount(created.userId)).toBe(0);
      const replacement = freshPassword();
      const reused = await authPost("/claim", { token: second, password: replacement });
      expect(reused.status).toBe(400);
      expect(await errorCodeOf(reused)).toBe("CLAIM_LINK_REFUSED");

      const withNew = await authPost("/sign-in/email", {
        email: "claimed.already@example.test",
        password: replacement,
      });
      expect(withNew.status).toBe(401);
      const withOld = await authPost("/sign-in/email", {
        email: "claimed.already@example.test",
        password,
      });
      expect(withOld.status).toBe(200);

      expect((await adminPost(linkPath(created.userId), siteAdminToken)).status).toBe(409);
    },
    CLAIM_TIMEOUT_MS,
  );

  it("is refused for an account that does not exist", async () => {
    expect(
      (await adminPost("/admin/accounts/au_missing/sign-in-link", siteAdminToken)).status,
    ).toBe(404);
  });
});

describe("the directory (criterion 57)", { timeout: CLAIM_TIMEOUT_MS }, () => {
  it("is refused to a Workspace administrator, for browse, search, create and resend", async () => {
    expect((await adminGet("/admin/accounts", workspaceAdminToken)).status).toBe(403);
    expect((await adminGet("/admin/accounts?q=ada", workspaceAdminToken)).status).toBe(403);
    const created = await adminPost("/admin/accounts", workspaceAdminToken, {
      email: "by.workspace.admin@example.test",
    });
    expect(created.status).toBe(403);
    const [row] = await testDb.db
      .select()
      .from(authUser)
      .where(eq(authUser.email, "by.workspace.admin@example.test"));
    expect(row).toBeUndefined();

    const target = await createAccount("resend.target@example.test");
    expect(
      (await adminPost(`/admin/accounts/${target.userId}/sign-in-link`, workspaceAdminToken))
        .status,
    ).toBe(403);
  });

  it("searches by address and filters by status and role", async () => {
    const found = await adminGet("/admin/accounts?q=ada@example", siteAdminToken);
    expect(found.status).toBe(200);
    const { accounts } = (await found.json()) as { accounts: { email: string }[] };
    expect(accounts.map((account) => account.email)).toEqual(["ada@example.test"]);

    const unclaimed = await adminGet("/admin/accounts?status=unclaimed", siteAdminToken);
    const body = (await unclaimed.json()) as { accounts: { status: string }[]; total: number };
    expect(body.accounts.every((account) => account.status === "unclaimed")).toBe(true);
    expect(body.total).toBeGreaterThan(0);

    const admins = await adminGet("/admin/accounts?role=site-administrator", siteAdminToken);
    const { accounts: siteAdmins } = (await admins.json()) as { accounts: { role: string }[] };
    expect(siteAdmins.every((account) => account.role === "site-administrator")).toBe(true);
  });

  it("reads one account by id to a Site administrator only", async () => {
    const target = await createAccount("one.account@example.test");
    const read = await adminGet(`/admin/accounts/${target.userId}`, siteAdminToken);
    expect(read.status).toBe(200);
    const { account } = (await read.json()) as { account: Record<string, unknown> };
    expect(account).toMatchObject({
      userId: target.userId,
      email: "one.account@example.test",
      role: "member",
      status: "unclaimed",
    });
    expect(JSON.stringify(account)).not.toContain(target.token);
    expect((await adminGet(`/admin/accounts/${target.userId}`, workspaceAdminToken)).status).toBe(
      403,
    );
    const missing = await adminGet("/admin/accounts/au_nobody", siteAdminToken);
    expect(missing.status).toBe(404);
    expect(await errorCodeOf(missing)).toBe("ACCOUNT_NOT_FOUND");
  });

  it("names each account's workspaces, and an empty list for one that holds nothing", async () => {
    const holder = await createAccount("workspaces.column@example.test");
    const added = await adminPost(
      `/admin/workspaces/${workspaceId}/access-groups/${editorGroupId}/holders`,
      siteAdminToken,
      { userId: holder.userId },
    );
    expect(added.status, await added.clone().text()).toBe(201);
    const [workspace] = (
      (await (await adminGet("/admin/workspaces", siteAdminToken)).json()) as {
        workspaces: { workspaceId: string; name: string }[];
      }
    ).workspaces.filter((entry) => entry.workspaceId === workspaceId);

    const listed = await adminGet("/admin/accounts?q=workspaces.column@", siteAdminToken);
    expect(listed.status, await listed.clone().text()).toBe(200);
    const { accounts } = (await listed.json()) as {
      accounts: { userId: string; workspaces: { workspaceId: string; name: string }[] }[];
    };
    expect(accounts[0]?.userId).toBe(holder.userId);
    expect(accounts[0]?.workspaces).toEqual([{ workspaceId, name: workspace?.name ?? "" }]);

    const alone = await createAccount("no.workspace.column@example.test");
    const empty = (await (
      await adminGet("/admin/accounts?q=no.workspace.column@", siteAdminToken)
    ).json()) as { accounts: { userId: string; workspaces: unknown[] }[] };
    expect(empty.accounts[0]?.userId).toBe(alone.userId);
    expect(empty.accounts[0]?.workspaces).toEqual([]);
  });

  it("reads when the newest sign-in link went out, and the directory row never carries it", async () => {
    const target = await createAccount("link.sent@example.test");
    const { account } = (await (
      await adminGet(`/admin/accounts/${target.userId}`, siteAdminToken)
    ).json()) as { account: { linkSentAt: string | null; linkDelivery: string | null } };
    expect(account.linkSentAt).not.toBeNull();
    expect(new Date(account.linkSentAt ?? "").getTime()).not.toBeNaN();
    expect(["pending", "sent", "undeliverable"]).toContain(account.linkDelivery);

    const { accounts } = (await (
      await adminGet("/admin/accounts?q=link.sent@", siteAdminToken)
    ).json()) as { accounts: Record<string, unknown>[] };
    expect(accounts[0]).not.toHaveProperty("linkSentAt");
  });

  it("refuses a page window that is not a positive integer, or is past the last page", async () => {
    expect((await adminGet("/admin/accounts?page=0", siteAdminToken)).status).toBe(400);
    expect((await adminGet("/admin/accounts?page=10001", siteAdminToken)).status).toBe(400);
    expect((await adminGet("/admin/accounts?page=10000", siteAdminToken)).status).toBe(200);
  });

  it("refuses a search term longer than the bound", async () => {
    const long = "a".repeat(201);
    expect((await adminGet(`/admin/accounts?q=${long}`, siteAdminToken)).status).toBe(400);
    expect((await adminGet(`/admin/accounts?q=${"a".repeat(200)}`, siteAdminToken)).status).toBe(
      200,
    );
  });
});

describe("adding a member by address (criteria 55, 56)", { timeout: CLAIM_TIMEOUT_MS }, () => {
  const holdersPath = (): string =>
    `/admin/workspaces/${workspaceId}/access-groups/${editorGroupId}/holders`;

  async function addByEmail(email: string): Promise<{ status: number; body: string }> {
    const response = await adminPost(holdersPath(), workspaceAdminToken, { email });
    return { status: response.status, body: await response.text() };
  }

  it("answers identically for an unknown, a disabled and an unclaimed address", async () => {
    const unclaimed = await createAccount("generic.unclaimed@example.test");
    expect(unclaimed.userId).not.toBe("");
    const disabled = await createAccount("generic.disabled@example.test");
    await finishClaim(disabled.token, freshPassword());
    await testDb.db
      .update(authUser)
      .set({ disabledAt: new Date() })
      .where(eq(authUser.id, disabled.userId));

    const answers = [
      await addByEmail("nobody.at.all@example.test"),
      await addByEmail("generic.disabled@example.test"),
      await addByEmail("generic.unclaimed@example.test"),
    ];
    expect(answers[0]?.status).toBe(answers[1]?.status);
    expect(answers[1]?.status).toBe(answers[2]?.status);
    expect(answers[0]?.body).toBe(answers[1]?.body);
    expect(answers[1]?.body).toBe(answers[2]?.body);
  });

  it("writes a site audit row when a Site administrator grants an unclaimed account", async () => {
    const created = await createAccount("granted.unclaimed@example.test");
    const added = await adminPost(holdersPath(), siteAdminToken, { userId: created.userId });
    expect(added.status, await added.clone().text()).toBe(201);
    const details = await siteAuditDetails(created.userId);
    expect(details.some((detail) => detail.startsWith("act=grant-while-unclaimed"))).toBe(true);
  });
});

describe(
  "an unclaimed account is not an administrator (criterion 54)",
  { timeout: CLAIM_TIMEOUT_MS },
  () => {
    it(
      "holds the flag and is still not counted by the last administrator guard",
      async () => {
        // A workspace of its own, so the count under test is this test's own two accounts
        // rather than every administrator the suite has seeded elsewhere.
        const soleAdmin = await createAccount("sole.admin@example.test");
        await finishClaim(soleAdmin.token, freshPassword());
        const madeWorkspace = await adminPost("/admin/workspaces", siteAdminToken, {
          name: "Counting",
          slug: `counting-${crypto.randomUUID().slice(0, 8)}`,
          firstAdministratorEmail: "sole.admin@example.test",
        });
        expect(madeWorkspace.status, await madeWorkspace.clone().text()).toBe(201);
        const { workspace } = (await madeWorkspace.json()) as {
          workspace: { workspaceId: string };
        };
        const own = workspace.workspaceId;

        const listed = await adminGet(`/admin/workspaces/${own}/access-groups`, siteAdminToken);
        const { groups } = (await listed.json()) as { groups: { teamId: string }[] };
        const anyGroup = groups[0]?.teamId ?? "";
        expect(anyGroup).not.toBe("");

        // An unclaimed account is made a member and then appointed, which is the state the
        // criterion is about: it holds the flag.
        const unclaimed = await createAccount("flagged.unclaimed@example.test");
        const added = await adminPost(
          `/admin/workspaces/${own}/access-groups/${anyGroup}/holders`,
          siteAdminToken,
          { userId: unclaimed.userId },
        );
        expect(added.status, await added.clone().text()).toBe(201);
        const appointed = await adminPut(
          `/admin/workspaces/${own}/members/${unclaimed.userId}`,
          siteAdminToken,
          { role: "forms.owner" },
        );
        expect(appointed.status, await appointed.clone().text()).toBe(200);
        const members = await adminGet(`/admin/workspaces/${own}/members`, siteAdminToken);
        const { members: rows } = (await members.json()) as {
          members: { userId: string; role: string }[];
        };
        expect(rows.find((row) => row.userId === unclaimed.userId)?.role).toBe("forms.owner");

        // Appointing an unclaimed account is a grant while unclaimed, so the site audit
        // holds it as well as the workspace's own.
        expect(await siteAuditDetails(unclaimed.userId)).toContain(
          "act=grant-while-unclaimed role=administrator",
        );

        // Two accounts carry the flag and only one of them counts, so the claimed one is
        // the last administrator and cannot be removed.
        const refused = await adminDelete(
          `/admin/workspaces/${own}/members/${soleAdmin.userId}`,
          siteAdminToken,
        );
        expect(refused.status).toBe(409);
        expect(await errorCodeOf(refused)).toBe("LAST_ADMINISTRATOR");

        // Claiming the second one is what makes the first removable, which is the whole
        // difference the criterion names.
        await testDb.db
          .update(authUser)
          .set({ claimedAt: new Date() })
          .where(eq(authUser.id, unclaimed.userId));
        const removed = await adminDelete(
          `/admin/workspaces/${own}/members/${soleAdmin.userId}`,
          siteAdminToken,
        );
        expect(removed.status, await removed.clone().text()).toBe(204);
      },
      CLAIM_TIMEOUT_MS,
    );
  },
);

describe("a backup code never finishes a claim", { timeout: CLAIM_TIMEOUT_MS }, () => {
  it("refuses an unclaimed account at the pending-second-factor step", async () => {
    const password = freshPassword();
    const created = await createAccount("backup.gap@example.test");
    const { backupCodes } = await finishClaim(created.token, password);

    // Put the account back in the state the gap needs: a verified factor and recovery
    // codes, with the claim not written.
    await testDb.db
      .update(authUser)
      .set({ claimedAt: null })
      .where(eq(authUser.id, created.userId));
    await testDb.db.delete(authSession).where(eq(authSession.userId, created.userId));

    const signedIn = await authPost("/sign-in/email", {
      email: "backup.gap@example.test",
      password,
    });
    expect(signedIn.status).toBe(200);
    expect((await signedIn.json()) as { twoFactorRedirect?: boolean }).toMatchObject({
      twoFactorRedirect: true,
    });

    const used = await authPost(
      "/two-factor/verify-backup-code",
      { code: backupCodes[0] },
      cookieHeader(signedIn),
    );
    expect(used.status).toBe(401);
    const sessions = await testDb.db
      .select()
      .from(authSession)
      .where(eq(authSession.userId, created.userId));
    expect(sessions).toHaveLength(0);
  });
});

describe(
  "the acts an account makes on itself (issue 1321)",
  { timeout: REPLACEMENT_TIMEOUT_MS },
  () => {
    it("signs out every other session, keeps this one, and records the count", async () => {
      const email = "own.sessions@example.test";
      const created = await createAccount(email);
      const password = freshPassword();
      const { secret } = await finishClaim(created.token, password);

      // A second place the account is signed in. A sign-in mints no session until the factor
      // is verified, so the second factor is part of standing one up.
      const signedIn = await authPost("/sign-in/email", { email, password });
      expect(signedIn.status, await signedIn.clone().text()).toBe(200);
      const verified = await authPost(
        "/two-factor/verify-totp",
        { code: await freshTotpCode(secret) },
        cookieHeader(signedIn),
      );
      expect(verified.status, await verified.clone().text()).toBe(200);
      expect((await sessionTokensFor(created.userId)).length).toBeGreaterThan(1);
      const mine = await liveSessionTokenFor(created.userId);

      const response = await adminPost("/admin/me/sessions/revoke-others", mine);
      expect(response.status, await response.clone().text()).toBe(200);
      const { signedOut } = (await response.json()) as { signedOut: number };
      expect(signedOut).toBeGreaterThan(0);

      expect(await sessionTokensFor(created.userId)).toEqual([mine]);
      // The session the request rode on still reaches the API, so nobody signs themselves out.
      expect((await adminGet("/admin/me/access", mine)).status).toBe(200);
      expect(await siteAuditDetails(created.userId)).toContain(
        `act=sessions-revoke-others count=${String(signedOut)}`,
      );
    });

    it("refuses both acts to a request carrying no admin session", async () => {
      for (const path of [
        "/admin/me/sessions/revoke-others",
        "/admin/me/two-factor/replace",
        "/admin/me/two-factor/replace/verify",
      ]) {
        const response = await app.request(path, {
          method: "POST",
          headers: { "x-qcms-internal-token": internalToken, "content-type": "application/json" },
          body: "{}",
        });
        expect(response.status, path).toBe(401);
      }
    });

    it("replaces the second factor, and the old one works right up to the swap", async () => {
      const email = "own.factor@example.test";
      const created = await createAccount(email);
      const password = freshPassword();
      const first = await finishClaim(created.token, password);
      const mine = await liveSessionTokenFor(created.userId);

      // 1. The password proof the BFF makes: the vendor checks the password before it looks
      //    at the enrolled factor, so only a correct one reaches the already-enabled refusal.
      //    This ordering is the whole mechanism, so it is pinned here.
      const wrongPassword = await authPost(
        "/two-factor/enable",
        { password: freshPassword() },
        first.cookie,
      );
      expect(wrongPassword.status).not.toBe(200);
      expect(await vendorCodeOf(wrongPassword)).not.toBe("TOTP_ALREADY_ENABLED");
      const proof = await authPost("/two-factor/enable", { password }, first.cookie);
      expect(proof.status).not.toBe(200);
      expect(await vendorCodeOf(proof)).toBe("TOTP_ALREADY_ENABLED");

      // 2. Start the replacement. The live factor is untouched: same secret, same codes,
      //    still verified, so a sign-in behaves exactly as it did a moment ago.
      const started = await adminPost("/admin/me/two-factor/replace", mine);
      expect(started.status, await started.clone().text()).toBe(200);
      const { totpURI } = (await started.json()) as { totpURI: string };
      const replacement = new URL(totpURI).searchParams.get("secret") ?? "";
      expect(replacement).not.toBe(first.secret);

      const held = await factorRow(created.userId);
      expect(held?.verified).toBe(true);
      expect(held?.pendingSecret).not.toBeNull();
      expect(held?.pendingSecretAt).not.toBeNull();
      expect((await accountRow(created.userId)).twoFactorEnabled).toBe(true);
      expect(await siteAuditDetails(created.userId)).toContain("act=two-factor-replace");

      // The secret itself is never handed back by a read, only by the mint above.
      const read = await adminGet("/admin/me/access", mine);
      expect(await read.clone().text()).not.toContain(replacement);
      expect(await read.text()).not.toContain(held?.pendingSecret ?? "never");

      // 3. The app the account already uses still signs it in, mid-replacement.
      const midway = await authPost("/sign-in/email", { email, password });
      expect(midway.status).toBe(200);
      const byOldApp = await authPost(
        "/two-factor/verify-totp",
        { code: await freshTotpCode(first.secret) },
        cookieHeader(midway),
      );
      expect(byOldApp.status, await byOldApp.clone().text()).toBe(200);

      // 4. A code from the replacement swaps it in, and is spent doing so.
      const verifyingCode = await freshTotpCode(replacement);
      const swapped = await adminPost("/admin/me/two-factor/replace/verify", mine, {
        code: verifyingCode,
      });
      expect(swapped.status, await swapped.clone().text()).toBe(200);
      const after = await factorRow(created.userId);
      expect(after?.verified).toBe(true);
      expect(after?.pendingSecret).toBeNull();
      expect(after?.pendingSecretAt).toBeNull();
      expect(after?.secret).not.toBe(held?.secret);
      expect(await siteAuditDetails(created.userId)).toContain("act=two-factor-replace-verified");

      const replaying = await authPost("/sign-in/email", { email, password });
      expect(replaying.status).toBe(200);
      const replayed = await authPost(
        "/two-factor/verify-totp",
        { code: verifyingCode },
        cookieHeader(replaying),
      );
      expect(replayed.status, await replayed.clone().text()).not.toBe(200);

      // 5. Now, and only now, the app the account used before is gone, and the new one works.
      const signedIn = await authPost("/sign-in/email", { email, password });
      expect(signedIn.status).toBe(200);
      const stale = await authPost(
        "/two-factor/verify-totp",
        { code: await freshTotpCode(first.secret) },
        cookieHeader(signedIn),
      );
      expect(stale.status).not.toBe(200);

      const byNewApp = await authPost("/sign-in/email", { email, password });
      expect(byNewApp.status).toBe(200);
      const opened = await authPost(
        "/two-factor/verify-totp",
        { code: await freshTotpCode(replacement) },
        cookieHeader(byNewApp),
      );
      expect(opened.status, await opened.clone().text()).toBe(200);
    });

    it("leaves the old app and the old recovery codes working when a replacement is abandoned", async () => {
      const email = "own.abandoned@example.test";
      const created = await createAccount(email);
      const password = freshPassword();
      const first = await finishClaim(created.token, password);
      const mine = await liveSessionTokenFor(created.userId);

      expect((await adminPost("/admin/me/two-factor/replace", mine)).status).toBe(200);

      // Abandoned here. Nobody holds a code from the replacement, so everything the account
      // already had has to still work: this is the lockout the pending column exists to stop.
      const byCode = await authPost("/sign-in/email", { email, password });
      expect(byCode.status).toBe(200);
      const recovered = await authPost(
        "/two-factor/verify-backup-code",
        { code: first.backupCodes[0] },
        cookieHeader(byCode),
      );
      expect(recovered.status, await recovered.clone().text()).toBe(200);

      const byApp = await authPost("/sign-in/email", { email, password });
      expect(byApp.status).toBe(200);
      const old = await authPost(
        "/two-factor/verify-totp",
        { code: await freshTotpCode(first.secret) },
        cookieHeader(byApp),
      );
      expect(old.status, await old.clone().text()).toBe(200);
    });

    it("refuses a replacement whose fifteen minutes ran out, and changes nothing", async () => {
      const email = "own.expired@example.test";
      const created = await createAccount(email);
      const password = freshPassword();
      const first = await finishClaim(created.token, password);
      const mine = await liveSessionTokenFor(created.userId);

      const started = await adminPost("/admin/me/two-factor/replace", mine);
      expect(started.status).toBe(200);
      const { totpURI } = (await started.json()) as { totpURI: string };
      const replacement = new URL(totpURI).searchParams.get("secret") ?? "";
      const before = await factorRow(created.userId);

      // Age the hold past its window rather than the clock, which better-auth also stamps by.
      await testDb.db
        .update(authTwoFactor)
        .set({ pendingSecretAt: new Date(Date.now() - 16 * 60 * 1000) })
        .where(eq(authTwoFactor.userId, created.userId));

      const refused = await adminPost("/admin/me/two-factor/replace/verify", mine, {
        code: await freshTotpCode(replacement),
      });
      expect(refused.status).toBe(401);
      expect(await errorCodeOf(refused)).toBe("TWO_FACTOR_REPLACEMENT_UNPROVED");

      const after = await factorRow(created.userId);
      expect(after?.secret).toBe(before?.secret);
      expect(after?.backupCodes).toBe(before?.backupCodes);
      expect(after?.verified).toBe(true);
      expect(await siteAuditDetails(created.userId)).not.toContain(
        "act=two-factor-replace-verified",
      );

      // The account still gets in with what it had.
      const signedIn = await authPost("/sign-in/email", { email, password });
      const old = await authPost(
        "/two-factor/verify-totp",
        { code: await freshTotpCode(first.secret) },
        cookieHeader(signedIn),
      );
      expect(old.status, await old.clone().text()).toBe(200);
    });

    it("bounds a flood of wrong codes, and the flood costs the account nothing", async () => {
      const email = "own.flood@example.test";
      const created = await createAccount(email);
      const password = freshPassword();
      const first = await finishClaim(created.token, password);
      const mine = await liveSessionTokenFor(created.userId);

      expect((await adminPost("/admin/me/two-factor/replace", mine)).status).toBe(200);
      const before = await factorRow(created.userId);

      // Ten tries are the whole budget for the life of one hold; the eleventh is refused
      // before the handler runs. Wrong codes are fixed strings, so this mints no TOTP.
      const statuses: number[] = [];
      for (let attempt = 0; attempt < REPLACEMENT_VERIFY_TRIES + 1; attempt += 1) {
        const code = String(attempt).padStart(6, "9");
        statuses.push(
          (await adminPost("/admin/me/two-factor/replace/verify", mine, { code })).status,
        );
      }
      expect(statuses.filter((status) => status === 401).length).toBe(REPLACEMENT_VERIFY_TRIES);
      expect(statuses.at(-1)).toBe(429);

      // The refusal is counted in the rate-limit store, never on the factor: the lockout
      // counters a flood would otherwise raise are what the live authenticator signs in past.
      const after = await factorRow(created.userId);
      expect(after?.secret).toBe(before?.secret);
      expect(after?.backupCodes).toBe(before?.backupCodes);
      expect(after?.pendingSecret).toBe(before?.pendingSecret);
      expect(after?.verified).toBe(true);
      expect(after?.failedVerificationCount).toBe(before?.failedVerificationCount);
      expect(after?.lockedUntil).toEqual(before?.lockedUntil);
      expect(await siteAuditDetails(created.userId)).not.toContain(
        "act=two-factor-replace-verified",
      );

      // And the account still gets in with the app it has been using all along.
      const signedIn = await authPost("/sign-in/email", { email, password });
      const old = await authPost(
        "/two-factor/verify-totp",
        { code: await freshTotpCode(first.secret) },
        cookieHeader(signedIn),
      );
      expect(old.status, await old.clone().text()).toBe(200);
    });

    it("still swaps on a right code that follows wrong ones inside the bound", async () => {
      const created = await createAccount("own.mistyped@example.test");
      const password = freshPassword();
      await finishClaim(created.token, password);
      const mine = await liveSessionTokenFor(created.userId);

      const started = await adminPost("/admin/me/two-factor/replace", mine);
      const { totpURI } = (await started.json()) as { totpURI: string };
      const replacement = new URL(totpURI).searchParams.get("secret") ?? "";

      // A person mistypes before they get it right, and the bound has to leave room for that.
      for (const code of ["111111", "222222", "333333"]) {
        expect(
          (await adminPost("/admin/me/two-factor/replace/verify", mine, { code })).status,
        ).toBe(401);
      }

      const swapped = await adminPost("/admin/me/two-factor/replace/verify", mine, {
        code: await freshTotpCode(replacement),
      });
      expect(swapped.status, await swapped.clone().text()).toBe(200);
      const after = await factorRow(created.userId);
      expect(after?.pendingSecret).toBeNull();
      expect(after?.verified).toBe(true);
    });

    it("refuses a code the replacement did not produce, and changes nothing", async () => {
      const created = await createAccount("own.wrongcode@example.test");
      const password = freshPassword();
      const first = await finishClaim(created.token, password);
      const mine = await liveSessionTokenFor(created.userId);

      expect((await adminPost("/admin/me/two-factor/replace", mine)).status).toBe(200);
      const before = await factorRow(created.userId);

      // The live factor's own code is the sharpest wrong answer: it is a real code, for the
      // secret being replaced, and it must not stand in for the replacement's.
      for (const code of ["000000", await freshTotpCode(first.secret)]) {
        const refused = await adminPost("/admin/me/two-factor/replace/verify", mine, { code });
        expect(refused.status, code).toBe(401);
      }

      const after = await factorRow(created.userId);
      expect(after?.secret).toBe(before?.secret);
      expect(after?.pendingSecret).toBe(before?.pendingSecret);
      expect(after?.verified).toBe(true);
    });

    it("lets a second start replace the one waiting, so an abandoned attempt blocks nothing", async () => {
      const created = await createAccount("own.restart@example.test");
      const password = freshPassword();
      const first = await finishClaim(created.token, password);
      const mine = await liveSessionTokenFor(created.userId);

      const one = await adminPost("/admin/me/two-factor/replace", mine);
      const { totpURI: firstUri } = (await one.json()) as { totpURI: string };
      const abandoned = new URL(firstUri).searchParams.get("secret") ?? "";

      const two = await adminPost("/admin/me/two-factor/replace", mine);
      expect(two.status).toBe(200);
      const { totpURI: secondUri } = (await two.json()) as { totpURI: string };
      const current = new URL(secondUri).searchParams.get("secret") ?? "";
      expect(current).not.toBe(abandoned);

      // The abandoned one is gone, not merely superseded.
      expect(
        (
          await adminPost("/admin/me/two-factor/replace/verify", mine, {
            code: await freshTotpCode(abandoned),
          })
        ).status,
      ).toBe(401);

      const swapped = await adminPost("/admin/me/two-factor/replace/verify", mine, {
        code: await freshTotpCode(current),
      });
      expect(swapped.status, await swapped.clone().text()).toBe(200);
      expect((await factorRow(created.userId))?.pendingSecret).toBeNull();
      expect((await factorRow(created.userId))?.secret).not.toBe(first.secret);
    });

    it("refuses to replace a factor an account has not got", async () => {
      // This suite runs on a real clock, so a seeded session has to be stamped with one.
      const stranger = await seedAdminSession(testDb.db, {
        label: "no-factor-row",
        at: new Date(),
      });
      const response = await adminPost("/admin/me/two-factor/replace", stranger.token);
      expect(response.status).toBe(409);
      expect(await errorCodeOf(response)).toBe("TWO_FACTOR_NOT_ENROLLED");
      expect(await siteAuditDetails(stranger.userId)).toEqual([]);

      // And refuses to finish one that was never started.
      const nothing = await adminPost("/admin/me/two-factor/replace/verify", stranger.token, {
        code: "000000",
      });
      expect(nothing.status).toBe(401);
      expect(await siteAuditDetails(stranger.userId)).toEqual([]);
    });
  },
);
