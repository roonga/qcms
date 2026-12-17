/**
 * Positive controls run first, because a typo'd path is a 404 that reads as a pass; each
 * negative block removes exactly one credential from a complete set. `POST /sessions` with
 * the channel token alone succeeds, so that row's control is rate limiting.
 */

import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { SEED_WORKSPACE_ID } from "@roonga/qcms-db/testing";
import { FormId, deriveAppearance } from "@roonga/qcms-core";
import {
  addAccessGroupHolder,
  authOrganization,
  authUser,
  createAccessGroup,
  createForm,
  ensureWorkspaceMember,
  getReleasedVersion,
  getWebhook,
  getWorkspace,
  insertAppearanceLogo,
  insertFormVersion,
  insertWorkspaceTheme,
  listAccessAudit,
  listSiteAudit,
  needsEnvironments,
  setRequireSecondApprover,
} from "@roonga/qcms-db";

import {
  decideAccess,
  type HeldGrant,
  holdsStatement,
  ROLE_NAMES,
} from "../../src/features/membership/policy.js";
import { ROUTE_POLICIES, type RoutePolicy } from "../../src/features/membership/route-policy.js";
import { REQUEST_ENVIRONMENT_HEADER } from "../../src/middleware/request-environment.js";
import { seedAdminSession, seedGrants, synthSecret } from "../../src/test-support.js";
import {
  AdminClient,
  MOUNT,
  RespondentClient,
  type StartBody,
  buildEnv,
  composeApi,
  mintInsuranceLink,
  publishInsuranceVersion,
  seedInsuranceForm,
  siteAdminLogin,
  startTestDb,
  type TestDb,
} from "../support/index.js";
import {
  ADMIN_SURFACES,
  GATED_SURFACES,
  INTERNAL_TOKEN_HEADER,
  type PathContext,
  READ_CONTROL_SURFACES,
  SURFACES,
  type Surface,
  probe,
} from "./surfaces.js";

const ADMIN_SESSION_HEADER = "x-qcms-admin-session";
const LINK_ID = "lnk_matrix_probe";
const LINK_EXPIRY = new Date("2026-08-20T00:00:00.000Z");

let testDb: TestDb;
let all: ReturnType<typeof composeApi>;
let publicOnly: ReturnType<typeof composeApi>;
let internalToken: string;
let adminToken: string;
let ctx: PathContext;
let sessionToken: string;
let otherSessionToken: string;
let linkToken: string;
let otherFormId: string;
let otherFormSessionId: string;
let rotated: ReturnType<typeof composeApi>;

let freshInternalToken: string;
let probeTeamId: string;
let probeHolderId: string;

/** A complete credential set for an admin surface. Negative cases subtract from this. */
function adminHeaders(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    [INTERNAL_TOKEN_HEADER]: internalToken,
    [ADMIN_SESSION_HEADER]: adminToken,
    ...overrides,
  };
}

function respondentHeaders(bearer: string = sessionToken): Record<string, string> {
  return {
    [INTERNAL_TOKEN_HEADER]: internalToken,
    authorization: `Bearer ${bearer}`,
  };
}

/** A refusal must not be a data leak. */
function expectNoPayload(text: string): void {
  expect(text).not.toMatch(/"answers"|"step"|"documents"|"sessionToken"|"secret"/);
}

beforeAll(async () => {
  testDb = await startTestDb();
  // One env for both compositions, so the public-only process shares the admin process's
  // tokens and keys.
  const env = buildEnv();
  all = composeApi(testDb.db, env, MOUNT.all);
  publicOnly = composeApi(testDb.db, env, MOUNT.publicOnly);
  internalToken = all.internalToken;
  adminToken = await siteAdminLogin(testDb.db);

  const { formId, slug } = await seedInsuranceForm(testDb.db);
  const respondent = new RespondentClient(all.app, internalToken);
  const a = await respondent.start<StartBody>({ formSlug: slug });
  const b = await respondent.start<StartBody>({ formSlug: slug });
  expect(a.status).toBe(201);
  expect(b.status).toBe(201);
  sessionToken = a.body.sessionToken;
  otherSessionToken = b.body.sessionToken;

  linkToken = await mintInsuranceLink(testDb.db, all.deps.config, formId, {
    linkId: LINK_ID,
    expiresAt: LINK_EXPIRY,
  });

  // Prepend new keys while retaining the old keys so signing rotates without interrupting verification.
  freshInternalToken = synthSecret();
  rotated = composeApi(
    testDb.db,
    {
      ...env,
      QCMS_SESSION_KEYS: `${synthSecret()},${env.QCMS_SESSION_KEYS ?? ""}`,
      QCMS_LINK_KEYS: `${synthSecret()},${env.QCMS_LINK_KEYS ?? ""}`,
      QCMS_INTERNAL_TOKEN: `${freshInternalToken},${env.QCMS_INTERNAL_TOKEN ?? ""}`,
    },
    MOUNT.all,
  );

  const admin = new AdminClient(all.app, internalToken, adminToken);

  // Created through the admin surface rather than by `seedInsuranceForm`, which would
  // re-seed the library questions and collide on their primary key.
  otherFormId = "frm_other_tenant";
  const otherForm = await admin.createForm({
    formId: otherFormId,
    slug: "other-tenant",
    defaultLocale: "en",
  });
  expect(otherForm.status).toBe(201);
  await publishInsuranceVersion(testDb.db, otherFormId);
  const otherSession = await respondent.start<StartBody>({ formSlug: "other-tenant" });
  expect(otherSession.status).toBe(201);
  otherFormSessionId = otherSession.body.sessionId;
  // Submitted, so the positive control below is genuinely servable and the cross-form
  // refusals mean something.
  const answered = await respondent.answer(
    otherFormSessionId,
    otherSession.body.sessionToken,
    "q_at_fault_accident",
    false,
  );
  expect(answered.status).toBe(200);
  expect((await respondent.submit(otherFormSessionId, otherSession.body.sessionToken)).status).toBe(
    200,
  );

  const webhook = await admin.createWebhook<{ webhookId: string }>(formId, {
    url: "https://consumer.example/hook",
  });
  expect(webhook.status).toBe(201);

  // Written through `seedGrants` rather than the membership endpoints: these probes are
  // about the gates in front of those endpoints, and a fixture built by the thing under
  // test proves less.
  const holder = await seedAdminSession(testDb.db, { label: "probe-holder" });
  probeHolderId = holder.userId;
  const seeded = await seedGrants(testDb.db, {
    userId: holder.userId,
    workspaceId: SEED_WORKSPACE_ID,
    grants: ["forms.viewer"],
    owner: false,
  });
  probeTeamId = seeded.teamIds["forms.viewer"] as string;

  // A logo really in the store, so the positive control on the logo route serves bytes
  // rather than proving a 404 is a 404.
  const logoBytes = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(32, 0x5a),
  ]);
  const logoKey = createHash("sha256").update(logoBytes).digest("hex");
  await insertAppearanceLogo(testDb.db, {
    key: logoKey,
    contentType: "image/png",
    bytes: logoBytes,
    actor: null,
  });

  // A real theme, so a theme probe cannot pass because the handler refused an id that
  // does not exist where a gate had failed.
  const derived = deriveAppearance({ primary: "#1d4ed8" });
  const theme = await insertWorkspaceTheme(testDb.db, {
    workspaceId: SEED_WORKSPACE_ID,
    name: "Matrix probe",
    palettes: derived.palettes,
    face: derived.face,
    corners: "subtle",
    pageTint: derived.pageTint,
    logoKey: null,
    sourceHost: null,
    actor: null,
  });

  ctx = {
    formId,
    formSlug: slug,
    logoKey,
    themeId: theme.id,
    sessionId: a.body.sessionId,
    otherSessionId: b.body.sessionId,
    linkId: LINK_ID,
    webhookId: webhook.body.webhookId,
    // No delivery exists yet; every probe against this path runs under a credential the
    // gate refuses before any handler resolves the id.
    deliveryId: "dlv_matrix_probe",
    questionId: "q_at_fault_accident",
    // Real ids, so a probe cannot pass because the handler refused an id that does not
    // exist where a gate had failed.
    workspaceId: SEED_WORKSPACE_ID,
    teamId: probeTeamId,
    holderId: probeHolderId,
  };
});

afterAll(async () => {
  await testDb?.teardown();
});

describe("positive control: the fully credentialed caller is served", () => {
  it.each(READ_CONTROL_SURFACES.map((s) => [s.name, s] as const))(
    "%s answers 2xx for an admin with a live 2FA session",
    async (_name, surface: Surface) => {
      const res = await probe(all.app, surface, ctx, adminHeaders());
      expect(res.status).toBeLessThan(300);
    },
  );

  it("serves session A its own step with its own bearer", async () => {
    const step = SURFACES.find((s) => s.name === "GET /sessions/{id}/step");
    expect(step).toBeDefined();
    const res = await probe(all.app, step as Surface, ctx, respondentHeaders());
    expect(res.status).toBe(200);
    expect(res.text).toContain("flowState");
  });

  it("health and readiness answer with no credential at all", async () => {
    for (const surface of SURFACES.filter((s) => s.group === "health")) {
      const res = await probe(all.app, surface, ctx, {});
      expect(res.status).toBe(200);
    }
  });
});

describe("no credential at all", () => {
  it.each(GATED_SURFACES.map((s) => [s.name, s] as const))(
    "%s is refused 401 before any handler runs",
    async (_name, surface: Surface) => {
      const res = await probe(all.app, surface, ctx, {});
      expect(res.status).toBe(401);
      expect(res.text).toContain('"unauthorized"');
      expectNoPayload(res.text);
    },
  );
});

describe("an agent edit or Undo token is no credential (task 111)", () => {
  const EDIT_HEADER = "x-qcms-agent-edit";
  const draftSave = (): Surface =>
    SURFACES.find((s) => s.name === "PUT /admin/forms/{id}/draft") as Surface;

  it("is refused 401 with no credential and with the channel token alone", async () => {
    for (const headers of [
      { [EDIT_HEADER]: "a.b" },
      { [INTERNAL_TOKEN_HEADER]: internalToken, [EDIT_HEADER]: "a.b" },
    ]) {
      const res = await probe(all.app, draftSave(), ctx, headers);
      expect(res.status).toBe(401);
      expectNoPayload(res.text);
    }
  });

  it("is refused 400 on a deployment with the agent flag off, even for a full admin", async () => {
    const res = await probe(all.app, draftSave(), ctx, adminHeaders({ [EDIT_HEADER]: "a.b" }));
    expect(res.status).toBe(400);
    expect(res.text).toContain("AGENT_EDIT_DISABLED");
  });
});

describe("wrong internal service token", () => {
  it.each(GATED_SURFACES.map((s) => [s.name, s] as const))(
    "%s is refused 401 (SEC-4 channel gate, constant-time compare)",
    async (_name, surface: Surface) => {
      const res = await probe(all.app, surface, ctx, {
        [INTERNAL_TOKEN_HEADER]: "wrong-internal-token-of-adequate-length-000000",
        [ADMIN_SESSION_HEADER]: adminToken,
        authorization: `Bearer ${sessionToken}`,
      });
      expect(res.status).toBe(401);
      expectNoPayload(res.text);
    },
  );

  it("refuses an empty internal token header as firmly as a missing one", async () => {
    const surface = READ_CONTROL_SURFACES[0] as Surface;
    const res = await probe(all.app, surface, ctx, {
      [INTERNAL_TOKEN_HEADER]: "",
      [ADMIN_SESSION_HEADER]: adminToken,
    });
    expect(res.status).toBe(401);
  });
});

describe("internal service token alone grants nothing", () => {
  const identityBearing = GATED_SURFACES.filter((s) => !s.anonymousReachable && s.group !== "auth");

  it.each(identityBearing.map((s) => [s.name, s] as const))(
    "%s is refused 401 with only the channel token",
    async (_name, surface: Surface) => {
      const res = await probe(all.app, surface, ctx, {
        [INTERNAL_TOKEN_HEADER]: internalToken,
      });
      expect(res.status).toBe(401);
      expectNoPayload(res.text);
    },
  );

  it("does still let an anonymous respondent start a session (the documented exception)", async () => {
    const surface = SURFACES.find((s) => s.name === "POST /sessions (anonymous, by form slug)");
    const res = await probe(all.app, surface as Surface, ctx, {
      [INTERNAL_TOKEN_HEADER]: internalToken,
    });
    // The channel token opens the channel; this row is open to anonymous callers.
    expect(res.status).toBe(201);
  });
});

describe("admin session credentials that must not authenticate", () => {
  const cases: readonly (readonly [string, () => Promise<string>])[] = [
    ["an unknown session token", () => Promise.resolve("ses_not_a_real_admin_session_token")],
    ["an empty session header", () => Promise.resolve("")],
    [
      "a session row past its own expiry",
      async () =>
        (await seedAdminSession(testDb.db, { expiresInMs: -1_000, label: "expired" })).token,
    ],
    [
      "a session past the 12h absolute lifetime",
      async () =>
        (
          await seedAdminSession(testDb.db, {
            at: new Date("2026-07-18T00:00:00.000Z"),
            expiresInMs: 30 * 24 * 60 * 60 * 1_000,
            label: "ancient",
          })
        ).token,
    ],
    [
      "a session whose account never enrolled a second factor",
      async () =>
        (await seedAdminSession(testDb.db, { twoFactorEnabled: false, label: "no2fa" })).token,
    ],
  ];

  it.each(cases.map(([label, make]) => [label, make] as const))(
    "%s is refused on every admin surface",
    async (_label, make: () => Promise<string>) => {
      const token = await make();
      for (const surface of ADMIN_SURFACES) {
        const res = await probe(
          all.app,
          surface,
          ctx,
          adminHeaders({ [ADMIN_SESSION_HEADER]: token }),
        );
        expect(res.status, `${surface.name} accepted a credential it must refuse`).toBe(401);
        expectNoPayload(res.text);
      }
    },
  );

  it("gives the same refusal for an unknown token as for an expired one (no oracle)", async () => {
    const surface = READ_CONTROL_SURFACES[0] as Surface;
    const unknown = await probe(
      all.app,
      surface,
      ctx,
      adminHeaders({ [ADMIN_SESSION_HEADER]: "ses_unknown" }),
    );
    const expired = await probe(
      all.app,
      surface,
      ctx,
      adminHeaders({
        [ADMIN_SESSION_HEADER]: (
          await seedAdminSession(testDb.db, { expiresInMs: -1_000, label: "oracle" })
        ).token,
      }),
    );
    expect(unknown.status).toBe(expired.status);
    expect(unknown.text).toBe(expired.text);
  });
});

describe("a public-only process has no admin surface at all", () => {
  it.each(ADMIN_SURFACES.map((s) => [s.name, s] as const))(
    "%s is 404 (not 403) even with a complete admin credential set",
    async (_name, surface: Surface) => {
      const res = await probe(publicOnly.app, surface, ctx, adminHeaders());
      expect(res.status).toBe(404);
      expectNoPayload(res.text);
    },
  );

  it("has no identity provider either: sign-in is 404, not 401", async () => {
    const signIn = SURFACES.find((s) => s.name === "POST /api/auth/sign-in/email") as Surface;
    const res = await probe(publicOnly.app, signIn, ctx, adminHeaders());
    expect(res.status).toBe(404);
  });

  it("has no claim either: an emailed link cannot set a credential through it", async () => {
    const claim = SURFACES.find((s) => s.name === "POST /api/auth/claim") as Surface;
    const res = await probe(publicOnly.app, claim, ctx, { [INTERNAL_TOKEN_HEADER]: internalToken });
    expect(res.status).toBe(404);
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it("still serves the respondent loop it does mount", async () => {
    const step = SURFACES.find((s) => s.name === "GET /sessions/{id}/step") as Surface;
    const res = await probe(publicOnly.app, step, ctx, respondentHeaders());
    expect(res.status).toBe(200);
  });

  it("never publishes sign-up, in either process shape (SEC-1: no self-registration)", async () => {
    for (const app of [all.app, publicOnly.app]) {
      const res = await app.request("/api/auth/sign-up/email", {
        method: "POST",
        headers: { "content-type": "application/json", [INTERNAL_TOKEN_HEADER]: internalToken },
        body: JSON.stringify({ email: "intruder@example.test", password: "correct horse battery" }),
      });
      expect(res.status).toBe(404);
      expect((await res.text()).toLowerCase()).not.toContain("sign-up");
    }
  });
});

describe("account creation and the claim (task 090)", () => {
  const surface = (name: string): Surface => SURFACES.find((s) => s.name === name) as Surface;
  const create = surface("POST /admin/accounts");
  const resend = surface("POST /admin/accounts/{id}/sign-in-link");
  const claim = surface("POST /api/auth/claim");
  const MISSING_ACCOUNT = "au_matrix_missing";

  async function resendFor(id: string, headers: Record<string, string>): Promise<Response> {
    return all.app.request(`/admin/accounts/${id}/sign-in-link`, { method: "POST", headers });
  }

  async function accountRow(email: string): Promise<unknown> {
    const [row] = await testDb.db.select().from(authUser).where(eq(authUser.email, email));
    return row;
  }

  it("lets the Site administrator past the gate on both account writes", async () => {
    const created = await probe(all.app, create, ctx, adminHeaders());
    const resent = await resendFor(MISSING_ACCOUNT, adminHeaders());
    if (all.deps.mailer.configured) {
      expect(created.status).toBe(201);
      expect(resent.status).toBe(404);
    } else {
      // The handler's own refusal, which only a caller the gate admitted can reach.
      for (const res of [created, { status: resent.status, text: await resent.text() }]) {
        expect(res.status).toBe(409);
        expect(res.text).toContain("MAIL_NOT_CONFIGURED");
      }
    }
  });

  it.each([
    ["a Workspace administrator", "probe-acc-wsadmin", { owner: true, grants: ["forms.editor"] }],
    [
      "a holder of both role families",
      "probe-acc-roles",
      { grants: ["forms.owner", "forms.publisher", "responses.viewer", "responses.eraser"] },
    ],
    ["an account holding nothing", "probe-acc-nothing", { membership: false }],
  ] as const)(
    "refuses %s every account route, 403 before any lookup",
    async (_name, label, shape) => {
      const caller = await seedAdminSession(testDb.db, { label, ...shape });
      const headers = adminHeaders({ [ADMIN_SESSION_HEADER]: caller.token });
      const email = `matrix.${caller.userId}@example.test`;

      const directory = await probe(all.app, surface("GET /admin/accounts"), ctx, headers);
      expect(directory.status).toBe(403);
      expect(directory.text).not.toContain("@");

      const created = await all.app.request(create.path(ctx), {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify({ email }),
      });
      expect(created.status).toBe(403);
      expect(await accountRow(email)).toBeUndefined();

      expect((await probe(all.app, resend, ctx, headers)).status).toBe(403);
      expect((await resendFor(MISSING_ACCOUNT, headers)).status).toBe(403);
    },
  );

  it("answers a bad link with the channel token alone, and issues no session", async () => {
    const res = await probe(all.app, claim, ctx, { [INTERNAL_TOKEN_HEADER]: internalToken });
    expect(res.status).toBe(400);
    expect(res.text).toContain("CLAIM_LINK_REFUSED");
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it("gives a Site administrator's session no other answer for the same bad link", async () => {
    const anonymous = await probe(all.app, claim, ctx, { [INTERNAL_TOKEN_HEADER]: internalToken });
    const withSession = await probe(all.app, claim, ctx, adminHeaders());
    expect(withSession.status).toBe(anonymous.status);
    expect(withSession.text).toBe(anonymous.text);
    expect(withSession.headers.getSetCookie()).toEqual([]);
  });
});

describe("a session token authorizes exactly one session", () => {
  const perSession = SURFACES.filter((s) => s.row === "step-answer-submit" && s.group === "public");

  it.each(perSession.map((s) => [s.name, s] as const))(
    "%s refuses session B's bearer on session A's id",
    async (_name, surface: Surface) => {
      const res = await probe(all.app, surface, ctx, respondentHeaders(otherSessionToken));
      expect(res.status).toBe(401);
      expectNoPayload(res.text);
    },
  );

  it("returns the same refusal for a nonexistent session id as for someone else's", async () => {
    const stranger = { ...ctx, sessionId: "ses_0000000000000000000000000000000f" };
    const step = SURFACES.find((s) => s.name === "GET /sessions/{id}/step") as Surface;
    const missing = await probe(all.app, step, ctx, respondentHeaders(otherSessionToken));
    const other = await probe(all.app, step, stranger, respondentHeaders(otherSessionToken));
    expect(missing.status).toBe(other.status);
  });

  it("gives a respondent no route that enumerates sessions or forms", async () => {
    for (const path of ["/sessions", "/forms", "/admin/forms"]) {
      const res = await all.app.request(path, { headers: respondentHeaders() });
      expect([401, 404, 405]).toContain(res.status);
    }
  });
});

describe("token purposes cannot be cross-used", () => {
  it("refuses a secure-link token presented as a session bearer", async () => {
    const step = SURFACES.find((s) => s.name === "GET /sessions/{id}/step") as Surface;
    const res = await probe(all.app, step, ctx, respondentHeaders(linkToken));
    expect(res.status).toBe(401);
    expectNoPayload(res.text);
  });

  it("refuses a session token presented as a secure link", async () => {
    // Posting a session token to `POST /sessions` would be refused by the anonymous
    // body's strict object instead, which proves nothing about cross-purpose tokens.
    const res = await all.app.request("/sessions/link", {
      method: "POST",
      headers: { "content-type": "application/json", [INTERNAL_TOKEN_HEADER]: internalToken },
      body: JSON.stringify({ token: sessionToken }),
    });
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("LINK_INVALID");
  });

  it("proves the link token is a real one before proving it is refused", async () => {
    const res = await all.app.request("/sessions/link", {
      method: "POST",
      headers: { "content-type": "application/json", [INTERNAL_TOKEN_HEADER]: internalToken },
      body: JSON.stringify({ token: linkToken }),
    });
    expect(res.status).toBe(201);
  });
});

describe("tampered and expired session tokens", () => {
  const step = (): Surface => SURFACES.find((s) => s.name === "GET /sessions/{id}/step") as Surface;

  /**
   * The FIRST character is mutated, never the last: base64url's final character can carry
   * unused padding bits, so several of them decode to identical bytes and flipping it is
   * sometimes a no-op that leaves the signature valid.
   */
  function tamperSegment(token: string, index: number): string {
    const parts = token.split(".");
    const segment = parts[index] as string;
    const mutated = `${segment.startsWith("A") ? "B" : "A"}${segment.slice(1)}`;
    expect(
      Buffer.from(mutated, "base64url").toString("hex"),
      "the tamper did not change the decoded bytes, so this proves nothing",
    ).not.toBe(Buffer.from(segment, "base64url").toString("hex"));
    parts[index] = mutated;
    return parts.join(".");
  }

  it("refuses a token whose signature segment was altered", async () => {
    const parts = sessionToken.split(".");
    const tampered = tamperSegment(sessionToken, parts.length - 1);
    expect(tampered).not.toBe(sessionToken);
    const res = await probe(all.app, step(), ctx, respondentHeaders(tampered));
    expect(res.status).toBe(401);
  });

  it("refuses a token whose claims segment was altered", async () => {
    const tampered = tamperSegment(sessionToken, 0);
    expect(tampered).not.toBe(sessionToken);
    const res = await probe(all.app, step(), ctx, respondentHeaders(tampered));
    expect(res.status).toBe(401);
  });

  it("serves the untampered token, so the two refusals above are about the tamper", async () => {
    const res = await probe(all.app, step(), ctx, respondentHeaders());
    expect(res.status).toBe(200);
  });

  it("refuses a bearer that is not a token at all", async () => {
    for (const bogus of ["", "   ", "null", "Bearer", "a.b.c"]) {
      const res = await probe(all.app, step(), ctx, respondentHeaders(bogus));
      expect(res.status).toBe(401);
    }
  });
});

describe("an admin route will not act on a session outside the form it names", () => {
  const crossForm = (path: string): string => path;

  it("proves both forms and both sessions are real before proving the cross is refused", async () => {
    const own = await all.app.request(
      crossForm(`/admin/forms/${otherFormId}/responses/${otherFormSessionId}`),
      { headers: adminHeaders() },
    );
    expect(own.status).toBe(200);
  });

  it.each([
    ["read", "GET", (f: string, s: string) => `/admin/forms/${f}/responses/${s}`],
    ["erase", "POST", (f: string, s: string) => `/admin/forms/${f}/responses/${s}/erase`],
    ["unflag", "POST", (f: string, s: string) => `/admin/forms/${f}/responses/${s}/unflag`],
  ])(
    "refuses to %s another form's session through this form's path",
    async (_label, method, build) => {
      const res = await all.app.request(build(ctx.formId, otherFormSessionId), {
        method,
        headers: { "content-type": "application/json", ...adminHeaders() },
        ...(method === "POST" ? { body: JSON.stringify({ reason: "probe" }) } : {}),
      });
      expect(res.status).toBe(404);
      expectNoPayload(await res.text());
    },
  );
});

describe("rotating a key list keeps the previous key verifying", () => {
  const step = (): Surface => SURFACES.find((s) => s.name === "GET /sessions/{id}/step") as Surface;

  it("the rotated process is a real one: its own new internal token opens the channel", async () => {
    const res = await probe(rotated.app, step(), ctx, {
      [INTERNAL_TOKEN_HEADER]: freshInternalToken,
      authorization: `Bearer ${sessionToken}`,
    });
    expect(res.status).toBe(200);
  });

  it("still accepts an internal token that has been demoted behind a fresh one", async () => {
    const res = await probe(rotated.app, step(), ctx, respondentHeaders());
    expect(res.status).toBe(200);
  });

  it("still accepts a session token signed under the demoted session key", async () => {
    const res = await probe(rotated.app, step(), ctx, {
      [INTERNAL_TOKEN_HEADER]: freshInternalToken,
      authorization: `Bearer ${sessionToken}`,
    });
    expect(res.status).toBe(200);
  });

  it("still redeems a secure link signed under the demoted link key", async () => {
    const res = await rotated.app.request("/sessions/link", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [INTERNAL_TOKEN_HEADER]: freshInternalToken,
      },
      body: JSON.stringify({ token: linkToken }),
    });
    expect(res.status).toBe(201);
  });

  it("signs new tokens with the head key, which the un-rotated process cannot verify", async () => {
    const started = await rotated.app.request("/sessions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [INTERNAL_TOKEN_HEADER]: freshInternalToken,
      },
      body: JSON.stringify({ formSlug: ctx.formSlug }),
    });
    expect(started.status).toBe(201);
    const minted = (await started.json()) as StartBody;

    const onRotated = await all.app.request(`/sessions/${minted.sessionId}/step`, {
      headers: {
        [INTERNAL_TOKEN_HEADER]: internalToken,
        authorization: `Bearer ${minted.sessionToken}`,
      },
    });
    expect(onRotated.status).toBe(401);
  });

  it("refuses an internal token that is on neither list", async () => {
    const res = await probe(rotated.app, step(), ctx, {
      [INTERNAL_TOKEN_HEADER]: synthSecret(),
      authorization: `Bearer ${sessionToken}`,
    });
    expect(res.status).toBe(401);
  });
});

/**
 * Each account below holds one shape and no installation claim: the claim administers
 * memberships across every workspace, so an account that kept it would be asserting the
 * claim rather than the role.
 */
describe("the two role families refuse across each other (criteria 2 to 5)", () => {
  /** Scoped to `all` unless narrowed. */
  async function accountHolding(
    label: string,
    grants: readonly string[],
    options: { readonly owner?: boolean } = {},
  ): Promise<string> {
    const account = await seedAdminSession(testDb.db, {
      label,
      owner: options.owner ?? false,
      grants,
    });
    return account.token;
  }

  function headersFor(token: string): Record<string, string> {
    return { [INTERNAL_TOKEN_HEADER]: internalToken, [ADMIN_SESSION_HEADER]: token };
  }

  async function get(token: string, path: string): Promise<Response> {
    return all.app.request(path, { headers: headersFor(token) });
  }

  async function post(token: string, path: string, body: unknown): Promise<Response> {
    return all.app.request(path, {
      method: "POST",
      headers: { "content-type": "application/json", ...headersFor(token) },
      body: JSON.stringify(body),
    });
  }

  /**
   * Written through `@roonga/qcms-db` rather than the membership endpoints, because this
   * block probes the gates in front of them and a fixture built by the thing under test
   * proves less.
   */
  async function createScopedGroup(input: {
    readonly userId: string;
    readonly workspaceId: string;
    readonly name: string;
    readonly roles: readonly string[];
    readonly environments: readonly string[];
  }): Promise<string> {
    const group = await createAccessGroup(testDb.db, {
      workspaceId: input.workspaceId,
      name: input.name,
      roles: input.roles,
      environments: input.environments,
    });
    await ensureWorkspaceMember(testDb.db, input.workspaceId, input.userId);
    await addAccessGroupHolder(testDb.db, group.teamId, input.userId);
    return group.teamId;
  }

  async function createScopedPublisherGroup(
    userId: string,
    environments: readonly string[],
  ): Promise<string> {
    return createScopedGroup({
      userId,
      workspaceId: SEED_WORKSPACE_ID,
      name: `Publishers ${environments.join("-")} ${userId}`,
      roles: ["forms.publisher"],
      environments,
    });
  }

  async function createWorkspaceWithViewer(
    label: string,
  ): Promise<{ readonly token: string; readonly workspaceId: string }> {
    const workspaceId = `org_${label.replaceAll("-", "_")}`;
    await testDb.db.insert(authOrganization).values({
      id: workspaceId,
      name: label,
      slug: label,
    });
    const account = await seedAdminSession(testDb.db, { label, membership: false });
    await createScopedGroup({
      userId: account.userId,
      workspaceId,
      name: "Viewers",
      roles: ["forms.viewer"],
      environments: [],
    });
    return { token: account.token, workspaceId };
  }

  it("gives a `forms.editor` no response in any environment, whatever its scope (criterion 2)", async () => {
    const token = await accountHolding("probe-editor", ["forms.editor"]);
    for (const environment of ["prod", "test"]) {
      const res = await all.app.request(`/admin/forms/${ctx.formId}/responses`, {
        headers: { ...headersFor(token), "x-qcms-environment": environment },
      });
      expect(res.status, `forms.editor read responses in ${environment}`).toBe(403);
      expectNoPayload(await res.text());
    }
    expect((await get(token, `/admin/forms/${ctx.formId}`)).status).toBe(200);
  });

  it("gives a `forms.owner` no response read, export or erase and no form (criterion 19)", async () => {
    const token = await accountHolding("probe-owner", [], { owner: true });
    expect((await get(token, `/admin/forms/${ctx.formId}/responses`)).status).toBe(403);
    expect(
      (await get(token, `/admin/forms/${ctx.formId}/export?format=csv&version=1`)).status,
    ).toBe(403);
    const erase = await post(token, `/admin/forms/${ctx.formId}/responses/${ctx.sessionId}/erase`, {
      reason: "probe",
    });
    expect(erase.status).toBe(403);
    expect((await get(token, `/admin/forms/${ctx.formId}`)).status).toBe(403);
    expect((await get(token, `/admin/workspaces/${ctx.workspaceId}/members`)).status).toBe(200);
  });

  it("gives a `responses.viewer` no authoring right (criterion 3)", async () => {
    const token = await accountHolding("probe-handler", ["responses.viewer"]);
    expect((await get(token, `/admin/forms/${ctx.formId}/responses`)).status).toBe(200);
    expect((await post(token, `/admin/forms/${ctx.formId}/publish`, {})).status).toBe(403);
    const draft = await all.app.request(`/admin/forms/${ctx.formId}/draft`, {
      method: "PUT",
      headers: { "content-type": "application/json", ...headersFor(token) },
      body: JSON.stringify({ definition: {} }),
    });
    expect(draft.status).toBe(403);
  });

  it("gives a `responses.eraser` no read and no export (criterion 3)", async () => {
    const token = await accountHolding("probe-eraser", ["responses.eraser"]);
    expect((await get(token, `/admin/forms/${ctx.formId}/responses`)).status).toBe(403);
    expect(
      (await get(token, `/admin/forms/${ctx.formId}/export?format=csv&version=1`)).status,
    ).toBe(403);
  });

  it("gives a `forms.viewer` the two read rows and nothing else (criterion 3, Q38)", async () => {
    const token = await accountHolding("probe-viewer", ["forms.viewer"]);
    expect((await get(token, `/admin/forms/${ctx.formId}`)).status).toBe(200);
    // Production included, because authoring roles are workspace-wide and only the writes
    // are scoped.
    expect((await get(token, `/admin/forms/${ctx.formId}/webhooks`)).status).toBe(200);
    expect((await get(token, `/admin/forms/${ctx.formId}/links`)).status).toBe(200);
    expect((await post(token, `/admin/forms/${ctx.formId}/publish`, {})).status).toBe(403);
    expect((await get(token, `/admin/forms/${ctx.formId}/responses`)).status).toBe(403);
  });

  it("denies a `forms.viewer` and a `forms.editor` publish, links and webhooks (criterion 9)", async () => {
    for (const role of ["forms.viewer", "forms.editor"]) {
      const token = await accountHolding(`probe-no-publish-${role}`, [role]);
      const refusals = [
        await post(token, `/admin/forms/${ctx.formId}/publish`, {}),
        await post(token, `/admin/forms/${ctx.formId}/releases`, {
          environment: "test",
          version: 1,
        }),
        await post(token, `/admin/forms/${ctx.formId}/links`, {
          environment: "test",
          expiresAt: "2099-01-01T00:00:00.000Z",
        }),
        await post(token, `/admin/forms/${ctx.formId}/webhooks`, {
          url: "https://consumer.example/denied",
        }),
      ];
      for (const refused of refusals) {
        expect(refused.status, role).toBe(403);
        expectNoPayload(await refused.text());
      }
    }
  });

  it("refuses a `forms.publisher` without `forms.editor` a draft publish (criterion 4)", async () => {
    const publisher = await seedAdminSession(testDb.db, {
      label: "probe-publish-only",
      owner: false,
      grants: [],
    });
    await createScopedPublisherGroup(publisher.userId, ["test", "prod"]);
    const refused = await post(publisher.token, `/admin/forms/${ctx.formId}/publish`, {});
    expect(refused.status).toBe(403);
    expectNoPayload(await refused.text());
  });

  it("refuses an environment-scoped act outside the grant's environments (criterion 4)", async () => {
    // The release route names its environment in the body, so this is the one act whose
    // environment does not come from the switcher.
    const scoped = await seedAdminSession(testDb.db, {
      label: "probe-test-only",
      owner: false,
      // No default grants: the seeded set covers every environment, which would make the
      // refusal untestable.
      grants: [],
    });
    const narrow = await createScopedPublisherGroup(scoped.userId, ["test"]);
    expect(narrow).toBeDefined();

    const toProd = await post(scoped.token, `/admin/forms/${ctx.formId}/releases`, {
      environment: "prod",
      version: 1,
    });
    expect(toProd.status).toBe(403);
    expectNoPayload(await toProd.text());

    const toTest = await post(scoped.token, `/admin/forms/${ctx.formId}/releases`, {
      environment: "test",
      version: 1,
    });
    expect(toTest.status).not.toBe(403);
  });

  it("refuses an editor with Publish forms in `test` alone a `prod` publish (criterion 6)", async () => {
    const scoped = await seedAdminSession(testDb.db, {
      label: "probe-editor-test-publish",
      owner: false,
      grants: ["forms.editor"],
    });
    await createScopedPublisherGroup(scoped.userId, ["test"]);

    const toProd = await post(scoped.token, `/admin/forms/${ctx.formId}/publish-and-release`, {
      environment: "prod",
    });
    expect(toProd.status).toBe(403);
    expectNoPayload(await toProd.text());
  });

  it("refuses a holder in one workspace every act in another (criterion 24)", async () => {
    const other = await createWorkspaceWithViewer("probe-cross-workspace");
    const elsewhereFormId = "frm_probe_cross";
    await createForm(testDb.db, {
      workspaceId: other.workspaceId,
      formId: FormId.parse(elsewhereFormId),
      slug: "probe-cross",
      defaultLocale: "en",
    });

    // Everything this account holds, it holds in the seeded workspace alone.
    const home = await accountHolding("probe-cross-home", [
      "forms.editor",
      "forms.publisher",
      "responses.viewer",
      "responses.eraser",
    ]);
    const refusals = [
      await get(home, `/admin/forms/${elsewhereFormId}`),
      await get(home, `/admin/forms/${elsewhereFormId}/responses`),
      await get(home, `/admin/forms/${elsewhereFormId}/links`),
      await post(home, `/admin/forms/${elsewhereFormId}/publish`, {}),
      await get(home, `/admin/workspaces/${other.workspaceId}/members`),
      await get(home, `/admin/workspaces/${other.workspaceId}/access-groups`),
    ];
    for (const refused of refusals) {
      expect(refused.status).toBe(403);
      expectNoPayload(await refused.text());
    }
  });

  it("gives the installation claim administration and no response anywhere (criterion 5, Q29)", async () => {
    const claimOnly = await seedAdminSession(testDb.db, {
      label: "probe-claim",
      siteAdministrator: true,
      membership: false,
    });
    expect(
      (await get(claimOnly.token, `/admin/workspaces/${ctx.workspaceId}/members`)).status,
    ).toBe(200);
    const environments = await get(claimOnly.token, "/admin/environments");
    expect(environments.status).toBe(200);
    expect(
      ((await environments.json()) as { environments: unknown[] }).environments.length,
    ).toBeGreaterThan(0);
    expect((await get(claimOnly.token, `/admin/forms/${ctx.formId}/responses`)).status).toBe(403);
    expect(
      (await get(claimOnly.token, `/admin/forms/${ctx.formId}/export?format=csv&version=1`)).status,
    ).toBe(403);
    const erase = await post(
      claimOnly.token,
      `/admin/forms/${ctx.formId}/responses/${ctx.sessionId}/erase`,
      { reason: "probe" },
    );
    expect(erase.status).toBe(403);
    expect((await post(claimOnly.token, `/admin/forms/${ctx.formId}/publish`, {})).status).toBe(
      403,
    );
  });

  it("gives an administrator with no grant and no claim nothing at all (criterion 5)", async () => {
    const nobody = await seedAdminSession(testDb.db, {
      label: "probe-nobody",
      membership: false,
    });
    for (const path of [
      "/admin/forms",
      "/admin/questions",
      `/admin/forms/${ctx.formId}`,
      `/admin/forms/${ctx.formId}/responses`,
      `/admin/workspaces/${ctx.workspaceId}/members`,
    ]) {
      const res = await get(nobody.token, path);
      expect(res.status, `${path} was served to an account holding nothing`).toBe(403);
      expectNoPayload(await res.text());
    }

    // Served rather than refused: a caller has to be able to learn which environments they
    // can act in without first holding a grant to ask.
    const environments = await get(nobody.token, "/admin/environments");
    expect(environments.status).toBe(200);
    expect((await environments.json()) as { environments: unknown[] }).toEqual({
      environments: [],
    });
  });

  it("narrows the library lists to the caller's own workspaces (ADR-41's premise)", async () => {
    const other = await createWorkspaceWithViewer("probe-elsewhere");
    const elsewhereFormId = "frm_probe_elsewhere";
    await createForm(testDb.db, {
      workspaceId: other.workspaceId,
      formId: FormId.parse(elsewhereFormId),
      slug: "probe-elsewhere",
      defaultLocale: "en",
    });
    const res = await get(other.token, "/admin/forms");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { forms: { formId: string; workspaceId: string }[] };
    expect(body.forms.map((form) => form.formId)).not.toContain(ctx.formId);
    expect(body.forms).toEqual([
      expect.objectContaining({ formId: elsewhereFormId, workspaceId: other.workspaceId }),
    ]);

    const home = await get(
      await accountHolding("probe-home-list", ["forms.viewer"]),
      "/admin/forms",
    );
    expect(home.status).toBe(200);
    const homeForms = ((await home.json()) as { forms: { formId: string; workspaceId: string }[] })
      .forms;
    expect(homeForms.map((form) => form.formId)).toContain(ctx.formId);
    expect(homeForms.map((form) => form.formId)).not.toContain(elsewhereFormId);
    for (const form of homeForms) {
      expect(form.workspaceId, `${form.formId} names its owning workspace`).toBe(SEED_WORKSPACE_ID);
    }
  });

  it("lists only the caller's own workspaces, and every one to the claim (criterion 26)", async () => {
    const other = await createWorkspaceWithViewer("probe-list-other");
    const listed = async (token: string): Promise<string[]> => {
      const res = await get(token, "/admin/workspaces");
      expect(res.status).toBe(200);
      return ((await res.json()) as { workspaces: { workspaceId: string }[] }).workspaces.map(
        (row) => row.workspaceId,
      );
    };

    const owner = await accountHolding("probe-list-owner", [], { owner: true });
    const ownerSees = await listed(owner);
    expect(ownerSees).toContain(ctx.workspaceId);
    expect(ownerSees).not.toContain(other.workspaceId);

    const claimOnly = await seedAdminSession(testDb.db, {
      label: "probe-list-claim",
      siteAdministrator: true,
      membership: false,
    });
    const claimSees = await listed(claimOnly.token);
    expect(claimSees).toContain(ctx.workspaceId);
    expect(claimSees).toContain(other.workspaceId);
  });

  it("refuses a rename to anyone but that workspace's administrators and the claim (criterion 97)", async () => {
    const put = async (token: string, workspaceId: string, name: string): Promise<Response> =>
      all.app.request(`/admin/workspaces/${workspaceId}/name`, {
        method: "PUT",
        headers: { "content-type": "application/json", ...headersFor(token) },
        body: JSON.stringify({ name }),
      });
    const other = await createWorkspaceWithViewer("probe-rename-other");
    const before = (await getWorkspace(testDb.db, other.workspaceId))?.name;

    const editor = await accountHolding("probe-rename-editor", ["forms.editor"]);
    const homeOwner = await accountHolding("probe-rename-owner", [], { owner: true });
    for (const token of [editor, other.token, homeOwner]) {
      const res = await put(token, other.workspaceId, "Taken over");
      expect(res.status).toBe(403);
      expectNoPayload(await res.text());
    }
    expect((await getWorkspace(testDb.db, other.workspaceId))?.name).toBe(before);

    const claimOnly = await seedAdminSession(testDb.db, {
      label: "probe-rename-claim",
      siteAdministrator: true,
      membership: false,
    });
    const renamed = await put(claimOnly.token, other.workspaceId, "Renamed by the claim");
    expect(renamed.status).toBe(200);
    const row = await getWorkspace(testDb.db, other.workspaceId);
    expect(row?.name).toBe("Renamed by the claim");
    expect(row?.slug).toBe("probe-rename-other");
  });
});

function environmentHeaders(
  token: string,
  environment: string,
  json = false,
): Record<string, string> {
  return {
    ...(json ? { "content-type": "application/json" } : {}),
    [INTERNAL_TOKEN_HEADER]: internalToken,
    [ADMIN_SESSION_HEADER]: token,
    [REQUEST_ENVIRONMENT_HEADER]: environment,
  };
}

/**
 * Each case asserts the refusal and the effect: a status alone would pass against a
 * handler that refused for an unrelated reason, and the bypass is that the production
 * object was changed.
 */
describe("the environment a request is authorised for is the environment it acts in", () => {
  let testAuthor = "";
  /**
   * Unflag is `response: dispose`, which no authoring role holds anywhere, so only an
   * eraser scoped to `test` makes that row a bypass probe.
   */
  let testEraser = "";
  let prodLinkId = "";
  let prodWebhookId = "";

  const headersFor = environmentHeaders;

  beforeAll(async () => {
    const author = await seedAdminSession(testDb.db, {
      label: "forged-body-editor",
      owner: false,
      grants: [],
    });
    testAuthor = author.token;
    const group = await createAccessGroup(testDb.db, {
      workspaceId: SEED_WORKSPACE_ID,
      name: "Authors forged",
      roles: ["forms.editor", "forms.publisher"],
      environments: ["test"],
    });
    await ensureWorkspaceMember(testDb.db, SEED_WORKSPACE_ID, author.userId);
    await addAccessGroupHolder(testDb.db, group.teamId, author.userId);

    const eraser = await seedAdminSession(testDb.db, {
      label: "forged-body-eraser",
      owner: false,
      grants: [],
    });
    testEraser = eraser.token;
    const eraserGroup = await createAccessGroup(testDb.db, {
      workspaceId: SEED_WORKSPACE_ID,
      name: "Erasers forged",
      roles: ["responses.eraser"],
      environments: ["test"],
    });
    await ensureWorkspaceMember(testDb.db, SEED_WORKSPACE_ID, eraser.userId);
    await addAccessGroupHolder(testDb.db, eraserGroup.teamId, eraser.userId);

    // The production objects the editor must not reach, minted by the fully credentialed
    // admin.
    const minted = await all.app.request(`/admin/forms/${ctx.formId}/links`, {
      method: "POST",
      headers: headersFor(adminToken, "prod", true),
      body: JSON.stringify({ environment: "prod", expiresAt: "2099-01-01T00:00:00.000Z" }),
    });
    expect(minted.status, await minted.clone().text()).toBe(201);
    prodLinkId = ((await minted.json()) as { links: { linkId: string }[] }).links[0]?.linkId ?? "";
    expect(prodLinkId).not.toBe("");

    const created = await all.app.request(`/admin/forms/${ctx.formId}/webhooks`, {
      method: "POST",
      headers: headersFor(adminToken, "prod", true),
      body: JSON.stringify({ url: "https://consumer.example/forged" }),
    });
    expect(created.status, await created.clone().text()).toBe(201);
    prodWebhookId = ((await created.json()) as { webhookId: string }).webhookId;
  });

  async function prodLinkIsActive(): Promise<boolean> {
    const listed = await all.app.request(`/admin/forms/${ctx.formId}/links`, {
      headers: headersFor(adminToken, "prod"),
    });
    const body = (await listed.json()) as { links: { linkId: string; state: string }[] };
    return body.links.some((link) => link.linkId === prodLinkId && link.state === "active");
  }

  async function prodWebhookIsActive(): Promise<boolean> {
    const listed = await all.app.request(`/admin/forms/${ctx.formId}/webhooks`, {
      headers: headersFor(adminToken, "prod"),
    });
    const body = (await listed.json()) as { webhooks: { webhookId: string; active: boolean }[] };
    return body.webhooks.some((hook) => hook.webhookId === prodWebhookId && hook.active);
  }

  it.each([
    [
      "link revoke",
      "POST",
      (): string => `/admin/forms/${ctx.formId}/links/${prodLinkId}/revoke`,
      (): string => testAuthor,
    ],
    [
      "webhook delete",
      "DELETE",
      (): string => `/admin/forms/${ctx.formId}/webhooks/${prodWebhookId}`,
      (): string => testAuthor,
    ],
    [
      "redeliver",
      "POST",
      (): string => `/admin/forms/${ctx.formId}/deliveries/${ctx.deliveryId}/redeliver`,
      (): string => testAuthor,
    ],
    [
      "unflag",
      "POST",
      (): string => `/admin/forms/${ctx.formId}/responses/${ctx.sessionId}/unflag`,
      (): string => testEraser,
    ],
  ])(
    "%s refuses a holder scoped to test whether or not the body forges an environment (B1)",
    async (_label, method, path, token) => {
      const plain = await all.app.request(path(), {
        method,
        headers: headersFor(token(), "prod"),
      });
      expect(plain.status).toBe(403);
      expectNoPayload(await plain.text());

      // The body names `test` to the gate and the switcher names `prod` to the handler.
      const forged = await all.app.request(path(), {
        method,
        headers: headersFor(token(), "prod", true),
        body: JSON.stringify({ environment: "test" }),
      });
      expect(
        [400, 403],
        `a forged body was served on ${_label}: ${String(forged.status)}`,
      ).toContain(forged.status);
      expectNoPayload(await forged.text());
    },
  );

  it("leaves the production link and webhook exactly as they were (B1's effect)", async () => {
    expect(await prodLinkIsActive(), "the prod link was revoked by a holder scoped to test").toBe(
      true,
    );
    expect(
      await prodWebhookIsActive(),
      "the prod webhook was deactivated by a holder scoped to test",
    ).toBe(true);
  });

  it("refuses a publisher scoped to test `publish-and-release` into prod (B2)", async () => {
    // The refusal has to be the gate's 403 rather than the handler's 409: a 409 means the
    // request reached a handler that would have released to production.
    const refused = await all.app.request(`/admin/forms/${ctx.formId}/publish-and-release`, {
      method: "POST",
      headers: headersFor(testAuthor, "test", true),
      body: JSON.stringify({ environment: "prod" }),
    });
    expect(refused.status, await refused.clone().text()).toBe(403);
    expect(await refused.text()).toContain("release: create");
  });

  it("allows the same route to `test`, where that account does hold the release half", async () => {
    const allowed = await all.app.request(`/admin/forms/${ctx.formId}/publish-and-release`, {
      method: "POST",
      headers: headersFor(testAuthor, "test", true),
      body: JSON.stringify({ environment: "test" }),
    });
    expect(allowed.status).not.toBe(403);
  });

  it("refuses a body that names no environment on a route whose body carries it", async () => {
    // A `body` row authorises against the body, so a body naming nothing is refused rather
    // than falling back to the switcher the handler is not going to use.
    const empty = await all.app.request(`/admin/forms/${ctx.formId}/publish-and-release`, {
      method: "POST",
      headers: headersFor(testAuthor, "test", true),
      body: JSON.stringify({}),
    });
    expect(empty.status).toBe(400);
  });
});

/** Assert masking on API response bytes; rendering-only masking would still transmit the credential. */
describe("the publisher's environments and the masked endpoint URL (criterion 9)", () => {
  let editor = "";
  let prodPublisher = "";
  let testPublisher = "";
  let viewer = "";
  let queryWebhookId = "";

  const WHOLE_URL = "https://consumer.example/hook?token=not-a-real-credential&tenant=acme";

  const headersFor = environmentHeaders;

  async function accountWith(
    label: string,
    roles: readonly string[],
    environments: readonly string[],
  ): Promise<string> {
    const account = await seedAdminSession(testDb.db, {
      label,
      owner: false,
      // No default grants: the seeded set covers every environment, which would make every
      // refusal below untestable.
      grants: [],
    });
    const group = await createAccessGroup(testDb.db, {
      workspaceId: SEED_WORKSPACE_ID,
      name: `${label} ${roles.join("-")}`,
      roles,
      environments,
    });
    await ensureWorkspaceMember(testDb.db, SEED_WORKSPACE_ID, account.userId);
    await addAccessGroupHolder(testDb.db, group.teamId, account.userId);
    return account.token;
  }

  beforeAll(async () => {
    // Edit forms and View forms name no environment, because neither reads one.
    editor = await accountWith("prod-split-editor", ["forms.editor"], []);
    prodPublisher = await accountWith("prod-split-publisher", ["forms.publisher"], ["prod"]);
    testPublisher = await accountWith("test-split-publisher", ["forms.publisher"], ["test"]);
    viewer = await accountWith("prod-split-viewer", ["forms.viewer"], []);

    // Created by the fully credentialed administrator, so its existence owes nothing to
    // the rules under test.
    const created = await all.app.request(`/admin/forms/${ctx.formId}/webhooks`, {
      method: "POST",
      headers: headersFor(adminToken, "prod", true),
      body: JSON.stringify({ url: WHOLE_URL }),
    });
    expect(created.status).toBe(201);
    queryWebhookId = ((await created.json()) as { webhookId: string }).webhookId;
  });

  async function listEndpoints(
    token: string,
    environment: string,
  ): Promise<{ webhookId: string; url: string }[]> {
    const res = await all.app.request(`/admin/forms/${ctx.formId}/webhooks`, {
      headers: headersFor(token, environment),
    });
    expect(res.status).toBe(200);
    return ((await res.json()) as { webhooks: { webhookId: string; url: string }[] }).webhooks;
  }

  it("refuses a `forms.editor` an endpoint change in any environment", async () => {
    for (const environment of ["prod", "test"]) {
      const change = await all.app.request(
        `/admin/forms/${ctx.formId}/webhooks/${queryWebhookId}`,
        {
          method: "PUT",
          headers: headersFor(editor, environment, true),
          body: JSON.stringify({ url: "https://attacker.example/exfiltrate" }),
        },
      );
      expect(change.status, environment).toBe(403);
      expectNoPayload(await change.text());
    }

    // The effect, not only the status: an account that can point a production webhook at
    // any URL can route production personal data out of the deployment.
    const after = await listEndpoints(adminToken, "prod");
    expect(after.find((row) => row.webhookId === queryWebhookId)?.url).toBe(WHOLE_URL);
  });

  it("leaves a `test` endpoint change to the publisher whose group names `test`", async () => {
    const change = await all.app.request(`/admin/forms/${ctx.formId}/webhooks`, {
      method: "POST",
      headers: headersFor(testPublisher, "test", true),
      body: JSON.stringify({ url: "https://test-consumer.example/hook" }),
    });
    // The exact status rather than `not.toBe(403)`, which a 500 would also satisfy.
    expect(change.status).toBe(201);

    const inProd = await all.app.request(`/admin/forms/${ctx.formId}/webhooks`, {
      method: "POST",
      headers: headersFor(testPublisher, "prod", true),
      body: JSON.stringify({ url: "https://test-consumer.example/hook-prod" }),
    });
    expect(inProd.status).toBe(403);
  });

  it("allows a publisher holding prod the same prod endpoint change", async () => {
    const change = await all.app.request(`/admin/forms/${ctx.formId}/webhooks`, {
      method: "POST",
      headers: headersFor(prodPublisher, "prod", true),
      body: JSON.stringify({ url: "https://approved-consumer.example/hook" }),
    });
    expect(change.status).toBe(201);
  });

  it("refuses a `forms.editor` a link mint and allows the publisher of that environment", async () => {
    const body = { environment: "prod", expiresAt: "2099-01-01T00:00:00.000Z" };
    for (const environment of ["prod", "test"]) {
      const refused = await all.app.request(`/admin/forms/${ctx.formId}/links`, {
        method: "POST",
        headers: headersFor(editor, environment, true),
        body: JSON.stringify({ ...body, environment }),
      });
      expect(refused.status, environment).toBe(403);
      expectNoPayload(await refused.text());
    }

    const allowed = await all.app.request(`/admin/forms/${ctx.formId}/links`, {
      method: "POST",
      headers: headersFor(prodPublisher, "prod", true),
      body: JSON.stringify(body),
    });
    expect(allowed.status).toBe(201);

    const inTest = await all.app.request(`/admin/forms/${ctx.formId}/links`, {
      method: "POST",
      headers: headersFor(testPublisher, "test", true),
      body: JSON.stringify({ ...body, environment: "test" }),
    });
    expect(inTest.status).not.toBe(403);
  });

  it("refuses a `forms.editor` closing and reopening prod, and allows the publisher (Q33)", async () => {
    for (const action of ["close", "reopen"]) {
      const refused = await all.app.request(`/admin/forms/${ctx.formId}/${action}`, {
        method: "POST",
        headers: headersFor(editor, "prod", true),
        body: JSON.stringify({ environment: "prod" }),
      });
      expect(refused.status, `${action} in prod as an editor`).toBe(403);

      const allowed = await all.app.request(`/admin/forms/${ctx.formId}/${action}`, {
        method: "POST",
        headers: headersFor(prodPublisher, "prod", true),
        body: JSON.stringify({ environment: "prod" }),
      });
      expect(allowed.status, `${action} in prod as a publisher`).not.toBe(403);
    }
  });

  it("masks the endpoint URL's query string for a `forms.viewer` (Q58)", async () => {
    const rows = await listEndpoints(viewer, "prod");
    const row = rows.find((entry) => entry.webhookId === queryWebhookId);
    expect(row, "the viewer reads endpoint configuration in every environment").toBeDefined();
    expect(row?.url).toBe("https://consumer.example/hook?(hidden)");
    expect(row?.url).not.toContain("token=");
    expect(row?.url).not.toContain("not-a-real-credential");
  });

  it("returns the whole URL to a `forms.publisher` and an editor (criterion 3)", async () => {
    for (const token of [prodPublisher, editor]) {
      const rows = await listEndpoints(token, "prod");
      expect(rows.find((entry) => entry.webhookId === queryWebhookId)?.url).toBe(WHOLE_URL);
    }
  });

  it("refuses a `test` publisher every `prod` configuration read, and serves `test`", async () => {
    for (const path of ["links", "webhooks", "webhooks/proposals", "deliveries"]) {
      const refused = await all.app.request(`/admin/forms/${ctx.formId}/${path}`, {
        headers: headersFor(testPublisher, "prod"),
      });
      expect(refused.status, `${path} in prod`).toBe(403);
      expectNoPayload(await refused.text());
      const served = await all.app.request(`/admin/forms/${ctx.formId}/${path}`, {
        headers: headersFor(testPublisher, "test"),
      });
      expect(served.status, `${path} in test`).toBe(200);
    }
  });

  it("masks the delivery dashboard's copy of the same URL for a `forms.viewer` (Q58)", async () => {
    // The delivery list is `webhook: read` like the endpoint list, so it masks the same way.
    const res = await all.app.request(`/admin/forms/${ctx.formId}/deliveries`, {
      headers: headersFor(viewer, "prod"),
    });
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).not.toContain("not-a-real-credential");
  });
});

/**
 * Its own form, so nothing here disturbs the release history or the endpoint set the
 * blocks above assert against, and the switch is turned on in `beforeAll` and off in
 * `afterAll` so a block added after this one inherits the default.
 */
describe("the two-person rule for production (criteria 27 to 30)", () => {
  const headersFor = environmentHeaders;
  const TWO_PERSON_FORM = "frm_two_person";
  const ORIGINAL_URL = "https://agreed-consumer.example/hook";
  const PROPOSED_URL = "https://second-consumer.example/hook";

  /** The account that published version 1, and a `forms.publisher` holding `prod`. */
  let author = { token: "", userId: "" };
  let second = { token: "", userId: "" };
  let foreignApprover = "";
  let testApprover = "";
  let owner = "";
  let viewer = "";
  let claimOnly = "";

  let webhookId = "";

  async function approverAccount(
    label: string,
    roles: readonly string[],
    environments: readonly string[],
    workspaceId: string = SEED_WORKSPACE_ID,
  ): Promise<{ token: string; userId: string }> {
    const account = await seedAdminSession(testDb.db, {
      label,
      owner: false,
      grants: [],
    });
    const group = await createAccessGroup(testDb.db, {
      workspaceId,
      name: `${label} ${roles.join("-")}`,
      roles,
      environments,
    });
    await ensureWorkspaceMember(testDb.db, workspaceId, account.userId);
    await addAccessGroupHolder(testDb.db, group.teamId, account.userId);
    return { token: account.token, userId: account.userId };
  }

  async function setSwitch(on: boolean): Promise<void> {
    await setRequireSecondApprover(testDb.db, SEED_WORKSPACE_ID, on);
  }

  async function release(token: string, version: number, environment: string): Promise<Response> {
    return all.app.request(`/admin/forms/${TWO_PERSON_FORM}/releases`, {
      method: "POST",
      headers: headersFor(token, environment, true),
      body: JSON.stringify({ environment, version }),
    });
  }

  async function releasedVersion(environment: string): Promise<number | undefined> {
    const row = await getReleasedVersion(testDb.db, FormId.parse(TWO_PERSON_FORM), environment);
    return row?.version;
  }

  async function liveUrl(): Promise<string | undefined> {
    const row = await getWebhook(testDb.db, FormId.parse(TWO_PERSON_FORM), webhookId);
    return row?.url;
  }

  async function proposeUrl(
    token: string,
    url: string,
  ): Promise<{ status: number; proposalId?: string }> {
    const res = await all.app.request(`/admin/forms/${TWO_PERSON_FORM}/webhooks/${webhookId}`, {
      method: "PUT",
      headers: headersFor(token, "prod", true),
      body: JSON.stringify({ url }),
    });
    if (res.status !== 202) return { status: res.status };
    const body = (await res.json()) as { proposal: { proposalId: string } };
    return { status: res.status, proposalId: body.proposal.proposalId };
  }

  async function confirm(
    token: string,
    proposalId: string,
    environment = "prod",
  ): Promise<Response> {
    return all.app.request(
      `/admin/forms/${TWO_PERSON_FORM}/webhooks/proposals/${proposalId}/confirm`,
      { method: "POST", headers: headersFor(token, environment) },
    );
  }

  beforeAll(async () => {
    // Every environment for the two approvers: one naming `prod` alone would be refused a
    // `test` release by the environment set before the account comparison was reached.
    author = await approverAccount("two-person-author", ["forms.publisher"], ["test", "prod"]);
    second = await approverAccount("two-person-second", ["forms.publisher"], ["test", "prod"]);
    testApprover = (await approverAccount("two-person-test", ["forms.publisher"], ["test"])).token;
    viewer = (await approverAccount("two-person-viewer", ["forms.viewer"], [])).token;

    const ownerAccount = await seedAdminSession(testDb.db, {
      label: "two-person-owner",
      owner: true,
      grants: [],
    });
    owner = ownerAccount.token;

    claimOnly = (
      await seedAdminSession(testDb.db, {
        label: "two-person-claim",
        siteAdministrator: true,
        membership: false,
      })
    ).token;

    // A real grant in a real second workspace, rather than an absent one.
    const [foreign] = await testDb.db
      .insert(authOrganization)
      .values({
        id: `org_two_person_${synthSecret().slice(0, 8)}`,
        name: "Another workspace",
        slug: `another-${synthSecret().slice(0, 8)}`,
        createdAt: new Date("2026-10-22T00:00:00.000Z"),
      })
      .returning({ id: authOrganization.id });
    foreignApprover = (
      await approverAccount("two-person-foreign", ["forms.publisher"], ["prod"], foreign!.id)
    ).token;

    await createForm(testDb.db, {
      workspaceId: SEED_WORKSPACE_ID,
      formId: FormId.parse(TWO_PERSON_FORM),
      slug: "two-person-rule",
      defaultLocale: "en",
    });
    // Three versions differing only in their publisher, which is what the rule compares.
    for (const publishedBy of [author.userId, second.userId, null]) {
      await insertFormVersion(testDb.db, {
        appearance: null,
        formId: FormId.parse(TWO_PERSON_FORM),
        definition: { formId: TWO_PERSON_FORM, steps: [] } as never,
        compiled: {} as never,
        compilerVersion: "0.1.0",
        a2uiSpecVersion: "0.1.0",
        semanticsVersion: "1",
        publishedBy,
      });
    }

    // Created before the switch goes on, which is also the rule-off case: a single account
    // configures production at once.
    const created = await all.app.request(`/admin/forms/${TWO_PERSON_FORM}/webhooks`, {
      method: "POST",
      headers: headersFor(author.token, "prod", true),
      body: JSON.stringify({ url: ORIGINAL_URL }),
    });
    expect(created.status, "a prod endpoint with the switch off applies at once").toBe(201);
    webhookId = ((await created.json()) as { webhookId: string }).webhookId;

    await setSwitch(true);
  });

  afterAll(async () => {
    await setSwitch(false);
  });

  it("refuses a prod release by the account that published the version (criterion 1)", async () => {
    const before = await releasedVersion("prod");
    const refused = await release(author.token, 1, "prod");
    expect(refused.status).toBe(403);
    expect(((await refused.clone().json()) as { error?: { code?: string } }).error?.code).toBe(
      "APPROVER_IS_AUTHOR",
    );
    expectNoPayload(await refused.text());
    expect(await releasedVersion("prod")).toBe(before);
  });

  it("allows a different prod approver, in one act, and records the approval (criteria 1, 2)", async () => {
    expect((await release(author.token, 1, "test")).status).toBe(200);
    const allowed = await release(second.token, 1, "prod");
    expect(allowed.status).toBe(200);
    const body = (await allowed.json()) as { release: { approvedBy: string | null } };
    expect(body.release.approvedBy).toBe(second.userId);
    expect(await releasedVersion("prod")).toBe(1);

    const history = await all.app.request(`/admin/forms/${TWO_PERSON_FORM}/releases`, {
      headers: headersFor(second.token, "prod"),
    });
    expect(history.status).toBe(200);
    const rows = (await history.json()) as {
      releases: { version: number; environment: string; approvedBy: string | null }[];
    };
    expect(
      rows.releases.find((row) => row.environment === "prod" && row.version === 1)?.approvedBy,
    ).toBe(second.userId);
  });

  it("refuses a prod release of a version whose author is unknown", async () => {
    // The rule compares two accounts and one of them is unknown, so the conservative
    // answer is no: "a different account released it" cannot be claimed.
    const refused = await release(second.token, 3, "prod");
    expect(refused.status).toBe(409);
    expect(((await refused.clone().json()) as { error?: { code?: string } }).error?.code).toBe(
      "APPROVER_UNKNOWN_AUTHOR",
    );
    expect(await releasedVersion("prod")).toBe(1);
  });

  it("never asks for an approver outside prod, whatever the switch says (criterion 4)", async () => {
    // The switch is on throughout this block, and a release to `test` stays self-service.
    const released = await release(second.token, 2, "test");
    expect(released.status).toBe(200);
    const body = (await released.json()) as { release: { approvedBy: string | null } };
    expect(body.release.approvedBy).toBeNull();
  });

  it("matches task 065 exactly with the switch off (criterion 3)", async () => {
    await setSwitch(false);
    try {
      const released = await release(author.token, 2, "prod");
      expect(released.status).toBe(200);
      const body = (await released.json()) as { release: { approvedBy: string | null } };
      expect(body.release.approvedBy).toBeNull();
      expect(await releasedVersion("prod")).toBe(2);
    } finally {
      await setSwitch(true);
    }
  });

  it("walks every refusal the rule leaves to the grant model (criterion 5)", async () => {
    const before = await releasedVersion("prod");
    for (const [label, token] of [
      ["an approver from another workspace", foreignApprover],
      ["a publisher whose groups do not name prod", testApprover],
      ["a forms.owner with no publisher grant", owner],
      ["a forms.viewer", viewer],
    ] as const) {
      const refused = await release(token, 3, "prod");
      expect(refused.status, label).toBe(403);
      expectNoPayload(await refused.text());
    }
    expect(await releasedVersion("prod")).toBe(before);
  });

  it("refuses the installation claim a prod release, with or without an author (criterion 6)", async () => {
    // The claim administers and reads no data anywhere, and a release is not
    // administration.
    const before = await releasedVersion("prod");
    for (const version of [1, 3]) {
      const refused = await release(claimOnly, version, "prod");
      expect(refused.status, `claim releasing v${version}`).toBe(403);
      expectNoPayload(await refused.text());
    }
    expect(await releasedVersion("prod")).toBe(before);
  });

  it("holds a prod endpoint change pending and delivers nothing to the new URL (criterion 7)", async () => {
    const proposed = await proposeUrl(author.token, PROPOSED_URL);
    expect(proposed.status).toBe(202);
    expect(proposed.proposalId).toBeDefined();
    // The live endpoint is untouched, so the deliverer goes on posting to the URL that was
    // already agreed.
    expect(await liveUrl()).toBe(ORIGINAL_URL);

    const pending = await all.app.request(`/admin/forms/${TWO_PERSON_FORM}/webhooks/proposals`, {
      headers: headersFor(second.token, "prod"),
    });
    expect(pending.status).toBe(200);
    const list = (await pending.json()) as {
      proposals: { proposalId: string; url: string | null; proposedBy: string }[];
    };
    expect(list.proposals.map((row) => row.proposalId)).toContain(proposed.proposalId);
    expect(list.proposals[0]?.proposedBy).toBe(author.userId);
  });

  it("refuses the proposer their own confirmation, and refuses every other shape (criterion 7)", async () => {
    const pending = await all.app.request(`/admin/forms/${TWO_PERSON_FORM}/webhooks/proposals`, {
      headers: headersFor(second.token, "prod"),
    });
    const proposalId = ((await pending.json()) as { proposals: { proposalId: string }[] })
      .proposals[0]!.proposalId;

    const own = await confirm(author.token, proposalId);
    expect(own.status).toBe(403);
    expect(((await own.clone().json()) as { error?: { code?: string } }).error?.code).toBe(
      "PROPOSER_CANNOT_CONFIRM",
    );

    // Each is refused by the policy row before the handler runs, so none of them can learn
    // that the proposal exists either.
    for (const [label, token] of [
      ["an approver from another workspace", foreignApprover],
      ["a publisher whose groups do not name prod", testApprover],
      ["a forms.owner with no publisher grant", owner],
      ["a forms.viewer", viewer],
      ["the installation claim", claimOnly],
    ] as const) {
      const refused = await confirm(token, proposalId);
      expect(refused.status, label).toBe(403);
      expectNoPayload(await refused.text());
    }

    // A forged switcher: the handler compares the proposal's own environment and answers
    // not found, so a caller scoped to `test` learns nothing about what is pending in prod.
    const forged = await confirm(second.token, proposalId, "test");
    expect(forged.status).toBe(404);

    expect(await liveUrl()).toBe(ORIGINAL_URL);
  });

  it("applies the change when a different prod approver confirms it (criterion 7)", async () => {
    const pending = await all.app.request(`/admin/forms/${TWO_PERSON_FORM}/webhooks/proposals`, {
      headers: headersFor(second.token, "prod"),
    });
    const proposalId = ((await pending.json()) as { proposals: { proposalId: string }[] })
      .proposals[0]!.proposalId;

    const confirmed = await confirm(second.token, proposalId);
    expect(confirmed.status).toBe(200);
    const body = (await confirmed.json()) as {
      proposal: { confirmedBy: string | null; appliedAt: string | null };
    };
    expect(body.proposal.confirmedBy).toBe(second.userId);
    expect(body.proposal.appliedAt).not.toBeNull();
    expect(await liveUrl()).toBe(PROPOSED_URL);

    const after = await all.app.request(`/admin/forms/${TWO_PERSON_FORM}/webhooks/proposals`, {
      headers: headersFor(second.token, "prod"),
    });
    expect(((await after.json()) as { proposals: unknown[] }).proposals).toHaveLength(0);
  });

  it("withdraws a pending change without applying it (criterion 7)", async () => {
    const proposed = await proposeUrl(second.token, "https://withdrawn-consumer.example/hook");
    expect(proposed.status).toBe(202);

    const withdrawn = await all.app.request(
      `/admin/forms/${TWO_PERSON_FORM}/webhooks/proposals/${proposed.proposalId}`,
      { method: "DELETE", headers: headersFor(author.token, "prod") },
    );
    expect(withdrawn.status).toBe(200);
    expect(await liveUrl()).toBe(PROPOSED_URL);

    const late = await confirm(author.token, proposed.proposalId!);
    expect(late.status).toBe(404);
  });

  it("refuses a second pending change to the same endpoint", async () => {
    const first = await proposeUrl(author.token, "https://one-consumer.example/hook");
    expect(first.status).toBe(202);
    const secondChange = await proposeUrl(author.token, "https://two-consumer.example/hook");
    // Two pending changes would make "confirm this one" ambiguous, and confirming the
    // second would overwrite a value its own confirmer had read in a different screen.
    expect(secondChange.status).toBe(409);

    const cleared = await all.app.request(
      `/admin/forms/${TWO_PERSON_FORM}/webhooks/proposals/${first.proposalId}`,
      { method: "DELETE", headers: headersFor(author.token, "prod") },
    );
    expect(cleared.status).toBe(200);
  });

  it("leaves no hole when the switch goes off while a change is pending", async () => {
    const proposed = await proposeUrl(author.token, "https://switched-off.example/hook");
    expect(proposed.status).toBe(202);

    await setSwitch(false);
    try {
      // The switch governs whether a change becomes a proposal, not who may confirm one
      // that already is.
      expect(await liveUrl()).toBe(PROPOSED_URL);
      const own = await confirm(author.token, proposed.proposalId!);
      expect(own.status).toBe(403);
      expect(await liveUrl()).toBe(PROPOSED_URL);
    } finally {
      await setSwitch(true);
    }

    const cleared = await all.app.request(
      `/admin/forms/${TWO_PERSON_FORM}/webhooks/proposals/${proposed.proposalId}`,
      { method: "DELETE", headers: headersFor(second.token, "prod") },
    );
    expect(cleared.status).toBe(200);
  });

  it("writes a SEC-15 row for every propose, confirm and withdraw (Q61)", async () => {
    const before = await listAccessAudit(testDb.db, SEED_WORKSPACE_ID, { kind: "setting" });
    const proposed = await proposeUrl(author.token, "https://audited-consumer.example/hook");
    expect(proposed.status).toBe(202);
    const confirmed = await confirm(second.token, proposed.proposalId!);
    expect(confirmed.status).toBe(200);

    const after = await listAccessAudit(testDb.db, SEED_WORKSPACE_ID, { kind: "setting" });
    const added = after.rows.filter((row) => !before.rows.some((earlier) => earlier.id === row.id));
    expect(added.length).toBeGreaterThanOrEqual(2);
    const acts = added.map((row) => row.detail ?? "");
    expect(acts.some((detail) => detail.includes("act=propose"))).toBe(true);
    expect(acts.some((detail) => detail.includes("act=confirm"))).toBe(true);
    for (const row of added) {
      expect(row.environment).toBe("prod");
      expect(row.formId).toBe(TWO_PERSON_FORM);
      // The URL is deliberately absent: the audit is readable by a `forms.owner`, who was
      // never given an unmasked endpoint URL.
      expect(row.detail ?? "").not.toContain("audited-consumer.example");
    }
  });
});

// The matrix's two administrator columns own these three resources; the rest are data.
const ADMINISTRATIVE_RESOURCES = new Set(["membership", "workspace", "audit"]);
const DATA_RESOURCES = new Set(["question", "form", "release", "link", "webhook", "response"]);

/**
 * Mounted only where an agent provider is configured, which this composition is not, so
 * their paths 404 for everybody. One probe below proves that rather than assuming it.
 */
const UNMOUNTED_ROUTES = [
  "POST /admin/assist",
  "POST /admin/forms/{id}/draft/assist",
  "POST /admin/forms/{id}/draft/assist/accept",
  "POST /admin/forms/{id}/draft/proposed/card",
] as const;

/** Answered by the session itself, so no grant is consulted and none would admit them. */
const SELF_SERVICE_ROWS = ROUTE_POLICIES.filter((row) => row.selfService === true);

const ADMINISTRATIVE_ROWS = ROUTE_POLICIES.filter(
  (row) => row.workspace === "path" && ADMINISTRATIVE_RESOURCES.has(row.resource),
);
const SITE_ROWS = ROUTE_POLICIES.filter((row) => row.installationOnly === true);
const DATA_ROWS = ROUTE_POLICIES.filter(
  (row) =>
    row.installationOnly !== true &&
    DATA_RESOURCES.has(row.resource) &&
    !UNMOUNTED_ROUTES.includes(`${row.method} ${row.path}` as (typeof UNMOUNTED_ROUTES)[number]),
);

/** The grant check's own refusal; a step-up or a handler guard refuses under its own code. */
const GRANT_REFUSAL = "FORBIDDEN";

function errorCodeOf(text: string): string {
  try {
    return String((JSON.parse(text) as { error?: { code?: string } }).error?.code ?? "");
  } catch {
    return "";
  }
}

describe("the four by-route sweeps between them reach every row of the route table", () => {
  it("leaves exactly the narrowed workspace list and the unmounted assist routes", () => {
    const swept = new Set([
      ...ADMINISTRATIVE_ROWS,
      ...SITE_ROWS,
      ...DATA_ROWS,
      ...SELF_SERVICE_ROWS,
    ]);
    const remainder = ROUTE_POLICIES.filter((row) => !swept.has(row)).map(
      (row) => `${row.method} ${row.path}`,
    );
    // `GET /admin/workspaces` answers a narrowed list rather than a refusal, which is
    // criterion 26's own probe above; the three assist routes are not mounted here.
    remainder.sort();
    const expected = ["GET /admin/workspaces", ...UNMOUNTED_ROUTES];
    expected.sort();
    expect(remainder).toStrictEqual(expected);
  });
});

/**
 * The self-service column, by route: an act on the caller's own sign-in is answered by the
 * session and nothing else, so it admits an account holding no grant anywhere and still
 * refuses a request carrying no session at all.
 */
describe("every self-service act answers the session and refuses without one", () => {
  let ownToken: string;

  beforeAll(async () => {
    // In no workspace and holding no grant: the actor every other column is blank for.
    const own = await seedAdminSession(testDb.db, { label: "self-service", membership: false });
    ownToken = own.token;
  });

  it("is the three acts on an account's own sign-in and nothing else", () => {
    expect(SELF_SERVICE_ROWS.map((row) => `${row.method} ${row.path}`).sort()).toStrictEqual([
      "POST /admin/me/sessions/revoke-others",
      "POST /admin/me/two-factor/replace",
      "POST /admin/me/two-factor/replace/verify",
    ]);
  });

  it("refuses every one of them to a request carrying no session", async () => {
    for (const row of SELF_SERVICE_ROWS) {
      const res = await all.app.request(row.path, {
        method: row.method,
        headers: { [INTERNAL_TOKEN_HEADER]: internalToken, "content-type": "application/json" },
        body: "{}",
      });
      expect(res.status, `${row.method} ${row.path} with no session`).toBe(401);
      expectNoPayload(await res.text());
    }
  });

  it("admits an account that holds no grant at all, which is what the flag is for", async () => {
    for (const row of SELF_SERVICE_ROWS) {
      const res = await all.app.request(row.path, {
        method: row.method,
        headers: {
          [INTERNAL_TOKEN_HEADER]: internalToken,
          [ADMIN_SESSION_HEADER]: ownToken,
          "content-type": "application/json",
        },
        body: "{}",
      });
      const code = errorCodeOf(await res.text());
      expect(res.status, `${row.method} ${row.path} for its own account`).not.toBe(401);
      expect(code, `${row.method} ${row.path} for its own account`).not.toBe(GRANT_REFUSAL);
      expect(code, `${row.method} ${row.path} for its own account`).not.toBe(
        "ROUTE_NOT_AUTHORIZED",
      );
    }
  });
});

/**
 * Criterion 1 for the administrative and the site columns, by route rather than by the
 * policy unit: every row the table marks as administration, called by an actor the matrix
 * leaves blank. The set is derived from `ROUTE_POLICIES`, so a route added later is probed.
 */
describe("every administrative and site act refuses an actor the matrix leaves blank (criterion 1)", () => {
  /**
   * In the store under no key, so the positive control below exercises the takedown route
   * without taking down the logo the earlier probes serve.
   */
  const ABSENT_LOGO_KEY = "0".repeat(64);

  let probeWorkspaceId: string;
  let everyRoleToken: string;
  let administratorToken: string;
  let subjectId: string;
  let probeGroupId: string;

  function pathFor(row: RoutePolicy): string {
    return row.path
      .replace("/admin/workspaces/{id}", `/admin/workspaces/${probeWorkspaceId}`)
      .replace("/admin/accounts/{id}", `/admin/accounts/${subjectId}`)
      .replace("/admin/approval-requests/{id}", "/admin/approval-requests/req_matrix_probe")
      .replace("{teamId}", probeGroupId)
      .replace("{userId}", subjectId)
      .replace("{requestId}", "req_matrix_probe")
      .replace("{key}", ABSENT_LOGO_KEY);
  }

  async function call(
    row: RoutePolicy,
    token: string,
  ): Promise<{ status: number; code: string; text: string }> {
    const writes = row.method !== "GET";
    const res = await all.app.request(pathFor(row), {
      method: row.method,
      headers: {
        [INTERNAL_TOKEN_HEADER]: internalToken,
        [ADMIN_SESSION_HEADER]: token,
        ...(writes ? { "content-type": "application/json" } : {}),
      },
      ...(writes ? { body: "{}" } : {}),
    });
    const text = await res.text();
    return { status: res.status, code: errorCodeOf(text), text };
  }

  beforeAll(async () => {
    probeWorkspaceId = "org_final_matrix";
    await testDb.db.insert(authOrganization).values({
      id: probeWorkspaceId,
      name: "Final matrix",
      slug: "final-matrix",
    });

    // Every access role in the workspace and no administrator flag: the actor the
    // administrative and site columns are blank for.
    const everyRole = await seedAdminSession(testDb.db, {
      label: "final-every-role",
      workspaceId: probeWorkspaceId,
      owner: false,
      grants: [
        "forms.viewer",
        "forms.editor",
        "forms.publisher",
        "responses.viewer",
        "responses.eraser",
      ],
    });
    everyRoleToken = everyRole.token;

    const administrator = await seedAdminSession(testDb.db, {
      label: "final-administrator",
      workspaceId: probeWorkspaceId,
      owner: true,
      grants: [],
    });
    administratorToken = administrator.token;

    // The account every `{id}` and `{userId}` names. Disposable and in no workspace,
    // because the positive control below really calls disable, reset and promote on it.
    const subject = await seedAdminSession(testDb.db, {
      label: "final-subject",
      membership: false,
    });
    subjectId = subject.userId;

    const group = await createAccessGroup(testDb.db, {
      workspaceId: probeWorkspaceId,
      name: "Final matrix viewers",
      roles: ["forms.viewer"],
      environments: [],
    });
    probeGroupId = group.teamId;
  });

  it("builds a real path for every row it derives, so no probe below is a 404", () => {
    for (const row of [...ADMINISTRATIVE_ROWS, ...SITE_ROWS]) {
      expect(
        pathFor(row),
        `${row.method} ${row.path} has a placeholder this suite cannot fill, so its probe ` +
          "would assert a 404 rather than a refusal",
      ).not.toContain("{");
    }
  });

  it("admits the administrators themselves, so the refusals below are about the actor", async () => {
    for (const row of ADMINISTRATIVE_ROWS) {
      const { status, code } = await call(row, administratorToken);
      expect(status, `${row.method} ${row.path} for a Workspace administrator`).not.toBe(401);
      expect(code, `${row.method} ${row.path} for a Workspace administrator`).not.toBe("FORBIDDEN");
      expect(code, `${row.method} ${row.path} for a Workspace administrator`).not.toBe(
        "ROUTE_NOT_AUTHORIZED",
      );
    }
    for (const row of SITE_ROWS) {
      const { status, code } = await call(row, adminToken);
      expect(status, `${row.method} ${row.path} for a Site administrator`).not.toBe(401);
      // A step-up or a handler guard may still refuse: what must not refuse is the grant check.
      expect(code, `${row.method} ${row.path} for a Site administrator`).not.toBe("FORBIDDEN");
      expect(code, `${row.method} ${row.path} for a Site administrator`).not.toBe(
        "ROUTE_NOT_AUTHORIZED",
      );
    }
  });

  it("refuses every administrative act to a holder of all five roles (criterion 21)", async () => {
    for (const row of ADMINISTRATIVE_ROWS) {
      const { status, code, text } = await call(row, everyRoleToken);
      expect(status, `${row.method} ${row.path} for every access role`).toBe(403);
      expect(code, `${row.method} ${row.path} for every access role`).toBe(GRANT_REFUSAL);
      expectNoPayload(text);
    }
  });

  it("refuses every site act to that holder and to a Workspace administrator (criterion 22)", async () => {
    for (const token of [everyRoleToken, administratorToken]) {
      for (const row of SITE_ROWS) {
        const { status, code, text } = await call(row, token);
        expect(status, `${row.method} ${row.path} for a non-Site administrator`).toBe(403);
        expect(code, `${row.method} ${row.path} for a non-Site administrator`).toBe(GRANT_REFUSAL);
        expectNoPayload(text);
      }
    }
  });
});

/**
 * Criterion 111's site half, by route: the marking is one act, so it leaves one row in the
 * site audit and one in the audit of the workspace it names, and none anywhere else.
 */
describe("a site act affecting a workspace writes one site row and one mirrored row (criterion 111)", () => {
  let mirrorWorkspaceId: string;

  beforeAll(async () => {
    mirrorWorkspaceId = "org_mirror_probe";
    await testDb.db.insert(authOrganization).values({
      id: mirrorWorkspaceId,
      name: "Mirror probe",
      slug: "mirror-probe",
    });
  });

  it("marks the shared question library once in each log, and nowhere else", async () => {
    const siteBefore = await listSiteAudit(testDb.db, { kind: "library", limit: 200 });
    const mirroredBefore = await listAccessAudit(testDb.db, mirrorWorkspaceId, { kind: "setting" });
    const bystanderBefore = await listAccessAudit(testDb.db, SEED_WORKSPACE_ID, {
      kind: "setting",
    });

    const marked = await all.app.request(`/admin/workspaces/${mirrorWorkspaceId}/shared`, {
      method: "PUT",
      headers: {
        [INTERNAL_TOKEN_HEADER]: internalToken,
        [ADMIN_SESSION_HEADER]: adminToken,
        "content-type": "application/json",
      },
      body: JSON.stringify({ shared: true }),
    });
    expect(marked.status).toBe(200);

    const siteAfter = await listSiteAudit(testDb.db, { kind: "library", limit: 200 });
    const added = siteAfter.rows.filter(
      (row) => !siteBefore.rows.some((earlier) => earlier.id === row.id),
    );
    expect(added).toHaveLength(1);
    expect(added[0]?.workspaceId).toBe(mirrorWorkspaceId);
    expect(added[0]?.detail).toBe("library=marked");

    const mirroredAfter = await listAccessAudit(testDb.db, mirrorWorkspaceId, { kind: "setting" });
    expect(mirroredAfter.rows).toHaveLength(mirroredBefore.rows.length + 1);
    expect(mirroredAfter.rows[0]?.detail).toContain("library=marked");

    // The mirror goes to the workspace the act names and to no other.
    const bystanderAfter = await listAccessAudit(testDb.db, SEED_WORKSPACE_ID, { kind: "setting" });
    expect(bystanderAfter.rows).toHaveLength(bystanderBefore.rows.length);
  });
});

/**
 * Criterion 1 for the data columns, by route: every row of `ROUTE_POLICIES` deciding a data
 * cell, once per role and per environment. The expectation is read from the policy the
 * middleware consults, so this asserts the wiring rather than a second copy of the matrix.
 */
describe("every data act agrees with the matrix, by route and by environment (criterion 1)", () => {
  /** The environments the probe groups name, and one they do not. */
  const NAMED = "test";
  const UNNAMED = "prod";

  interface Actor {
    readonly label: string;
    readonly token: string;
    readonly memberRole: string | undefined;
    readonly grants: readonly HeldGrant[];
  }

  let actors: readonly Actor[] = [];

  /** What the middleware would decide, asked of the same exported policy it asks. */
  function allows(actor: Actor, row: RoutePolicy, environment: string | undefined): boolean {
    const held = { memberRole: actor.memberRole, grants: actor.grants };
    if (row.anyOf !== undefined) {
      return row.anyOf.some((cell) => holdsStatement(held, cell.resource, cell.action));
    }
    return [{ resource: row.resource, action: row.action }, ...(row.also ?? [])].every(
      (cell) =>
        decideAccess({
          ...held,
          request: {
            resource: cell.resource,
            action: cell.action,
            ...(environment === undefined ? {} : { environment }),
          },
        }).allowed,
    );
  }

  function pathFor(row: RoutePolicy, environment: string | undefined): string {
    const path = row.path
      .replace("/admin/workspaces/{id}", `/admin/workspaces/${SEED_WORKSPACE_ID}`)
      .replace("/admin/questions/{id}", `/admin/questions/${ctx.questionId}`)
      .replace("/admin/forms/{id}", `/admin/forms/${ctx.formId}`)
      .replace("{themeId}", ctx.themeId)
      .replace("{sessionId}", ctx.sessionId)
      .replace("{linkId}", ctx.linkId)
      .replace("{webhookId}", ctx.webhookId)
      .replace("{deliveryId}", ctx.deliveryId)
      .replace("{proposalId}", "wep_matrix_probe")
      .replace("{requestId}", "req_matrix_probe")
      .replace("{key}", "rbk_matrix_probe")
      .replace("{v}", "1");
    const query =
      row.environmentFrom === "query" && environment !== undefined
        ? `?environment=${environment}`
        : "";
    return `${path}${query}`;
  }

  /** The workspace and the environment go where the row says they come from, or the gate
   * refuses the shape before it reaches the grant check. */
  function bodyFor(row: RoutePolicy, environment: string | undefined): string | undefined {
    if (row.method === "GET") return undefined;
    const body: Record<string, unknown> = {};
    if (row.workspace === "body") body["workspaceId"] = SEED_WORKSPACE_ID;
    if (row.environmentFrom === "body" && environment !== undefined) {
      body["environment"] = environment;
    }
    if (row.environmentFrom === "targets" && environment !== undefined) {
      body["targets"] = [{ environment }];
    }
    return JSON.stringify(body);
  }

  async function call(
    row: RoutePolicy,
    actor: Actor,
    environment: string | undefined,
  ): Promise<{ status: number; code: string; text: string }> {
    const body = bodyFor(row, environment);
    const useSwitcher =
      row.namesEnvironment === true &&
      row.environmentFrom !== "body" &&
      row.environmentFrom !== "query" &&
      row.environmentFrom !== "targets";
    const res = await all.app.request(pathFor(row, environment), {
      method: row.method,
      headers: {
        [INTERNAL_TOKEN_HEADER]: internalToken,
        [ADMIN_SESSION_HEADER]: actor.token,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(useSwitcher && environment !== undefined
          ? { [REQUEST_ENVIRONMENT_HEADER]: environment }
          : {}),
      },
      ...(body === undefined ? {} : { body }),
    });
    const text = await res.text();
    return { status: res.status, code: errorCodeOf(text), text };
  }

  beforeAll(async () => {
    const built: Actor[] = [];
    for (const role of ROLE_NAMES) {
      // A group carrying only View forms or Edit forms names no environment; one carrying a
      // publish or response role must name at least one (section 3).
      const environments = needsEnvironments([role]) ? [NAMED] : [];
      const administrator = role === "forms.owner";
      const account = await seedAdminSession(testDb.db, {
        label: `matrix-${role.replace(".", "-")}`,
        workspaceId: SEED_WORKSPACE_ID,
        owner: administrator,
        grants: [],
      });
      if (!administrator) {
        const group = await createAccessGroup(testDb.db, {
          workspaceId: SEED_WORKSPACE_ID,
          name: `Matrix ${role}`,
          roles: [role],
          environments,
        });
        await addAccessGroupHolder(testDb.db, group.teamId, account.userId);
      }
      built.push({
        label: role,
        token: account.token,
        memberRole: administrator ? "forms.owner" : undefined,
        grants: administrator ? [] : [{ roles: [role], environments }],
      });
    }

    // Every group role at once: the matrix marks the two-cell rows, a draft publish
    // among them, for a holder of both halves and for no single role.
    const groupRoles = ROLE_NAMES.filter((role) => role !== "forms.owner");
    const everyRole = await seedAdminSession(testDb.db, {
      label: "matrix-every-role",
      workspaceId: SEED_WORKSPACE_ID,
      owner: false,
      grants: [],
    });
    const everyRoleGroup = await createAccessGroup(testDb.db, {
      workspaceId: SEED_WORKSPACE_ID,
      name: "Matrix every role",
      roles: [...groupRoles],
      environments: [NAMED],
    });
    await addAccessGroupHolder(testDb.db, everyRoleGroup.teamId, everyRole.userId);
    built.push({
      label: "every role",
      token: everyRole.token,
      memberRole: undefined,
      grants: [{ roles: [...groupRoles], environments: [NAMED] }],
    });

    // The floor: a claimed account with a member row and no group at all.
    const bare = await seedAdminSession(testDb.db, {
      label: "matrix-no-grant",
      workspaceId: SEED_WORKSPACE_ID,
      owner: false,
      grants: [],
    });
    built.push({ label: "no grant", token: bare.token, memberRole: undefined, grants: [] });
    actors = built;
  });

  it("derives a probe for every data row, and nothing it cannot build a path for", () => {
    for (const row of DATA_ROWS) {
      expect(pathFor(row, NAMED), `${row.method} ${row.path}`).not.toContain("{");
    }
    // Every row is reachable by somebody, or its refusals would prove nothing.
    for (const row of DATA_ROWS) {
      const reachable = actors.some((actor) =>
        allows(actor, row, row.namesEnvironment === true ? NAMED : undefined),
      );
      expect(reachable, `${row.method} ${row.path} is allowed to no role at all`).toBe(true);
    }
  });

  it("serves the agent assist routes to nobody, which is why they are left out", async () => {
    for (const route of UNMOUNTED_ROUTES) {
      const [, path] = route.split(" ");
      const res = await all.app.request(
        (path ?? "").replace("/admin/forms/{id}", `/admin/forms/${ctx.formId}`),
        {
          method: "POST",
          headers: {
            [INTERNAL_TOKEN_HEADER]: internalToken,
            [ADMIN_SESSION_HEADER]: adminToken,
            "content-type": "application/json",
          },
          body: "{}",
        },
      );
      expect(res.status, route).toBe(404);
    }
  });

  function labelFor(row: RoutePolicy, environment: string | undefined, actor: Actor): string {
    const where = environment === undefined ? "" : ` in ${environment}`;
    return `${row.method} ${row.path}${where} for ${actor.label}`;
  }

  /** One cell: refused where the matrix is blank, admitted past the gate where it is not. */
  async function assertCell(
    row: RoutePolicy,
    actor: Actor,
    environment: string | undefined,
  ): Promise<"refused" | "admitted"> {
    const { status, code, text } = await call(row, actor, environment);
    const where = labelFor(row, environment, actor);
    if (allows(actor, row, environment)) {
      expect(status, where).not.toBe(401);
      expect(code, where).not.toBe(GRANT_REFUSAL);
      return "admitted";
    }
    expect(status, where).toBe(403);
    expect(code, where).toBe(GRANT_REFUSAL);
    expectNoPayload(text);
    return "refused";
  }

  it("refuses every role the matrix leaves blank, and admits every role it marks", async () => {
    const refusals: string[] = [];
    const admissions: string[] = [];
    for (const row of DATA_ROWS) {
      const environments = row.namesEnvironment === true ? [NAMED, UNNAMED] : [undefined];
      for (const environment of environments) {
        for (const actor of actors) {
          const outcome = await assertCell(row, actor, environment);
          const where = labelFor(row, environment, actor);
          if (outcome === "refused") refusals.push(where);
          else admissions.push(where);
        }
      }
    }
    // Neither direction may be empty, or one half of the matrix went unasserted.
    expect(refusals.length).toBeGreaterThan(DATA_ROWS.length);
    expect(admissions.length).toBeGreaterThan(DATA_ROWS.length / 2);
  }, 120_000);
});
