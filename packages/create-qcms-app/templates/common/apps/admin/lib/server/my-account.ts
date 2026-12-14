import { adminApiFetch } from "./api.ts";
import type { AdminSession } from "./session.ts";

/**
 * The self-service acts on the caller's own account that the API owns, as against the
 * credential endpoints the auth channel owns. Both write a site-audit row.
 */

/** Marks the enrolled factor unverified so a new one can be enrolled over it. */
export function parkSecondFactor(session: AdminSession): Promise<Response> {
  return adminApiFetch(session, "/me/two-factor/replace", {
    method: "POST",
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
