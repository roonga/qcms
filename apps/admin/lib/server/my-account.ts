import { adminApiFetch } from "./api.ts";
import type { AdminSession } from "./session.ts";

/**
 * The self-service acts on the caller's own account that the API owns, as against the
 * credential endpoints the auth channel owns. Each writes a site-audit row.
 */

/**
 * Mints a replacement authenticator and holds its secret beside the live one. The enrolled
 * factor is untouched, so the account's authenticator and recovery codes keep working until
 * {@link verifySecondFactorReplacement} proves the replacement. The response carries the
 * otpauth URI once.
 */
export function startSecondFactorReplacement(session: AdminSession): Promise<Response> {
  return adminApiFetch(session, "/me/two-factor/replace", {
    method: "POST",
    omitEnvironment: true,
  });
}

/** Swaps the held replacement onto the factor, once a code from it is shown to be good. */
export function verifySecondFactorReplacement(
  session: AdminSession,
  code: string,
): Promise<Response> {
  return adminApiFetch(session, "/me/two-factor/replace/verify", {
    method: "POST",
    body: { code },
    omitEnvironment: true,
  });
}

/** Ends every session of the account except the one this request rides on. */
export function revokeOtherSessions(session: AdminSession): Promise<Response> {
  return adminApiFetch(session, "/me/sessions/revoke-others", {
    method: "POST",
    omitEnvironment: true,
  });
}
