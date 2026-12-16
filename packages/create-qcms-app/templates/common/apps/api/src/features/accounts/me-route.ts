import { createRoute, z } from "@hono/zod-openapi";
import {
  boundAccountTransaction,
  findAdminById,
  revokeOtherAccountSessions,
  tryLockAccount,
  writeSiteAuditRow,
} from "@roonga/qcms-db";
import type { Context } from "hono";

import type { SliceRegistrar } from "../../app.js";
import { clientAddress } from "../../client-address.js";
import type { Deps } from "../../deps.js";
import { ApiError } from "../../errors.js";
import { errorResponses, withScopes, type ApiEnv } from "../../openapi.js";
import { rateLimit } from "../../rate-limit.js";
import {
  PENDING_SECRET_TTL_MS,
  holdPendingSecret,
  mintTotpSecret,
  swapProvedSecret,
  totpUriFor,
} from "../auth/replacement.js";
import { adminAuthFor } from "../auth/route.js";
import { TOTP_ISSUER } from "../auth/totp.js";

// Everybody manages their own password, second factor, recovery codes and sessions
// (`docs/WORKSPACE_ACCESS.md`, section 3), so these three routes take no grant and reach the
// caller's own account alone. Why neither takes a password is in its route description.

const fail = {
  noSession: (): ApiError => new ApiError("unauthorized", 401, "Admin authentication required"),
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
  notProved: (): ApiError =>
    new ApiError(
      "TWO_FACTOR_REPLACEMENT_UNPROVED",
      401,
      "That code does not come from the replacement authenticator, or the replacement has expired. Start the replacement again.",
    ),
} as const;

/**
 * Ten tries per account for the life of one hold. A wrong code writes nothing, so without a
 * bound the window is a free guessing run at a six-digit code; ten leaves a mistyped code or
 * a clock-skewed one room and costs an attacker the window. It is refused in the store, never
 * on the factor, so a flood cannot lock out the authenticator still in use.
 */
const REPLACEMENT_VERIFY_TRIES = 10;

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

/** The URI crosses once, to the screen that draws it. No read returns a pending secret. */
const TwoFactorReplaceResponse = z
  .object({ totpURI: z.string() })
  .openapi("TwoFactorReplaceResponse");

const TwoFactorReplaceVerifyRequest = z
  .strictObject({ code: z.string().min(1) })
  .openapi("TwoFactorReplaceVerifyRequest");

const TwoFactorReplaceVerifiedResponse = z
  .object({ verified: z.boolean() })
  .openapi("TwoFactorReplaceVerifiedResponse");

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
  summary: "Begin replacing your own second factor (admin)",
  description:
    "Mints a replacement authenticator for the calling account and holds its secret beside " +
    "the live one, under the account's own lock, writing one site-audit row. The enrolled " +
    "factor is left exactly as it is: the account's authenticator and recovery codes go on " +
    "working, and nothing about the factor changes until a code from the replacement " +
    "verifies, so an abandoned replacement leaves the account as it found it. A replacement " +
    "not proved within fifteen minutes is refused, and asking again simply replaces the one " +
    "waiting. It takes no password: the BFF proves the password through the vendor's own " +
    "rate-limited enrolment endpoint before calling this. The response carries the otpauth " +
    "URI once, for the screen that draws it; no read ever returns a pending secret.",
  tags: ["accounts"],
  request: {},
  responses: {
    200: {
      description: "A replacement is waiting, and its URI is in the response",
      content: { "application/json": { schema: TwoFactorReplaceResponse } },
    },
    ...errorResponses(401, 403, 409),
  },
  ...withScopes("forms:write"),
});

export const verifyTwoFactorReplacementRoute = createRoute({
  method: "post",
  path: "/me/two-factor/replace/verify",
  summary: "Finish replacing your own second factor (admin)",
  description:
    "Swaps the replacement a submitted code proves onto the calling account's factor, in one " +
    "transaction, and spends that code so it cannot also open a sign-in. A code that matches " +
    "nothing, a replacement that has expired, and a second attempt at one already swapped all " +
    "change no column, so the factor in use is never disturbed by a failure. New recovery " +
    "codes are issued after this returns, by the BFF through the vendor's password-gated " +
    "endpoint, which is why the codes the account already holds keep working until then. " +
    "Ten attempts an account are allowed for the life of one hold; the refusal is counted in " +
    "the rate-limit store, so a flood cannot disturb the factor still in use.",
  tags: ["accounts"],
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: TwoFactorReplaceVerifyRequest } },
    },
  },
  responses: {
    200: {
      description: "The replacement is now the account's second factor",
      content: { "application/json": { schema: TwoFactorReplaceVerifiedResponse } },
    },
    ...errorResponses(401, 403, 409, 429),
  },
  ...withScopes("forms:write"),
});

export const registerMyAccount: SliceRegistrar = (group, deps: Deps): void => {
  // Hono matches a `use` path exactly unless it ends in `*`, so this bounds the verify and
  // not the start, which needs the password the BFF already proved.
  group.use(
    "/me/two-factor/replace/verify",
    rateLimit({
      store: deps.rateLimitStore,
      windowMs: PENDING_SECRET_TTL_MS,
      max: REPLACEMENT_VERIFY_TRIES,
      keyFor: (c) => {
        // The address fallback keeps the key total when a principal is missing.
        const principal = (c as Context<ApiEnv>).get("adminPrincipal");
        return `rl:two-factor-replace-verify:${principal?.userId ?? clientAddress(c)}`;
      },
    }),
  );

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
    const { secretConfig } = await adminAuthFor(deps).$context;
    const secret = mintTotpSecret();
    const account = await deps.databases.control.transaction(async (tx) => {
      await boundAccountTransaction(tx);
      if (!(await tryLockAccount(tx, userId))) throw fail.busy();
      const admin = await findAdminById(tx, userId);
      if (admin?.twoFactorEnabled !== true) throw fail.notEnrolled();
      if (!(await holdPendingSecret(tx, secretConfig, { userId, secret, at: now })))
        throw fail.notEnrolled();
      await writeSiteAuditRow(tx, {
        actor: userId,
        subject: userId,
        kind: "account",
        detail: "act=two-factor-replace",
        occurredAt: now,
      });
      return admin.email;
    });
    return c.json({ totpURI: totpUriFor({ issuer: TOTP_ISSUER, account, secret }) }, 200);
  });

  group.openapi(verifyTwoFactorReplacementRoute, async (c) => {
    const { userId } = callerOf(c);
    const now = deps.clock.now();
    const { secretConfig } = await adminAuthFor(deps).$context;
    const { code } = c.req.valid("json");
    await deps.databases.control.transaction(async (tx) => {
      await boundAccountTransaction(tx);
      if (!(await tryLockAccount(tx, userId))) throw fail.busy();
      if (!(await swapProvedSecret(tx, secretConfig, { userId, code, now })))
        throw fail.notProved();
      await writeSiteAuditRow(tx, {
        actor: userId,
        subject: userId,
        kind: "account",
        detail: "act=two-factor-replace-verified",
        occurredAt: now,
      });
    });
    return c.json({ verified: true }, 200);
  });
};
