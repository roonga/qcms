import {
  clearMustChangePassword,
  findAdminsByEmail,
  holdsAccountPassword,
  issueSignInLink,
  makeSiteAdministrator,
  markAccountClaimed,
  schema,
  unclaimAccount,
  wasSentResetOrReactivationLink,
} from "@roonga/qcms-db";
import type { Executor } from "@roonga/qcms-db";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";

import { loadAdminAuthConfig } from "../../src/config.js";
import { createAdminAuth, type AdminAuth } from "../../src/features/auth/instance.js";
import { passwordUseFor } from "../../src/features/accounts/claim-hint.js";
import {
  claimPathFor,
  mintSignInToken,
  signInTokenHash,
} from "../../src/features/accounts/tokens.js";
import { seedGrants } from "../../src/test-support.js";

const instances = new Map<string, { readonly auth: AdminAuth; readonly db: Executor }>();

/**
 * `authSecret` must match the secret the harness gives the composed API, or the cookies
 * one side mints are not the cookies the other verifies.
 */
function authFor(
  databaseUrl: string,
  authSecret: string,
  adminBaseUrl: string,
): { readonly auth: AdminAuth; readonly db: Executor } {
  const existing = instances.get(databaseUrl);
  if (existing !== undefined) return existing;
  const config = loadAdminAuthConfig({
    DATABASE_URL: databaseUrl,
    QCMS_ADMIN_AUTH_SECRET: authSecret,
    QCMS_ADMIN_BASE_URL: adminBaseUrl,
    // Off for this harness only: breach check is a live HTTPS call on every password set. The control is covered
    // against a stubbed corpus in `apps/api/src/features/auth/breached-password.integration.test.ts`.
    QCMS_ADMIN_PASSWORD_BREACH_CHECK: "false",
  });
  // No `search_path`, unlike `openDbHandle` below: better-auth's tables are control-plane
  // tables declared on the `control` Drizzle schema, so the adapter qualifies them and
  // only the data plane is reached by unqualified name (ADR-40).
  const pool = new pg.Pool({ connectionString: databaseUrl });
  pool.on("error", () => undefined);
  const db = drizzle(pool, { schema }) as unknown as Executor;
  const built = { auth: createAdminAuth({ db, adminAuth: config.adminAuth }), db };
  instances.set(databaseUrl, built);
  return built;
}

export interface TestAdminInput {
  readonly databaseUrl: string;
  readonly authSecret: string;
  readonly adminBaseUrl: string;
  readonly email: string;
  readonly password: string;
  /**
   * Defaults to `E2E Admin`, whose initials the generated addresses also contain, so a
   * spec measuring the topbar monogram's accessible name has to name its own.
   */
  readonly name?: string;

  /**
   * Defaults to **false**: `signUpEmail` sets the flag on every account it creates, and
   * this helper stands in for an administrator who already has a password of their own.
   */
  readonly mustChangePassword?: boolean;

  /**
   * Defaults to every team role, plus `forms.owner` on the member row. An admin session
   * is necessary and not sufficient (ADR-41), so an account created by `signUpEmail`
   * alone reaches the membership screens and nothing else.
   *
   * Writes no audit row, so a count-based assertion does not start a row behind.
   */
  readonly grants?: readonly string[];

  /** Defaults to true. */
  readonly owner?: boolean;

  /**
   * Defaults to false, as every new account. `true` stands in for the account
   * `qcms:create-admin` makes.
   */
  readonly siteAdministrator?: boolean;

  /**
   * Defaults to true, standing in for an administrator who has already claimed the account.
   * `claimedAt` has no column default, so `false` seeds an unclaimed account, which reaches
   * its own claim and nothing else.
   */
  readonly claimed?: boolean;
}

/**
 * `signUpEmail` directly: the zero-admins guard belongs to `pnpm qcms:create-admin`.
 * There is no pool-closing helper: a Playwright worker shares this memoized instance
 * across files, so closing it would break the next file's `beforeAll`.
 */
export async function createTestAdmin(input: TestAdminInput): Promise<void> {
  const { auth, db } = authFor(input.databaseUrl, input.authSecret, input.adminBaseUrl);
  const created = await auth.api.signUpEmail({
    body: { email: input.email, password: input.password, name: input.name ?? "E2E Admin" },
    asResponse: true,
  });
  const body = (await created.json()) as { user?: { id?: unknown } };
  const userId = body.user?.id;
  if (typeof userId !== "string") {
    throw new Error(
      `createTestAdmin: signUpEmail did not return { user: { id: string } } for ${input.email}`,
    );
  }

  // Before the credential state: an account sent to the password-change screen still
  // needs grants for the screens it reaches afterwards.
  if (input.claimed !== false) await markAccountClaimed(db, userId, new Date());
  if (input.siteAdministrator === true) await makeSiteAdministrator(db, userId);
  await seedGrants(db, {
    userId,
    ...(input.grants === undefined ? {} : { grants: input.grants }),
    ...(input.owner === undefined ? {} : { owner: input.owner }),
  });

  if (input.mustChangePassword === true) return;
  // The same write the API's password-change hook makes, through the same helper, so this
  // harness cannot arrive at a state the product cannot.
  await clearMustChangePassword(db, userId);
}

/**
 * Issue an account a sign-in link and hand back the token, which the product itself only
 * ever puts in an email. A browser spec drives the claim screen with it.
 */
export async function issueTestSignInLink(input: {
  readonly databaseUrl: string;
  readonly authSecret: string;
  readonly adminBaseUrl: string;
  readonly email: string;
  readonly expiresAt?: Date;
  /** Which act the link stands for; the claim screen asks a different question per purpose. */
  readonly purpose?: "account-created" | "reactivated" | "reset";
}): Promise<string> {
  return (await issueTestClaimLink(input)).token;
}

/**
 * The link as the message carries it: the token and the path, hint and all, built by the
 * same code the mailer uses, so a test walks the screen a person is actually sent to.
 */
export async function issueTestClaimLink(input: {
  readonly databaseUrl: string;
  readonly authSecret: string;
  readonly adminBaseUrl: string;
  readonly email: string;
  readonly expiresAt?: Date;
  readonly purpose?: "account-created" | "reactivated" | "reset";
}): Promise<{ readonly token: string; readonly claimPath: string }> {
  const { db } = authFor(input.databaseUrl, input.authSecret, input.adminBaseUrl);
  const [account] = await findAdminsByEmail(db, input.email);
  if (account === undefined) throw new Error(`no account for ${input.email}`);
  const token = mintSignInToken();
  const now = new Date();
  // A reset and a reactivation return the account to unclaimed, which is what lets the link
  // be used at all. Issuing one without that would stand for a state the product never has.
  if (input.purpose === "reset" || input.purpose === "reactivated") {
    await unclaimAccount(db, account.userId, now);
  }
  await issueSignInLink(db, {
    userId: account.userId,
    tokenHash: await signInTokenHash(token),
    purpose: input.purpose ?? "account-created",
    expiresAt: input.expiresAt ?? new Date(now.getTime() + 72 * 60 * 60 * 1000),
    issuedBy: account.userId,
    now,
  });
  const passwordUse = passwordUseFor(input.purpose ?? "account-created", {
    holdsPassword: await holdsAccountPassword(db, account.userId),
    wasReset: await wasSentResetOrReactivationLink(db, account.userId),
  });
  const hint =
    passwordUse === undefined
      ? undefined
      : { purpose: input.purpose ?? "account-created", passwordUse };
  return { token, claimPath: claimPathFor(token, hint) };
}

const HARNESS_SEARCH_PATH = "-c search_path=data_prod,control";

export interface RawRows<R> {
  readonly rows: readonly R[];
}

/**
 * A raw read returns `timestamptz` as a string, not a `Date`, so callers that compare
 * instants must normalize.
 *
 * The search path is not optional (ADR-40): every data-plane table is declared
 * unqualified, so a pool that sets none fails with `relation "outbox" does not exist`.
 */
export function openDbHandle(connectionString: string): {
  readonly db: Executor;
  readonly query: <R>(text: string, values?: readonly unknown[]) => Promise<RawRows<R>>;
  readonly close: () => Promise<void>;
} {
  const pool = new pg.Pool({ connectionString, options: HARNESS_SEARCH_PATH });
  pool.on("error", () => undefined);
  return {
    db: drizzle(pool, { schema }),
    query: async <R>(text: string, values?: readonly unknown[]) =>
      pool.query<R & Record<string, unknown>>(text, values === undefined ? undefined : [...values]),
    close: () => pool.end(),
  };
}
