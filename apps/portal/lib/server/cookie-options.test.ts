import { describe, expect, it } from "vitest";

import {
  DEFAULT_SESSION_MAX_AGE_SECONDS,
  environmentCookiePrefix,
  formKey,
  maxAgeFrom,
  packSessionCookie,
  sessionCookieName,
  sessionCookieOptions,
  unpackSessionCookie,
} from "./cookie-options";

const SESSION_ID = "ses_0123456789abcdef0123456789abcdef";
const TOKEN = "eyJzZXNzaW9uSWQiOiJzZXNfMSJ9.c2lnbmF0dXJlLWJ5dGVz";

/**
 * Exit criterion 4: the session cookie is httpOnly + SameSite, and secure in
 * production. The session bearer never reaches client JS (httpOnly) and is not
 * usable cross-site (SameSite).
 */
describe("session cookie options", () => {
  it("is always httpOnly and SameSite=lax on the path it is given", () => {
    const opts = sessionCookieOptions(false, "/test");
    expect(opts.httpOnly).toBe(true);
    expect(opts.sameSite).toBe("lax");
    expect(opts.path).toBe("/test");
  });

  it("is secure in production and not secure in local http dev", () => {
    expect(sessionCookieOptions(true, "/").secure).toBe(true);
    expect(sessionCookieOptions(false, "/").secure).toBe(false);
  });
});

describe("maxAgeFrom", () => {
  const now = new Date("2026-07-20T12:00:00.000Z");

  it("is what is left of the session's own lifetime", () => {
    expect(maxAgeFrom("2026-07-20T13:00:00.000Z", now)).toBe(3600);
  });

  it("floors a part second rather than rounding up past the session", () => {
    expect(maxAgeFrom("2026-07-20T12:00:01.900Z", now)).toBe(1);
  });

  it.each(["2026-07-20T11:59:59.000Z", "2026-07-20T12:00:00.000Z", "not-a-date"])(
    "is nothing at all for %s, which is no lifetime to grant",
    (expiresAt) => {
      expect(maxAgeFrom(expiresAt, now)).toBe(0);
    },
  );

  // The flat default is still what a caller naming no lifetime gets.
  it("is not the cookie's own default, which only an absent argument reaches", () => {
    expect(sessionCookieOptions(true, "/").maxAge).toBe(DEFAULT_SESSION_MAX_AGE_SECONDS);
    expect(sessionCookieOptions(true, "/", maxAgeFrom("not-a-date", now)).maxAge).toBe(0);
  });
});

describe("the cookie name, one per environment and form (SEC-2)", () => {
  it("keys a form by a fixed-length digest of its slug, whatever the slug holds", async () => {
    for (const slug of ["survey", "a b;c=d/e", "ünïcödé", "x".repeat(500)]) {
      expect(await formKey(slug)).toMatch(/^[A-Za-z0-9_-]{22}$/);
    }
    expect(await formKey("survey")).toBe(await formKey("survey"));
    expect(await formKey("survey")).not.toBe(await formKey("survey-2"));
  });

  it("names each environment and form apart", async () => {
    const key = await formKey("survey");
    expect(sessionCookieName("prod", key)).toBe(`qcms_session_prod_${key}`);
    expect(sessionCookieName("test", key)).toBe(`qcms_session_test_${key}`);
    expect(sessionCookieName("prod", await formKey("other"))).not.toBe(
      sessionCookieName("prod", key),
    );
  });

  it.each(["", "Prod", "pro_d", "te;st", "test/x", "1test", "a".repeat(33)])(
    "names nothing for the environment %j",
    async (environment) => {
      expect(environmentCookiePrefix(environment)).toBeUndefined();
      expect(sessionCookieName(environment, await formKey("survey"))).toBeUndefined();
    },
  );

  it.each(["short", "survey; Path=/", "A".repeat(23)])("names nothing for the key %j", (key) => {
    expect(sessionCookieName("prod", key)).toBeUndefined();
  });
});

describe("the cookie value", () => {
  it("round-trips a session id and its token", () => {
    const packed = packSessionCookie(SESSION_ID, TOKEN);
    expect(packed).toBe(`${SESSION_ID}.${TOKEN}`);
    expect(unpackSessionCookie(packed)).toEqual({ sessionId: SESSION_ID, token: TOKEN });
  });

  it.each([
    ["no session id", TOKEN],
    ["a bare session id", SESSION_ID],
    ["a foreign id prefix", `frm_abc.${TOKEN}`],
    ["a three-part token", `${SESSION_ID}.${TOKEN}.extra`],
    ["a cookie separator", `${SESSION_ID}.${TOKEN};x`],
    ["whitespace", ` ${SESSION_ID}.${TOKEN}`],
    ["an over-long token", `${SESSION_ID}.${"a".repeat(1025)}.sig`],
    ["nothing", ""],
  ])("ignores a value with %s", (_label, value) => {
    expect(unpackSessionCookie(value)).toBeUndefined();
  });

  it("ignores an absent value and refuses to pack a malformed pair", () => {
    expect(unpackSessionCookie(undefined)).toBeUndefined();
    expect(packSessionCookie("not-a-session", TOKEN)).toBeUndefined();
    expect(packSessionCookie(SESSION_ID, "no-dot")).toBeUndefined();
  });
});
