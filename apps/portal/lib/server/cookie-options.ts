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

/** The single cookie every session shared before SEC-2 gave each form and environment its own. */
export const LEGACY_SESSION_COOKIE = "qcms_session";

/**
 * The platform's own bound, `maxEnvironmentNameLength()` in `packages/db`, which a test
 * there holds equal to this one. Any name the platform can create must name a cookie.
 */
export const ENVIRONMENT_NAME_MAX_LENGTH = 48;

/** The API's cap on one entry of `resumeTokens`, so no held token is one it would refuse. */
export const SESSION_TOKEN_MAX_LENGTH = 1024;

const COOKIE_PREFIX = "qcms_session_";
const ENVIRONMENT_PATTERN = /^[a-z][a-z0-9]*$/;
const KEY_PATTERN = /^[A-Za-z0-9_-]{22}$/;
const PACKED_PATTERN =
  /^(ses_[a-z0-9_]{1,64})\.([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)(?:\.([A-Za-z0-9_-]{22}))?$/;

export interface HeldSession {
  readonly sessionId: string;
  readonly token: string;
  /** The digest of the link address that started the session, when a link did. */
  readonly linkKey?: string;
}

/** SHA-256, base64url, first 22 characters: cookie-safe whatever the input holds. */
async function digestKey(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  let binary = "";
  for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").slice(0, 22);
}

/** A slug is any string an author chose, so only its digest reaches a cookie name. */
export async function formKey(formSlug: string): Promise<string> {
  return digestKey(formSlug);
}

/** Recognises the sessions a link started when it is opened again, without storing the link. */
export async function linkKey(linkToken: string): Promise<string> {
  return digestKey(`link:${linkToken}`);
}

/** `undefined` for an environment name that is not one, so nothing unchecked is ever named. */
export function environmentCookiePrefix(environment: string): string | undefined {
  return environment.length <= ENVIRONMENT_NAME_MAX_LENGTH && ENVIRONMENT_PATTERN.test(environment)
    ? `${COOKIE_PREFIX}${environment}_`
    : undefined;
}

/** One cookie per environment and form (SEC-2). */
export function sessionCookieName(environment: string, key: string): string | undefined {
  const prefix = environmentCookiePrefix(environment);
  if (prefix === undefined || !KEY_PATTERN.test(key)) return undefined;
  return `${prefix}${key}`;
}

export function packSessionCookie(held: HeldSession): string | undefined {
  const packed = [
    held.sessionId,
    held.token,
    ...(held.linkKey === undefined ? [] : [held.linkKey]),
  ].join(".");
  return unpackSessionCookie(packed) === undefined ? undefined : packed;
}

/** Anything not exactly a session id and a token is no session, and is ignored rather than thrown. */
export function unpackSessionCookie(value: string | undefined): HeldSession | undefined {
  if (value === undefined) return undefined;
  const match = PACKED_PATTERN.exec(value);
  const [, sessionId, token, key] = match ?? [];
  if (sessionId === undefined || token === undefined) return undefined;
  if (token.length > SESSION_TOKEN_MAX_LENGTH) return undefined;
  return key === undefined ? { sessionId, token } : { sessionId, token, linkKey: key };
}
