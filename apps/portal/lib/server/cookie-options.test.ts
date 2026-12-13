import { describe, expect, it } from "vitest";

import {
  DEFAULT_SESSION_MAX_AGE_SECONDS,
  maxAgeFrom,
  sessionCookieOptions,
} from "./cookie-options";

/**
 * Exit criterion 4: the session cookie is httpOnly + SameSite, and secure in
 * production. The session bearer never reaches client JS (httpOnly) and is not
 * usable cross-site (SameSite).
 */
describe("session cookie options", () => {
  it("is always httpOnly and SameSite=lax on the root path", () => {
    const opts = sessionCookieOptions(false);
    expect(opts.httpOnly).toBe(true);
    expect(opts.sameSite).toBe("lax");
    expect(opts.path).toBe("/");
  });

  it("is secure in production and not secure in local http dev", () => {
    expect(sessionCookieOptions(true).secure).toBe(true);
    expect(sessionCookieOptions(false).secure).toBe(false);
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
    expect(sessionCookieOptions(true).maxAge).toBe(DEFAULT_SESSION_MAX_AGE_SECONDS);
    expect(sessionCookieOptions(true, maxAgeFrom("not-a-date", now)).maxAge).toBe(0);
  });
});
