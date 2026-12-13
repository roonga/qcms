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
 * SEC-2: the cookie's lifetime is the session's own, which the API fixes from the
 * session's start. The default stands in where the remainder is not a readable future
 * instant, because the two clocks are the API's and this one's and a cookie dropped on
 * arrival would end a session the API still holds; it is the API's own TTL default.
 */
export function maxAgeFrom(expiresAt: string, now: Date): number {
  const remaining = Math.floor((Date.parse(expiresAt) - now.getTime()) / 1000);
  return remaining > 0 ? remaining : DEFAULT_SESSION_MAX_AGE_SECONDS;
}

export function sessionCookieOptions(
  secure: boolean,
  maxAge: number = DEFAULT_SESSION_MAX_AGE_SECONDS,
): SessionCookieOptions {
  return { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge };
}
