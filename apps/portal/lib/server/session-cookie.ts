import { cookies } from "next/headers";

import { secureCookies } from "./config";
import {
  LEGACY_SESSION_COOKIE,
  environmentCookiePrefix,
  formKey,
  packSessionCookie,
  sessionCookieName,
  sessionCookieOptions,
  unpackSessionCookie,
  type HeldSession,
} from "./cookie-options";
import { currentEnvironment, environmentPrefix } from "./environment";

/**
 * `sameSite: "lax"` lets the top-level navigation from a secure-link email carry the cookie
 * while blocking cross-site POST use. One cookie per environment and form (SEC-2).
 */

/** The API's own cap on `resumeTokens`. */
const RESUME_TOKENS_MAX = 16;

export function sessionCookiePath(environment: string): string {
  return environmentPrefix(environment) || "/";
}

async function heldSessions(): Promise<Array<HeldSession & { readonly name: string }>> {
  const prefix = environmentCookiePrefix(await currentEnvironment());
  if (prefix === undefined) return [];
  const held: Array<HeldSession & { readonly name: string }> = [];
  for (const cookie of (await cookies()).getAll()) {
    if (!cookie.name.startsWith(prefix)) continue;
    const session = unpackSessionCookie(cookie.value);
    if (session !== undefined) held.push({ name: cookie.name, ...session });
  }
  return held;
}

/** The token this environment's cookies hold for `sessionId`, if any. */
export async function readSessionToken(sessionId: string): Promise<string | undefined> {
  return (await heldSessions()).find((held) => held.sessionId === sessionId)?.token;
}

/** The session this browser holds for one form in the current environment, if any. */
export async function readFormSession(formSlug: string): Promise<HeldSession | undefined> {
  const name = sessionCookieName(await currentEnvironment(), await formKey(formSlug));
  if (name === undefined) return undefined;
  return unpackSessionCookie((await cookies()).get(name)?.value);
}

/** The session this browser holds that the link with this key started, if any. */
export async function readLinkSession(forLinkKey: string): Promise<HeldSession | undefined> {
  const held = (await heldSessions()).find((entry) => entry.linkKey === forLinkKey);
  return held === undefined ? undefined : { sessionId: held.sessionId, token: held.token };
}

/**
 * The tokens offered to the API for a link opened again, at most its cap. Sessions this
 * same link started go first, so a browser holding more than the cap never drops the one
 * that could match (SEC-2).
 */
export async function heldSessionTokens(forLinkKey?: string): Promise<string[]> {
  const held = await heldSessions();
  const own = held.filter((entry) => entry.linkKey !== undefined && entry.linkKey === forLinkKey);
  const rest = held.filter((entry) => !own.includes(entry));
  return [...own, ...rest].slice(0, RESUME_TOKENS_MAX).map((entry) => entry.token);
}

/**
 * Replaces only the cookie for this session's own form and environment. Returns `false`
 * rather than throwing for a session it cannot hold: the API has already created it, so
 * the respondent is still sent on, and lands on the recovery page instead of a link error.
 */
export async function writeSessionCookie(
  session: {
    readonly formSlug: string;
    readonly sessionId: string;
    readonly sessionToken: string;
    readonly linkKey?: string;
  },
  maxAgeSeconds?: number,
): Promise<boolean> {
  const environment = await currentEnvironment();
  const name = sessionCookieName(environment, await formKey(session.formSlug));
  const value = packSessionCookie({
    sessionId: session.sessionId,
    token: session.sessionToken,
    ...(session.linkKey === undefined ? {} : { linkKey: session.linkKey }),
  });
  if (name === undefined || value === undefined) {
    return false;
  }
  const store = await cookies();
  store.set(
    name,
    value,
    sessionCookieOptions(secureCookies(), sessionCookiePath(environment), maxAgeSeconds),
  );
  if (store.get(LEGACY_SESSION_COOKIE) !== undefined) {
    store.delete({ name: LEGACY_SESSION_COOKIE, path: "/" });
  }
  return true;
}

export async function clearSessionToken(sessionId: string): Promise<void> {
  const held = (await heldSessions()).find((entry) => entry.sessionId === sessionId);
  if (held === undefined) return;
  (await cookies()).delete({
    name: held.name,
    path: sessionCookiePath(await currentEnvironment()),
  });
}
