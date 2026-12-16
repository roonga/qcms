import { cookies } from "next/headers";

import { secureCookies } from "./config";
import {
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
 * The respondent session token lives only in an httpOnly cookie and never in client JS.
 * `sameSite: "lax"` lets the top-level navigation from a secure-link email carry the
 * cookie while blocking cross-site POST use. There is one cookie per environment and form,
 * so starting one never displaces another (SEC-2).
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

/** Every session token held in the current environment, for the API to match against a used link. */
export async function heldSessionTokens(): Promise<string[]> {
  return (await heldSessions()).slice(0, RESUME_TOKENS_MAX).map((held) => held.token);
}

/** Replaces only the cookie for this session's own form and environment. */
export async function writeSessionCookie(
  session: { readonly formSlug: string; readonly sessionId: string; readonly sessionToken: string },
  maxAgeSeconds?: number,
): Promise<void> {
  const environment = await currentEnvironment();
  const name = sessionCookieName(environment, await formKey(session.formSlug));
  const value = packSessionCookie(session.sessionId, session.sessionToken);
  if (name === undefined || value === undefined) {
    throw new Error("the API returned a session the portal cannot hold");
  }
  (await cookies()).set(
    name,
    value,
    sessionCookieOptions(secureCookies(), sessionCookiePath(environment), maxAgeSeconds),
  );
}

export async function clearSessionToken(sessionId: string): Promise<void> {
  const held = (await heldSessions()).find((entry) => entry.sessionId === sessionId);
  if (held === undefined) return;
  (await cookies()).delete({
    name: held.name,
    path: sessionCookiePath(await currentEnvironment()),
  });
}
