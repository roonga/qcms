import { createRoute, z } from "@hono/zod-openapi";
import {
  boundAccountTransaction,
  findAdminById,
  revokeOtherAccountSessions,
  tryLockAccount,
  unverifyAdminTwoFactor,
  writeSiteAuditRow,
} from "@roonga/qcms-db";
import type { Context } from "hono";

import type { SliceRegistrar } from "../../app.js";
import type { Deps } from "../../deps.js";
import { ApiError } from "../../errors.js";
import { errorResponses, withScopes, type ApiEnv } from "../../openapi.js";

// Everybody manages their own password, second factor, recovery codes and sessions
// (`docs/WORKSPACE_ACCESS.md`, section 3), so these two routes take no grant: they are
// `selfService` rows in the route policy and reach the caller's own account and nothing
// else. Neither takes a password, for opposite reasons, both recorded in the route
// descriptions below.

const fail = {
  noSession: (): ApiError =>
    new ApiError("unauthorized", 401, "Admin authentication required"),
  busy: (): ApiError =>
    new ApiError(
      "ACCOUNT_BUSY",
      409,
      "Another act on this account is in flight. Try again in a moment.",
    ),
  notEnrolled: (): ApiError =>
    new ApiError(
      "TWO_FACTOR_NOT_ENROLLED",
      409,
      "This account has no second factor to replace. Sign in again to enrol one.",
    ),
} as const;

interface CallerSession {
  readonly userId: string;
  readonly sessionId: string;
}

function callerOf(c: Context<ApiEnv>): CallerSession {
  const principal = c.get("adminPrincipal");
  if (principal?.sessionId === undefined) throw fail.noSession();
  return { userId: principal.userId, sessionId: principal.sessionId };
}

const SessionsRevokedResponse = z
  .object({ signedOut: z.number().int().nonnegative() })
  .openapi("SessionsRevokedResponse");

const TwoFactorReplaceResponse = z
  .object({ replaced: z.boolean() })
  .openapi("TwoFactorReplaceResponse");

export const revokeOtherSessionsRoute = createRoute({
  method: "post",
  path: "/me/sessions/revoke-others",
  summary: "Sign out every other session of your own account (admin)",
  description:
    "Deletes every session the calling account holds except the one the request rides " +
    "on, and writes one site-audit row. It takes no password: ending a session can only " +
    "narrow what a stolen session reaches, the screen it is on draws a single button, " +
    "and a route that took one would be an unthrottled password oracle for anybody who " +
    "already held a session. It reaches no other account.",
  tags: ["accounts"],
  request: {},
  responses: {
    200: {
      description: "How many sessions were ended",
      content: { "application/json": { schema: SessionsRevokedResponse } },
    },
    ...errorResponses(401, 403),
  },
  ...withScopes("forms:write"),
});

export const replaceTwoFactorRoute = createRoute({
  method: "post",
  path: "/me/two-factor/replace",
  summary: "Park your own second factor so a new one can be enrolled (admin)",
  description:
    "Marks the calling account's enrolled factor unverified, under the account's own " +
    "lock, and writes one site-audit row. `twoFactorEnabled` is deliberately left set, " +
    "so the account is never password-only for an instant. It takes no password: the BFF " +
    "proves the password through the vendor's own rate-limited enrolment endpoint before " +
    "calling this, and that endpoint mints the new secret and recovery codes immediately " +
    "after. Until a code from the new authenticator verifies, the account's existing " +
    "recovery codes remain its way in, and asking to replace again is safe.",
  tags: ["accounts"],
  request: {},
  responses: {
    200: {
      description: "The factor is parked and a new one may now be enrolled",
      content: { "application/json": { schema: TwoFactorReplaceResponse } },
    },
    ...errorResponses(401, 403, 409),
  },
  ...withScopes("forms:write"),
});

export const registerMyAccount: SliceRegistrar = (group, deps: Deps): void => {
  group.openapi(revokeOtherSessionsRoute, async (c) => {
    const { userId, sessionId } = callerOf(c);
    const now = deps.clock.now();
    const signedOut = await deps.databases.control.transaction(async (tx) => {
      await boundAccountTransaction(tx);
      if (!(await tryLockAccount(tx, userId))) throw fail.busy();
      const ended = await revokeOtherAccountSessions(tx, userId, sessionId);
      await writeSiteAuditRow(tx, {
        actor: userId,
        subject: userId,
        kind: "account",
        detail: `act=sessions-revoke-others count=${String(ended)}`,
        occurredAt: now,
      });
      return ended;
    });
    return c.json({ signedOut }, 200);
  });

  group.openapi(replaceTwoFactorRoute, async (c) => {
    const { userId } = callerOf(c);
    const now = deps.clock.now();
    await deps.databases.control.transaction(async (tx) => {
      await boundAccountTransaction(tx);
      if (!(await tryLockAccount(tx, userId))) throw fail.busy();
      if ((await findAdminById(tx, userId))?.twoFactorEnabled !== true) throw fail.notEnrolled();
      if ((await unverifyAdminTwoFactor(tx, userId)) === 0) throw fail.notEnrolled();
      await writeSiteAuditRow(tx, {
        actor: userId,
        subject: userId,
        kind: "account",
        detail: "act=two-factor-replace",
        occurredAt: now,
      });
    });
    return c.json({ replaced: true }, 200);
  });
};
