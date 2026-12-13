/**
 * Kept free of `next/headers` so the cookie's security attributes are unit-testable in plain Vitest. The
 * session token lives only in this httpOnly cookie and never in client JS.
 */

export interface SessionCookieOptions {
  readonly httpOnly: true;
  readonly sameSite: "lax";
  readonly secure: boolean;
  readonly path: "/";
  readonly maxAge: number;
}

// Bounded by the API's own session TTL.
export const DEFAULT_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24;

/**
 * SEC-2: the cookie's lifetime is the session's. The API fixes expiry from the session's
 * start, so what is left of it is what the cookie gets; a past expiry floors at 0, which
 * is a cookie the browser drops at once. The default stands in for an expiry that cannot
 * be read, where a 0 would end a session the API still holds.
 */
export function maxAgeFrom(expiresAt: string, now: Date): number {
  const expiry = Date.parse(expiresAt);
  if (Number.isNaN(expiry)) return DEFAULT_SESSION_MAX_AGE_SECONDS;
  return Math.max(0, Math.floor((expiry - now.getTime()) / 1000));
}

export function sessionCookieOptions(
  secure: boolean,
  maxAge: number = DEFAULT_SESSION_MAX_AGE_SECONDS,
): SessionCookieOptions {
  return { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge };
}
