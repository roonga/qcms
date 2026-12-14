import { and, asc, count, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";

import { authSession, authTwoFactor, authUser, twoFactorResets } from "../schema/index.js";
import type { Executor } from "./executor.js";

// No helper here may read or return a credential: no password hash, no TOTP secret, no
// backup codes. better-auth owns every write to these tables except the two below.

/** A verified admin session joined to the identity fields authorization needs. */
export interface AdminSessionRow {
  readonly sessionId: string;
  /** Idle expiry better-auth maintains on the row; past it the session is dead. */
  readonly expiresAt: Date;
  /** The absolute session lifetime is anchored to this timestamp, independently of activity. */
  readonly createdAt: Date;
  readonly userId: string;
  readonly email: string;
  /** {@link SITE_ADMINISTRATOR_ROLE} for a Site administrator, otherwise `null`. */
  readonly role: string | null;
  readonly twoFactorEnabled: boolean;
  /** The API must refuse a session holding a provisional credential. */
  readonly mustChangePassword: boolean;
  /** Set while the account is disabled, which refuses the request this session carries. */
  readonly disabledAt: Date | null;
  /** `null` while the account is unclaimed, which holds nothing. */
  readonly claimedAt: Date | null;
}

/**
 * Resolve a better-auth session token to its session and user, or `undefined`. Reports
 * only what is stored: enforcing expiry, 2FA policy and the provisional-credential gate
 * is the caller's obligation.
 */
export async function getAdminSessionByToken(
  exec: Executor,
  token: string,
): Promise<AdminSessionRow | undefined> {
  const [row] = await exec
    .select({
      sessionId: authSession.id,
      expiresAt: authSession.expiresAt,
      createdAt: authSession.createdAt,
      userId: authUser.id,
      email: authUser.email,
      role: authUser.role,
      twoFactorEnabled: authUser.twoFactorEnabled,
      mustChangePassword: authUser.mustChangePassword,
      disabledAt: authUser.disabledAt,
      claimedAt: authUser.claimedAt,
    })
    .from(authSession)
    .innerJoin(authUser, eq(authUser.id, authSession.userId))
    .where(eq(authSession.token, token))
    .limit(1);
  if (row === undefined) return undefined;
  return {
    sessionId: row.sessionId,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
    userId: row.userId,
    email: row.email,
    role: row.role,
    // Nullable in better-auth's own schema, so normalize rather than leak a tri-state
    // to policy.
    twoFactorEnabled: row.twoFactorEnabled === true,
    mustChangePassword: row.mustChangePassword,
    disabledAt: row.disabledAt,
    claimedAt: row.claimedAt,
  };
}

/**
 * Whether an account may act: it exists, it is not disabled and it is claimed. Read per
 * request and per export page, never cached, so a disable takes effect at once.
 */
export async function isAccountActive(exec: Executor, userId: string): Promise<boolean> {
  const rows = await exec
    .select({ id: authUser.id })
    .from(authUser)
    .where(and(eq(authUser.id, userId), isNull(authUser.disabledAt), isNotNull(authUser.claimedAt)))
    .limit(1);
  return rows.length > 0;
}

/**
 * Whether the account is disabled. The claim is deliberately not read here, so a claim still
 * in progress is not mistaken for a disabled account.
 */
export async function isAccountDisabled(exec: Executor, userId: string): Promise<boolean> {
  const rows = await exec
    .select({ id: authUser.id })
    .from(authUser)
    .where(and(eq(authUser.id, userId), isNotNull(authUser.disabledAt)))
    .limit(1);
  return rows.length > 0;
}

/**
 * Clear the provisional flag only from better-auth's account.update.after hook after a successful password
 * change, never from sign-in, session refresh, or a route handler.
 */
export async function clearMustChangePassword(exec: Executor, userId: string): Promise<void> {
  await exec
    .update(authUser)
    .set({ mustChangePassword: false, updatedAt: new Date() })
    .where(eq(authUser.id, userId));
}

/**
 * Write the claim: the person has set a password and enrolled a second factor. The create
 * path leaves the column null, so the claim is always an act rather than a default.
 */
export async function markAccountClaimed(exec: Executor, userId: string, at: Date): Promise<void> {
  await exec.update(authUser).set({ claimedAt: at, updatedAt: at }).where(eq(authUser.id, userId));
}

/**
 * Delete every session the account holds except `keepToken`'s, or all of them when it is
 * `undefined`. The admin gate resolves a session by its row on every request, so a deleted
 * row stops answering at once.
 */
export async function revokeAccountSessions(
  exec: Executor,
  userId: string,
  keepToken: string | undefined,
): Promise<void> {
  await exec
    .delete(authSession)
    .where(
      keepToken === undefined
        ? eq(authSession.userId, userId)
        : and(eq(authSession.userId, userId), ne(authSession.token, keepToken)),
    );
}

/**
 * The self-service "sign out other sessions": every session but the caller's own, named by
 * its row id rather than its token, so no handler has to hold a session token to call it.
 * The count is what the screen reports back.
 */
export async function revokeOtherAccountSessions(
  exec: Executor,
  userId: string,
  keepSessionId: string,
): Promise<number> {
  const gone = await exec
    .delete(authSession)
    .where(and(eq(authSession.userId, userId), ne(authSession.id, keepSessionId)))
    .returning({ id: authSession.id });
  return gone.length;
}

/**
 * Park the enrolled factor for a replacement: the row stops counting as verified, which is
 * what lets the vendor's enable endpoint mint a new secret over it. `twoFactorEnabled` is
 * deliberately left alone, so the account is never password-only.
 *
 * The replay step and the lockout state go with it, because both belong to the secret
 * about to be replaced: a step accepted for the old factor would otherwise refuse the new
 * factor's first codes, and a lockout earned against a secret nobody holds any more
 * protects nothing.
 */
export async function unverifyAdminTwoFactor(exec: Executor, userId: string): Promise<number> {
  const updated = await exec
    .update(authTwoFactor)
    .set({ verified: false, lastTotpStep: null, failedVerificationCount: 0, lockedUntil: null })
    .where(eq(authTwoFactor.userId, userId))
    .returning({ id: authTwoFactor.id });
  return updated.length;
}

/** The `user.role` value of a Site administrator; an account holds nothing by default. */
export const SITE_ADMINISTRATOR_ROLE = "admin";

/** Make an account a Site administrator. Only the first-run bootstrap calls this today. */
export async function makeSiteAdministrator(exec: Executor, userId: string): Promise<void> {
  await exec
    .update(authUser)
    .set({ role: SITE_ADMINISTRATOR_ROLE, updatedAt: new Date() })
    .where(eq(authUser.id, userId));
}

/** How many accounts are Site administrators. */
export async function countSiteAdministrators(exec: Executor): Promise<number> {
  const [row] = await exec
    .select({ total: count() })
    .from(authUser)
    .where(eq(authUser.role, SITE_ADMINISTRATOR_ROLE));
  return row?.total ?? 0;
}

/** A Site administrator as an account that holds nothing yet is told: a name and an address only. */
export interface NamedSiteAdministrator {
  readonly name: string;
  readonly email: string;
}

/** The active, claimed Site administrators, ordered by address. */
export async function listActiveSiteAdministrators(
  exec: Executor,
): Promise<readonly NamedSiteAdministrator[]> {
  return exec
    .select({ name: authUser.name, email: authUser.email })
    .from(authUser)
    .where(
      and(
        eq(authUser.role, SITE_ADMINISTRATOR_ROLE),
        isNull(authUser.disabledAt),
        isNotNull(authUser.claimedAt),
      ),
    )
    .orderBy(asc(authUser.email));
}

/**
 * How many admin accounts exist. `0` is the only state `create-admin` accepts, which is
 * what closes self-registration.
 */
export async function countAdminUsers(exec: Executor): Promise<number> {
  const [row] = await exec.select({ total: count() }).from(authUser);
  return row?.total ?? 0;
}

// The `qcms:reset-2fa` break-glass, in plain SQL because the TOTP secret and recovery codes are ciphertext
// under `QCMS_ADMIN_AUTH_SECRET`. Who may run it is decided in
// `apps/api/src/features/auth/reset-two-factor.ts`.

/** An admin account, as the reset resolves it from the email an operator typed. */
export interface AdminIdentityRow {
  readonly userId: string;
  /** The stored address, which may differ from the argument in case. */
  readonly email: string;
  readonly twoFactorEnabled: boolean;
}

/**
 * Every admin whose address matches `email` ignoring case. Postgres compares text
 * case-sensitively, so the unique index on `user.email` admits two rows that are one
 * address to an operator; the caller must refuse rather than guess between them.
 */
export async function findAdminsByEmail(
  exec: Executor,
  email: string,
): Promise<AdminIdentityRow[]> {
  const rows = await exec
    .select({
      userId: authUser.id,
      email: authUser.email,
      twoFactorEnabled: authUser.twoFactorEnabled,
    })
    .from(authUser)
    .where(sql`lower(${authUser.email}) = lower(${email})`);
  return rows.map((row) => ({
    userId: row.userId,
    email: row.email,
    twoFactorEnabled: row.twoFactorEnabled === true,
  }));
}

/** One admin's own account row, for a caller reading their own account. */
export async function findAdminById(
  exec: Executor,
  userId: string,
): Promise<(AdminIdentityRow & { readonly name: string }) | undefined> {
  const [row] = await exec
    .select({
      userId: authUser.id,
      email: authUser.email,
      name: authUser.name,
      twoFactorEnabled: authUser.twoFactorEnabled,
    })
    .from(authUser)
    .where(eq(authUser.id, userId))
    .limit(1);
  if (row === undefined) return undefined;
  return {
    userId: row.userId,
    email: row.email,
    name: row.name,
    twoFactorEnabled: row.twoFactorEnabled === true,
  };
}

/**
 * Delete every second factor on one account and clear its enrolment flag. Both halves
 * always: either alone leaves an account nobody can sign in to. Zero deleted rows is not
 * an error.
 */
export async function clearAdminTwoFactor(exec: Executor, userId: string): Promise<number> {
  const deleted = await exec
    .delete(authTwoFactor)
    .where(eq(authTwoFactor.userId, userId))
    .returning({ id: authTwoFactor.id });
  await exec
    .update(authUser)
    .set({ twoFactorEnabled: false, updatedAt: new Date() })
    .where(eq(authUser.id, userId));
  return deleted.length;
}

/** What a break-glass run records about itself. */
export interface TwoFactorResetRecord {
  readonly userId: string;
  readonly email: string;
  readonly databaseRole: string;
  readonly clearedFactors: number;
  readonly wasEnrolled: boolean;
}

/** Append the break-glass audit row, returning its id. */
export async function recordTwoFactorReset(
  exec: Executor,
  record: TwoFactorResetRecord,
): Promise<string> {
  const [row] = await exec.insert(twoFactorResets).values(record).returning({
    id: twoFactorResets.id,
  });
  if (row === undefined) throw new Error("two_factor_resets insert returned no row");
  return row.id;
}
