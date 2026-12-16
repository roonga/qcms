/**
 * Kept free of `next/headers` so the cookie's name, value and security attributes are
 * unit-testable in plain Vitest. The session token lives only in this httpOnly cookie and
 * never in client JS.
 */

export interface SessionCookieOptions {
  readonly httpOnly: true;
  readonly sameSite: "lax";
  readonly secure: boolean;
  readonly path: string;
  readonly maxAge: number;
}

// Bounded by the API's own session TTL.
export const DEFAULT_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24;

/**
 * SEC-2: the cookie's lifetime is the session's own, which the API fixes from the
 * session's start. A remainder that is not a readable future instant is no lifetime at
 * all, so the cookie is written expired and the next request is a fresh entry.
 */
export function maxAgeFrom(expiresAt: string, now: Date): number {
  const remaining = Math.floor((Date.parse(expiresAt) - now.getTime()) / 1000);
  return remaining > 0 ? remaining : 0;
}

export function sessionCookieOptions(
  secure: boolean,
  path: string,
  maxAge: number = DEFAULT_SESSION_MAX_AGE_SECONDS,
): SessionCookieOptions {
  return { httpOnly: true, sameSite: "lax", secure, path, maxAge };
}

const COOKIE_PREFIX = "qcms_session_";
const ENVIRONMENT_PATTERN = /^[a-z][a-z0-9]{0,31}$/;
const FORM_KEY_PATTERN = /^[A-Za-z0-9_-]{22}$/;
const PACKED_PATTERN =
  /^(ses_[a-z0-9_]{1,64})\.([A-Za-z0-9_-]{1,1024}\.[A-Za-z0-9_-]{1,128})$/;

export interface HeldSession {
  readonly sessionId: string;
  readonly token: string;
}

/**
 * A slug is any string an author chose, so it never reaches a cookie name itself: its
 * digest does, which is always 22 cookie-safe characters.
 */
export async function formKey(formSlug: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(formSlug));
  let binary = "";
  for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").slice(0, 22);
}

/** `undefined` for an environment name that is not one, so nothing unchecked is ever named. */
export function environmentCookiePrefix(environment: string): string | undefined {
  return ENVIRONMENT_PATTERN.test(environment) ? `${COOKIE_PREFIX}${environment}_` : undefined;
}

/** One cookie per environment and form (SEC-2). */
export function sessionCookieName(environment: string, key: string): string | undefined {
  const prefix = environmentCookiePrefix(environment);
  if (prefix === undefined || !FORM_KEY_PATTERN.test(key)) return undefined;
  return `${prefix}${key}`;
}

export function packSessionCookie(sessionId: string, token: string): string | undefined {
  const packed = `${sessionId}.${token}`;
  return PACKED_PATTERN.test(packed) ? packed : undefined;
}

/** Anything not exactly a session id and a token is no session, and is ignored rather than thrown. */
export function unpackSessionCookie(value: string | undefined): HeldSession | undefined {
  if (value === undefined) return undefined;
  const match = PACKED_PATTERN.exec(value);
  if (match?.[1] === undefined || match[2] === undefined) return undefined;
  return { sessionId: match[1], token: match[2] };
}
