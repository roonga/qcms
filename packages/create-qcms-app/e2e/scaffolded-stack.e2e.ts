/**
 * Assertion half of `scripts/scaffold-e2e.mjs`. Speaks plain HTTP and imports nothing from
 * this workspace, so a shared helper cannot be right about a shape the shipped image gets wrong.
 */

import { beforeAll, describe, expect, it } from "vitest";

/** Read a variable the orchestrator sets, failing loudly rather than defaulting. */
function required(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === "") {
    throw new Error(
      `${name} is unset. Run this project through \`pnpm qcms:scaffold-e2e\`, which starts the stack it drives.`,
    );
  }
  return value;
}

const API = required("QCMS_SCAFFOLD_API_URL");
const PORTAL = required("QCMS_SCAFFOLD_PORTAL_URL");
const ADMIN = required("QCMS_SCAFFOLD_ADMIN_URL");
/** The origin the scaffolder was told about; differs from `PORTAL` inside the dev container. */
const PORTAL_BASE_URL = required("QCMS_SCAFFOLD_PORTAL_BASE_URL");
/** The admin origin better-auth was configured to trust. Its `Origin` check compares by equality. */
const ADMIN_BASE_URL = required("QCMS_SCAFFOLD_ADMIN_BASE_URL");
const INTERNAL_TOKEN = required("QCMS_SCAFFOLD_INTERNAL_TOKEN");
const ADMIN_EMAIL = required("QCMS_SCAFFOLD_ADMIN_EMAIL");
const ADMIN_PASSWORD = required("QCMS_SCAFFOLD_ADMIN_PASSWORD");
/** Generated per run: a literal is a hard-coded credential the lint gate flags. */
const CHOSEN_PASSWORD = `scaffold-chosen-${Buffer.from(crypto.getRandomValues(new Uint8Array(18))).toString("base64url")}`;

/** One run's identifiers, so a repeat run against a kept stack does not collide. */
const RUN = Date.now()
  .toString(36)
  .replace(/[^a-z0-9]/g, "");
const QUESTION_ID = `q_scaffold_${RUN}`;
const FORM_ID = `frm_scaffold_${RUN}`;

let adminSession = "";

function headers(extra: Readonly<Record<string, string>> = {}): Record<string, string> {
  return { "x-qcms-internal-token": INTERNAL_TOKEN, "content-type": "application/json", ...extra };
}

function adminHeaders(): Record<string, string> {
  return headers({ "x-qcms-admin-session": adminSession });
}

/**
 * Send the configured portal origin rather than the dialed address so the CSRF check also detects a wrongly
 * scaffolded base URL.
 */
function portalPostHeaders(sessionCookie: string): Record<string, string> {
  return {
    cookie: sessionCookie,
    "content-type": "application/json",
    origin: PORTAL_BASE_URL,
  };
}

/** Fetch and parse, failing with the body rather than with `undefined is not an object`. */
async function json(
  url: string,
  init: RequestInit,
  expectedStatus: readonly number[],
): Promise<Record<string, unknown>> {
  const response = await fetch(url, init);
  const body = await response.text();
  if (!expectedStatus.includes(response.status)) {
    throw new Error(
      `${init.method ?? "GET"} ${url} returned ${String(response.status)}, expected one of ${expectedStatus.join(", ")}.\n${body}`,
    );
  }
  return body === "" ? {} : (JSON.parse(body) as Record<string, unknown>);
}

describe("a scaffolded QCMS deployment", () => {
  beforeAll(async () => {
    // `Origin` must be the admin origin (better-auth `trustedOrigins`); anything else is a 403.
    // The bare token is in the response body; the cookie value is `<token>.<signature>`.
    const signInResponse = await fetch(`${API}/api/auth/sign-in/email`, {
      method: "POST",
      headers: headers({ origin: ADMIN_BASE_URL }),
      body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
    });
    const signInBody = await signInResponse.text();
    if (signInResponse.status !== 200) {
      throw new Error(`sign-in returned ${String(signInResponse.status)}.\n${signInBody}`);
    }
    expect(typeof (JSON.parse(signInBody) as Record<string, unknown>)["token"]).toBe("string");

    // The bootstrap password is provisional: every admin route answers 401 until it is changed.
    // The auth mount reads the cookie, not `x-qcms-admin-session`; `getSetCookie()` keeps
    // signed values unfolded.
    const sessionCookie = signInResponse.headers
      .getSetCookie()
      .map((cookie) => cookie.split(";")[0])
      .join("; ");
    expect(sessionCookie).not.toBe("");

    const changed = await json(
      `${API}/api/auth/change-password`,
      {
        method: "POST",
        headers: headers({ origin: ADMIN_BASE_URL, cookie: sessionCookie }),
        body: JSON.stringify({
          currentPassword: ADMIN_PASSWORD,
          newPassword: CHOSEN_PASSWORD,
          // Read the new session token after password change; the sign-in session must be revoked so a stolen token
          // cannot outlive its credential.
          revokeOtherSessions: true,
        }),
      },
      [200],
    );
    expect(typeof changed["token"]).toBe("string");
    adminSession = String(changed["token"]);
  }, 60_000);

  it("forces the provisional bootstrap credential to be changed before any admin route", async () => {
    const stale = await fetch(`${API}/api/auth/sign-in/email`, {
      method: "POST",
      headers: headers({ origin: ADMIN_BASE_URL }),
      body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
    });
    expect(stale.status).not.toBe(200);

    const reachable = await fetch(`${API}/admin/questions`, { headers: adminHeaders() });
    expect(reachable.ok).toBe(true);
  });

  it("serves both applications", async () => {
    expect((await fetch(`${PORTAL}/`)).ok).toBe(true);
    expect((await fetch(`${ADMIN}/healthz`)).ok).toBe(true);
  });

  it("answers the portal health probe its own image healthcheck dials", async () => {
    const response = await fetch(`${PORTAL}/healthz`);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("ok\n");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("reports ready, which means the one-shot migration ran before the API started", async () => {
    const ready = await fetch(`${API}/ready`, { headers: headers() });
    expect(ready.ok).toBe(true);
  });

  it("refuses an admin call with no service token, so SEC-4 survived the scaffold", async () => {
    const response = await fetch(`${API}/admin/questions`, {
      headers: { "x-qcms-admin-session": adminSession },
    });
    expect(response.status).toBe(401);
  });

  it("refuses an admin call with no session, so the admin gate survived too", async () => {
    const response = await fetch(`${API}/admin/questions`, { headers: headers() });
    expect(response.status).toBe(401);
  });

  it("makes the first account a one-person site under the access model", async () => {
    // `qcms:create-admin` is the only path to the first account (SEC-1), and under the
    // access model it leaves a Site administrator who is also the first workspace's
    // Workspace administrator and in all four starter groups.
    const access = (await json(`${API}/admin/me/access`, { headers: adminHeaders() }, [200])) as {
      installationAdmin?: boolean;
      capabilities?: { siteConfiguration?: boolean; workspaces?: boolean; authoring?: boolean };
      workspaces?: { memberRole?: string | null; grants?: { name?: string }[] }[];
    };
    expect(access.installationAdmin).toBe(true);
    expect(access.capabilities?.siteConfiguration).toBe(true);
    expect(access.capabilities?.workspaces).toBe(true);
    expect(access.capabilities?.authoring).toBe(true);
    const first = access.workspaces?.[0];
    expect(first?.memberRole).toBe("forms.owner");
    expect((first?.grants ?? []).map((grant) => grant.name).sort()).toEqual([
      "Authors",
      "Publishers",
      "Response erasers",
      "Response viewers",
    ]);
  });

  it("serves the account directory to that account and to no session at all", async () => {
    // A site act that no workspace grant reaches, so a scaffold whose policy table went
    // missing would serve it to anybody.
    const directory = (await json(`${API}/admin/accounts`, { headers: adminHeaders() }, [200])) as {
      accounts?: { email?: string; role?: string }[];
      total?: number;
    };
    expect(directory.total).toBeGreaterThanOrEqual(1);
    expect(
      (directory.accounts ?? []).some(
        (account) => account.email === ADMIN_EMAIL && account.role === "site-administrator",
      ),
    ).toBe(true);

    const anonymous = await fetch(`${API}/admin/accounts`, { headers: headers() });
    expect(anonymous.status).toBe(401);
  });

  it("refuses a second account while the scaffold configures no outbound mail", async () => {
    // The first account is the only one that needs no emailed link, so every later create
    // is refused rather than leaving an account nobody can claim.
    const refused = await fetch(`${API}/admin/accounts`, {
      method: "POST",
      headers: adminHeaders(),
      body: JSON.stringify({ email: `scaffold.${RUN}@accounts.test` }),
    });
    expect(refused.status).toBe(409);
    const body = await refused.text();
    expect(body).toContain("MAIL_NOT_CONFIGURED");
    // A refusal carries no link and no credential.
    expect(body).not.toContain("http");
  });

  it("completes the scenario-1 loop: author, publish, release, link, respond, submit, read back", async () => {
    await json(
      `${API}/admin/questions`,
      {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({
          slug: `scaffold-${RUN}`,
          definition: {
            type: "shortText",
            questionId: QUESTION_ID,
            label: { en: "Policy holder name" },
            required: true,
          },
        }),
      },
      [201, 200],
    );
    await json(
      `${API}/admin/questions/${QUESTION_ID}/versions/1/publish`,
      { method: "POST", headers: adminHeaders() },
      [200],
    );

    await json(
      `${API}/admin/forms`,
      {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({ formId: FORM_ID, slug: `scaffold-${RUN}`, defaultLocale: "en" }),
      },
      [201, 200],
    );
    const draft = await json(
      `${API}/admin/forms/${FORM_ID}/draft`,
      {
        method: "PUT",
        headers: adminHeaders(),
        body: JSON.stringify({
          definition: {
            formId: FORM_ID,
            defaultLocale: "en",
            title: { en: "Scaffold smoke" },
            steps: [
              {
                stepId: "stp_only",
                title: { en: "Your details" },
                items: [{ questionId: QUESTION_ID, version: 1 }],
              },
            ],
            rules: [],
          },
        }),
      },
      [200],
    );
    expect(draft["issues"]).toStrictEqual([]);

    const published = await json(
      `${API}/admin/forms/${FORM_ID}/publish`,
      { method: "POST", headers: adminHeaders() },
      [200, 201],
    );
    expect(published["version"]).toBe(1);

    // 2b. Publishing serves nothing; a session resolves the version released to its
    //     environment (ADR-40). `prod` is the unprefixed one a scaffold serves.
    await json(
      `${API}/admin/forms/${FORM_ID}/releases`,
      {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({ environment: "test", version: published["version"] }),
      },
      [200, 201],
    );
    const released = await json(
      `${API}/admin/forms/${FORM_ID}/releases`,
      {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({
          environment: "prod",
          version: published["version"],
          fromEnvironment: "test",
        }),
      },
      [200, 201],
    );
    expect(released["version"]).toBe(1);

    // Environment is required without a default; minting also verifies the configured public origin.
    const minted = await json(
      `${API}/admin/forms/${FORM_ID}/links`,
      {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({
          environment: "prod",
          expiresAt: "2999-01-01T00:00:00.000Z",
          oneTime: false,
          count: 1,
        }),
      },
      [201, 200],
    );
    const links = minted["links"] as { url: string }[];
    expect(links).toHaveLength(1);
    const linkUrl = links[0]?.url ?? "";
    expect(linkUrl.startsWith(`${PORTAL_BASE_URL}/l/`)).toBe(true);

    // 4. Redeem it through the portal address this run dials, not the minted origin.
    const redeemed = await fetch(`${PORTAL}${new URL(linkUrl).pathname}`, { redirect: "manual" });
    expect(redeemed.status).toBe(303);
    const sessionCookie = (redeemed.headers.getSetCookie() ?? [])
      .map((cookie) => cookie.split(";")[0] ?? "")
      .join("; ");
    expect(sessionCookie).toMatch(/qcms_session_prod_[A-Za-z0-9_-]{22}=ses_/);
    // Next's absolute Location uses the container bind address; follow only the path.
    const sessionPath = new URL(redeemed.headers.get("location") ?? "", PORTAL).pathname;
    expect(sessionPath).toMatch(/^\/s\/ses_/);

    const step = await json(
      `${PORTAL}${sessionPath}/step`,
      { headers: { cookie: sessionCookie } },
      [200],
    );
    expect(JSON.stringify(step)).toContain(QUESTION_ID);

    await json(
      `${PORTAL}${sessionPath}/answers`,
      {
        method: "POST",
        headers: portalPostHeaders(sessionCookie),
        body: JSON.stringify({ questionId: QUESTION_ID, value: "Alex Respondent" }),
      },
      [200],
    );
    const submitted = await json(
      `${PORTAL}${sessionPath}/submit`,
      {
        method: "POST",
        headers: portalPostHeaders(sessionCookie),
        body: JSON.stringify({}),
      },
      [200],
    );
    expect(submitted["ok"]).toBe(true);

    // 5a. `create-admin` makes the first account a member of all four starter groups, so
    //     Response viewers already grants it the read.
    const workspaces = (await json(
      `${API}/admin/workspaces`,
      { headers: adminHeaders() },
      [200],
    )) as { workspaces?: { workspaceId?: string }[] };
    const workspaceId = workspaces.workspaces?.[0]?.workspaceId;
    expect(typeof workspaceId).toBe("string");

    const groups = (await json(
      `${API}/admin/workspaces/${String(workspaceId)}/access-groups`,
      { headers: adminHeaders() },
      [200],
    )) as { groups?: { name?: string }[] };
    expect((groups.groups ?? []).map((row) => row.name).sort()).toEqual([
      "Authors",
      "Publishers",
      "Response erasers",
      "Response viewers",
    ]);

    const responses = await json(
      `${API}/admin/forms/${FORM_ID}/responses`,
      { headers: adminHeaders() },
      [200],
    );
    expect(JSON.stringify(responses)).toContain("ses_");

    const sessionId = sessionPath.slice("/s/".length);
    const detail = await json(
      `${API}/admin/forms/${FORM_ID}/responses/${sessionId}`,
      { headers: adminHeaders() },
      [200],
    );
    expect(JSON.stringify(detail)).toContain("Alex Respondent");
  }, 120_000);
});
