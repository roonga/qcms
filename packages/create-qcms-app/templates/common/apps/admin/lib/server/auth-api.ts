import { cookies } from "next/headers";

import { authApiFetch } from "./api.ts";

/** Forward named auth operations over the internal channel; credentials never pass through client JavaScript. Copy Set-Cookie headers verbatim onto the admin redirect. */

/** Cookie names mirror the API wire contract across separate deployables; the admin reads them and never rewrites vendor attributes. */
const COOKIE_PREFIX = "qcms_admin";

export const SESSION_COOKIE = `${COOKIE_PREFIX}.session_token`;

export const TWO_FACTOR_COOKIE = `${COOKIE_PREFIX}.two_factor`;

export async function readAuthCookie(unprefixedName: string): Promise<string | undefined> {
  const jar = await cookies();
  const exact = jar.get(unprefixedName)?.value;
  if (exact !== undefined) return exact;
  return jar.getAll().find((cookie) => cookie.name.endsWith(`-${unprefixedName}`))?.value;
}

export interface ProxiedSession {
  readonly session: {
    readonly token: string;

    readonly createdAt: string;
  };
  readonly user: {
    readonly id: string;
    readonly email: string;
    readonly name: string;

    readonly role?: string;
    readonly twoFactorEnabled?: boolean;
    /** Absent flags read as false to avoid redirect loops with unmarked accounts. The API enforces the provisional-password gate against its own column on every admin route. */
    readonly mustChangePassword?: boolean;
  };
}

/** The mount's own answer for an account it no longer authenticates, which is absence and not a failure. */
const UNAUTHENTICATED = 401;

/**
 * Only an answer that says the caller is not authenticated is a sign-out: better-auth's 200
 * with a null body, and the mount's 401. A throttled or failing read is a session this app
 * could not read, so it throws rather than present that as a signed-out administrator.
 */
export async function proxiedSession(requestHeaders: Headers): Promise<ProxiedSession | undefined> {
  const response = await authApiFetch("/get-session", { from: requestHeaders });
  if (response.status === UNAUTHENTICATED) return undefined;
  if (!response.ok) {
    throw new Error(`the admin session could not be read: HTTP ${String(response.status)}`);
  }
  const body = (await response.json()) as ProxiedSession | null;
  if (body === null) return undefined;
  return body;
}

export function signInEmail(
  requestHeaders: Headers,
  credentials: { readonly email: string; readonly password: string },
): Promise<Response> {
  return authApiFetch("/sign-in/email", {
    method: "POST",
    body: credentials,
    from: requestHeaders,
  });
}

/** The claim is unauthenticated: the emailed token is what identifies the account. */
export function claimAccount(
  requestHeaders: Headers,
  claim: {
    readonly token: string;
    readonly password: string;
    /** Echoed from the link so the API can refuse one drawn as something it is not. */
    readonly purpose?: string | undefined;
    readonly passwordUse?: string | undefined;
  },
): Promise<Response> {
  return authApiFetch("/claim", { method: "POST", body: claim, from: requestHeaders });
}

export function signOut(requestHeaders: Headers): Promise<Response> {
  return authApiFetch("/sign-out", { method: "POST", body: {}, from: requestHeaders });
}

export function enableTwoFactor(
  requestHeaders: Headers,
  password: string,
  cookie: string,
): Promise<Response> {
  const headers = new Headers(requestHeaders);
  headers.set("cookie", cookie);
  return authApiFetch("/two-factor/enable", { method: "POST", body: { password }, from: headers });
}

/** Enrol on the session the request already carries, rather than one just issued. */
export function enableTwoFactorOnSession(
  requestHeaders: Headers,
  password: string,
): Promise<Response> {
  return authApiFetch("/two-factor/enable", {
    method: "POST",
    body: { password },
    from: requestHeaders,
  });
}

export function verifyTotp(requestHeaders: Headers, code: string): Promise<Response> {
  return authApiFetch("/two-factor/verify-totp", {
    method: "POST",
    body: { code },
    from: requestHeaders,
  });
}

export function verifyBackupCode(requestHeaders: Headers, code: string): Promise<Response> {
  return authApiFetch("/two-factor/verify-backup-code", {
    method: "POST",
    body: { code },
    from: requestHeaders,
  });
}

export function generateBackupCodes(requestHeaders: Headers, password: string): Promise<Response> {
  return authApiFetch("/two-factor/generate-backup-codes", {
    method: "POST",
    body: { password },
    from: requestHeaders,
  });
}

export function changePassword(
  requestHeaders: Headers,
  passwords: { readonly currentPassword: string; readonly newPassword: string },
): Promise<Response> {
  return authApiFetch("/change-password", {
    method: "POST",
    body: { ...passwords, revokeOtherSessions: true },
    from: requestHeaders,
  });
}
