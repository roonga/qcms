import {
  authAccount,
  authInvitation,
  authMember,
  authOrganization,
  authSession,
  authTeam,
  authTeamMember,
  authTwoFactor,
  authUser,
  authVerification,
  clearMustChangePassword,
  isAccountActive,
  isAccountDisabled,
  signInLinkHold,
} from "@roonga/qcms-db";
import type { Executor } from "@roonga/qcms-db";
import { betterAuth } from "better-auth";
import type { BetterAuthPlugin } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, isAPIError } from "better-auth/api";
import { haveIBeenPwned, organization } from "better-auth/plugins";
import { twoFactor } from "better-auth/plugins/two-factor";

import { CLIENT_ADDRESS_HEADER } from "../../client-address.js";
import type { Config } from "../../config.js";
import type { Logger } from "../../logger.js";
import { constantTimeEqual } from "../../middleware/internal-token.js";
import { accessControl, roles } from "../membership/policy.js";
import { pluginWriteBackstop } from "./plugin-write-backstop.js";
import { generateRecoveryCodes } from "./recovery-codes.js";
import { spendTotpCode, TOTP_ISSUER, type SecretConfig } from "./totp.js";

/** Add an absolute session cap because the vendor's idle window can be renewed indefinitely. */

const COOKIE_PREFIX = "qcms_admin";

export const SESSION_COOKIE = `${COOKIE_PREFIX}.session_token`;

export const TWO_FACTOR_COOKIE = `${COOKIE_PREFIX}.two_factor`;

/** Must match the mount prefix in `app.ts`, or every request resolves to an unknown endpoint. */
export const AUTH_BASE_PATH = "/api/auth";

/** The session read every admin render makes, relative to the auth base path. */
export const SESSION_READ_PATH = "/get-session";

/**
 * A literal in the library rather than a configurable name: `findCredentialAccount` looks
 * the row up with `value: "credential"`
 * (`dist/db/internal-adapter.mjs:667-684`) <!-- expect: value: "credential" -->, so the
 * `account.update.after` hook below needs it to tell that row from an OAuth account.
 */
export const CREDENTIAL_PROVIDER_ID = "credential";

/**
 * A backup code proves possession of a code the enrolment handed out and proves no
 * enrolment, so it is the one session-minting path that must refuse an account that has
 * never finished claiming. TOTP verification is the act that finishes a claim, so it passes.
 */
export const BACKUP_CODE_VERIFY_PATH = "/two-factor/verify-backup-code";

/** The second-factor sign-in, and the enrolment check that also mints a session. */
export const TOTP_VERIFY_PATH = "/two-factor/verify-totp";

/**
 * The code a sign-in's second factor spends, when the request holds no session: one that does is
 * judged before the vendor runs, by the auth proxy.
 */
function signInTotpCode(context: unknown): string | undefined {
  const endpoint = context as
    | {
        readonly body?: { readonly code?: unknown };
        readonly context?: { readonly session?: unknown };
      }
    | undefined;
  if (endpoint?.context?.session !== null && endpoint?.context?.session !== undefined) {
    return undefined;
  }
  const code = endpoint?.body?.code;
  return typeof code === "string" ? code : undefined;
}

/** The password sign-in, which alone needs no session, challenge cookie or link. */
export const PASSWORD_SIGN_IN_PATH = "/sign-in/email";

const CLAIM_SIGN_IN_HEADER = "x-qcms-claim-sign-in";

/** Minted per process and never sent anywhere, so no request from outside can carry it. */
const claimSignInKey = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
  byte.toString(16).padStart(2, "0"),
).join("");

/**
 * The headers of the claim route's own password sign-in. A reset whose link is spent but whose
 * factor is not yet verified admits a password sign-in carrying these alone, never one from
 * `POST /sign-in/email`.
 */
export function claimSignInHeaders(): Headers {
  return new Headers({ [CLAIM_SIGN_IN_HEADER]: claimSignInKey });
}

function isClaimSignIn(context: unknown): boolean {
  const headers = (context as { headers?: { get?: unknown } } | undefined)?.headers;
  if (typeof headers?.get !== "function") return false;
  const sent = (headers as Headers).get(CLAIM_SIGN_IN_HEADER);
  return sent !== null && constantTimeEqual(sent, claimSignInKey);
}

/**
 * The only composition-shaped rule here: NIST SP 800-63B Rev 4 section 3.1.1.2 forbids the rest and mandates
 * the breach-corpus check instead.
 */
export const MIN_PASSWORD_LENGTH = 12;

export const BREACH_CHECK_DISABLED_WARNING =
  "QCMS_ADMIN_PASSWORD_BREACH_CHECK is false: admin passwords are NOT checked against " +
  "the public breach corpus. This is a documented downgrade against NIST SP 800-63B " +
  "Rev 4 section 3.1.1.2 and OWASP ASVS 5.0 6.2.12 (SEC-1), supported only for a " +
  "deployment with no egress to api.pwnedpasswords.com.";

/** Silence when the check is on, so the line that does appear is one an operator acts on. */
export function warnIfBreachCheckDisabled(
  adminAuth: Pick<Config["adminAuth"], "breachedPasswordCheck">,
  warn: (message: string) => void,
): void {
  if (!adminAuth.breachedPasswordCheck) warn(BREACH_CHECK_DISABLED_WARNING);
}

/**
 * Read back off `await auth.$context`, which the limiter itself consults, never echoed from
 * the options passed in. Without an explicit `rateLimit.enabled` the default follows `NODE_ENV`:
 * `dist/context/create-context.mjs:172` <!-- expect: options.rateLimit?.enabled ?? isProduction -->
 * `@better-auth/core/dist/env/env-impl.mjs:32` <!-- expect: isProduction = nodeENV === "production" -->
 * `dist/api/rate-limiter/index.mjs:293` <!-- expect: if (!ctx.rateLimit.enabled) return -->
 * `@better-auth/core/dist/utils/ip.mjs:206` <!-- expect: ipAddressHeaders || DEFAULT_IP_HEADERS -->
 * The vendor's numbers are module-private, so they are not reported as an observation:
 * `dist/api/rate-limiter/index.mjs:305-311` <!-- expect: window: 10, max: 3 -->
 * `dist/plugins/two-factor/index.mjs:338-344` <!-- expect: path.startsWith("/two-factor/") -->
 */
export interface SignInThrottleState {
  readonly enabled: boolean;
  /** Header names, never a value: an address identifies a person. */
  readonly addressHeaders: readonly string[];
}

export const SIGN_IN_THROTTLE_ACTIVE_MESSAGE = "sign-in throttling active";

export const SIGN_IN_THROTTLE_INACTIVE_WARNING =
  "sign-in throttling is NOT running in this process: the admin sign-in, change-password " +
  "and two-factor endpoints have no brute-force limiter (SEC-1). This is on by default " +
  "and something switched it off: QCMS_ADMIN_SIGNIN_THROTTLE is set to a false value in " +
  "this environment. It is a development escape hatch, so unset it here unless this " +
  "deployment is meant to serve an unlimited admin sign-in surface. See " +
  "docs/operations.md.";

/**
 * Never acted on here: whether it is set at all is the only thing this process knows about
 * the admin's ingress, and naming it as a constant is what `scripts/env-reference.mjs` sees.
 */
export const ADMIN_TRUSTED_PROXY_HOPS_ENV = "QCMS_ADMIN_TRUSTED_PROXY_HOPS";

/** A declaration, not an observation: this process cannot see the admin's inbound chain. */
export const SIGN_IN_THROTTLE_SHARED_BUCKET_WARNING =
  "sign-in throttling is running, but no proxy is declared in front of the admin in " +
  "this process's environment (QCMS_ADMIN_TRUSTED_PROXY_HOPS is unset or 0 here). " +
  "Where that is the truth - and it is on the default Compose stack, which ships no " +
  "proxy - the admin BFF has no proxy-written X-Forwarded-For entry to resolve and " +
  "vouches for no client address, so every sign-in attempt shares ONE bucket: three " +
  "attempts from any caller hold the admin sign-in and two-factor endpoints closed for " +
  "every administrator until the ten-second window rolls, and a sustained caller holds " +
  "them closed indefinitely (issue #482). This fails safe - the failure is refusal, " +
  "not admission - so it costs availability, not confidentiality. Remedy: put a proxy " +
  "in front of the admin hostname (docs/deploy-ingress.md) and set " +
  "QCMS_ADMIN_TRUSTED_PROXY_HOPS on BOTH the admin and api services; if a proxy is " +
  "already there and only the admin service carries the count, setting it here too is " +
  "what silences this line. This line reports a declaration, not an observation: this " +
  "process cannot see the admin's inbound chain, so setting that variable without a " +
  "real proxy silences the line and keeps the shared bucket. See docs/operations.md.";

/** `0` counts as no proxy: it means trust no forwarded entry, which is the shared bucket. */
export function signInThrottleSharedBucketWarning(
  state: SignInThrottleState,
  env: Record<string, string | undefined>,
): string | undefined {
  if (!state.enabled) return undefined;
  const declared = env[ADMIN_TRUSTED_PROXY_HOPS_ENV]?.trim();
  if (declared !== undefined && declared !== "" && Number(declared) !== 0) return undefined;
  return SIGN_IN_THROTTLE_SHARED_BUCKET_WARNING;
}

/** Awaiting `$context` forces initialisation, so the caller is the composition root. */
export async function readSignInThrottleState(auth: AdminAuth): Promise<SignInThrottleState> {
  const ctx = await auth.$context;
  return {
    enabled: ctx.rateLimit.enabled,
    addressHeaders: ctx.options.advanced.ipAddress.ipAddressHeaders,
  };
}

/**
 * `addressHeaders` is joined into a scalar because the OTel export path takes string,
 * number and boolean fields only.
 */
export async function logSignInThrottleState(
  auth: AdminAuth,
  logger: Pick<Logger, "info" | "warn">,
  env: Record<string, string | undefined> = process.env,
): Promise<SignInThrottleState> {
  const state = await readSignInThrottleState(auth);
  const fields = {
    enabled: state.enabled,
    addressHeaders: state.addressHeaders.join(","),
  };
  if (state.enabled) logger.info(SIGN_IN_THROTTLE_ACTIVE_MESSAGE, fields);
  else logger.warn(SIGN_IN_THROTTLE_INACTIVE_WARNING, fields);

  const sharedBucket = signInThrottleSharedBucketWarning(state, env);
  if (sharedBucket !== undefined) logger.warn(sharedBucket, fields);
  return state;
}

/** The vendor's code, not its message: the message is prose it may reword. */
export const CORPUS_HIT_CODE = "PASSWORD_COMPROMISED";

export const BREACH_LOOKUP_FAILED_CODE = "BREACH_CORPUS_UNREACHABLE";

/**
 * Reaches a response body, so it must name no environment variable: a client cannot act on
 * an operator's knob (ADR-24, enforced by `scripts/check-security-hygiene.mjs`).
 */
export const BREACH_LOOKUP_FAILED_MESSAGE =
  "The SEC-1 breach-corpus lookup to api.pwnedpasswords.com did not complete, so this " +
  "password was refused without ever being compared against the corpus. This is a " +
  "network failure, not an authentication failure and not a judgement about the " +
  "credential: the check fails closed by design. Retry once that host is reachable " +
  "again; a deployment that structurally cannot reach it has a documented configuration " +
  "switch (docs/operations.md).";

/** Operator channels only: a log and a CLI's stderr. Never put this in a response body. */
export const BREACH_LOOKUP_OPERATOR_GUIDANCE =
  "Restore egress to api.pwnedpasswords.com, or set " +
  "QCMS_ADMIN_PASSWORD_BREACH_CHECK=false for a deployment that structurally has none " +
  "(docs/operations.md). That is a documented downgrade against NIST SP 800-63B Rev 4 " +
  "section 3.1.1.2 and OWASP ASVS 5.0 6.2.12 (SEC-1).";

/**
 * `haveIBeenPwned` collapses every lookup failure into an opaque 500, so this relabels by
 * status and code and never by message text; a plain `Error` passes through untouched.
 */
export function explainBreachLookupFailure(
  error: unknown,
  warn?: (message: string) => void,
): unknown {
  if (!isAPIError(error)) return error;
  if (error.status !== "INTERNAL_SERVER_ERROR") return error;
  const code: unknown = (error.body as { code?: unknown } | undefined)?.code;
  if (code === CORPUS_HIT_CODE) return error;
  warn?.(`${BREACH_LOOKUP_FAILED_MESSAGE} ${BREACH_LOOKUP_OPERATOR_GUIDANCE}`);
  return new APIError("SERVICE_UNAVAILABLE", {
    message: BREACH_LOOKUP_FAILED_MESSAGE,
    code: BREACH_LOOKUP_FAILED_CODE,
  });
}

/**
 * Raised from the plugin's default of 100, which would start refusing grants in an
 * installation this design is meant for, while still bounding a runaway sync path.
 */
export const MEMBERSHIP_LIMIT = 5_000;

type PluginInitContext = Parameters<NonNullable<BetterAuthPlugin["init"]>>[0];

/**
 * Wall-clock bound on a breach-checked hash. A claim holds its pooled connection across the
 * lookup, and the vendor's fetch takes no abort signal, so a hung corpus is raced, not cancelled.
 */
export const BREACH_LOOKUP_TIMEOUT_MS = 3_000;

function withinBreachLookupBound<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new APIError("INTERNAL_SERVER_ERROR", { message: "breach lookup timed out" }));
    }, ms);
  });
  // The abandoned lookup can only finish a hash in memory: it holds no executor.
  work.catch(() => undefined);
  return Promise.race([work, expired]).finally(() => {
    clearTimeout(timer);
  });
}

/**
 * Order is the mechanism: better-auth runs plugin `init` hooks in array order, so the
 * `hash` this captures is the vendor's checked hash only while this sits after
 * `haveIBeenPwned` in `plugins`. Listed before it, it would wrap the bare hash.
 */
function breachLookupDiagnostics(
  checked: boolean,
  warn?: (message: string) => void,
): BetterAuthPlugin {
  return {
    id: "qcms-breach-lookup-diagnostics",
    init(ctx: PluginInitContext) {
      const checkedHash = ctx.password.hash;
      return {
        context: {
          password: {
            ...ctx.password,
            hash: async (password: string): Promise<string> => {
              if (!checked) return checkedHash(password);
              try {
                return await withinBreachLookupBound(
                  checkedHash(password),
                  BREACH_LOOKUP_TIMEOUT_MS,
                );
              } catch (error) {
                throw explainBreachLookupFailure(error, warn);
              }
            },
          },
        },
      };
    },
  };
}

export interface AdminAuthInput {
  readonly db: Executor;
  readonly adminAuth: Config["adminAuth"];
  /** Absent means silence, not a default sink: most callers never send a password through. */
  readonly warn?: (message: string) => void;
}

export type AdminAuth = ReturnType<typeof createAdminAuth>;

export function createAdminAuth(input: AdminAuthInput) {
  const { adminAuth } = input;
  return betterAuth({
    database: drizzleAdapter(input.db, {
      provider: "pg",
      // Use real adapter transactions so password changes roll back atomically.
      transaction: true,
      // `@roonga/qcms-db` exports prefixed names and better-auth addresses its models
      // unprefixed, so without this map the adapter finds no tables at all.
      schema: {
        user: authUser,
        session: authSession,
        account: authAccount,
        verification: authVerification,
        twoFactor: authTwoFactor,
        organization: authOrganization,
        member: authMember,
        invitation: authInvitation,
        // Declared by the plugin only while `teams.enabled` is on below, and their columns
        // are `NOT NULL` with no default, so they map only alongside the required fields.
        team: authTeam,
        teamMember: authTeamMember,
      },
    }),
    // `secret` stays beside the versioned key set as the legacy fallback, used only for
    // ciphertext predating the `$ba$<version>$` envelope.
    secrets: adminAuth.secrets.map((entry) => ({ ...entry })),
    secret: adminAuth.secret,
    // The admin app's origin, not this API's: the browser only ever sees the admin, so
    // that is the origin the cookies belong to.
    baseURL: adminAuth.baseUrl,
    basePath: AUTH_BASE_PATH,
    // Stated rather than inherited from `baseURL`, because better-auth's CSRF check reads
    // this list and a change to how the origin is derived must not widen it silently.
    trustedOrigins: [adminAuth.baseUrl],
    // Stated so an upstream default flip cannot turn telemetry on.
    telemetry: { enabled: false },
    // Pass the throttle explicitly so the vendor's production-mode default cannot decide a security control.
    rateLimit: {
      enabled: adminAuth.signInThrottle,
      // The vendor's browser-facing allowance throttles the admin app itself: the BFF reads the
      // session once per render, and with no declared proxy a hundred reads with no ten-second
      // gap refuse the next one, which reaches the author as a sign-out.
      customRules: { [SESSION_READ_PATH]: false },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      // No reset mail exists, so do not advertise one.
      requireEmailVerification: false,
      // Only the claim reaches `/reset-password`, which is not on the proxy's allowlist, so
      // this revokes nothing else. A session minted from an earlier link of the same
      // account dies in the same transaction as the password write and the token's spend:
      // `dist/utils/password.mjs:34` <!-- expect: revokeSessionsOnPasswordReset) await ctx.context.internalAdapter.deleteUserSessions(userId); -->
      // `dist/utils/password.mjs:32` <!-- expect: runWithTransaction(ctx.context.adapter, -->
      revokeSessionsOnPasswordReset: true,
    },
    session: {
      expiresIn: Math.floor(adminAuth.idleMs / 1000),
      updateAge: Math.floor(adminAuth.idleMs / 4000),
    },
    user: {
      additionalFields: {
        // No default: an account holds nothing until it is made a Site administrator.
        role: { type: "string", required: false, input: false },
        // The vendor drops undeclared fields from session output.
        mustChangePassword: {
          type: "boolean",
          required: false,
          defaultValue: true,
          input: false,
        },
        // Both `input: false`: only a Site administrator's own act sets either. Neither
        // column carries a default, so a sign-up writes neither and the claim is an act.
        disabledAt: { type: "date", required: false, input: false },
        claimedAt: { type: "date", required: false, input: false },
      },
    },
    databaseHooks: {
      session: {
        create: {
          /**
           * Every sign-in shape mints the session here, the challenge one included:
           * `dist/plugins/two-factor/index.mjs:291` <!-- expect: internalAdapter.deleteSession(data.session.token) -->
           * Only a password sign-in opens a session from nothing, so an unspent link refusing every path covers the rest.
           */
          before: async (session, context) => {
            const path: unknown = (context as { path?: unknown } | undefined)?.path;
            const refused = async (): Promise<boolean> => {
              if (path === BACKUP_CODE_VERIFY_PATH) {
                return !(await isAccountActive(input.db, session.userId));
              }
              if (await isAccountDisabled(input.db, session.userId)) return true;
              const hold = await signInLinkHold(input.db, session.userId);
              if (hold === "link") return true;
              return (
                hold === "claim-session" &&
                path === PASSWORD_SIGN_IN_PATH &&
                !isClaimSignIn(context)
              );
            };
            // No reason in the body, as everywhere else this surface refuses.
            if (await refused()) throw new APIError("UNAUTHORIZED");
            if (path !== TOTP_VERIFY_PATH) return;
            const code = signInTotpCode(context);
            if (code === undefined) return;
            const { secretConfig } = (context as { context: { secretConfig: SecretConfig } })
              .context;
            const spent = await spendTotpCode(input.db, secretConfig, {
              userId: session.userId,
              code,
              verifiedOnly: false,
            });
            if (!spent) {
              throw new APIError("UNAUTHORIZED", { message: "Invalid code", code: "INVALID_CODE" });
            }
          },
        },
      },
      account: {
        update: {
          /**
           * Clearing the flag is ours : the hash write follows the password verify:
           * `dist/api/routes/update-user.mjs:175` <!-- expect: internalAdapter.updateAccount(account.id, { password: passwordHash }) -->
           * `dist/api/routes/update-user.mjs:169` <!-- expect: password.verify -->
           * `dist/db/internal-adapter.mjs:711` <!-- expect: updateWithHooks -->
           * The `providerId` guard keeps an OAuth token refresh from clearing the flag. Hooks drain on commit:
           * `@better-auth/core/dist/context/transaction.mjs:139` <!-- expect: if (!store?.isTransactionActive) return executeHook(); -->
           * `@better-auth/core/dist/context/transaction.mjs:90,109` <!-- expect: for (const hook of pendingHooks) -->
           * `dist/api/routes/update-user.mjs:173` <!-- expect: const newSession = await runWithTransaction( -->
           * `@better-auth/core/dist/context/transaction.mjs:106` <!-- expect: if (adapter.options?.adapterConfig.transaction === false) -->
           * The write uses this process's own executor, so it cannot block on rows the transaction held.
           */
          after: async (account) => {
            const row = account as { readonly providerId?: unknown; readonly userId?: unknown };
            if (row.providerId !== CREDENTIAL_PROVIDER_ID) return;
            if (typeof row.userId !== "string") return;
            await clearMustChangePassword(input.db, row.userId);
          },
        },
      },
    },
    advanced: {
      cookiePrefix: COOKIE_PREFIX,
      // Keyed on the BFF's vouched address only: better-auth's default `x-forwarded-for` is
      // browser-controlled here (ADR-20). With no vouched address every caller shares one bucket.
      ipAddress: { ipAddressHeaders: [CLIENT_ADDRESS_HEADER] },
      // A config value rather than a `NODE_ENV` read: this process cannot see the
      // browser-facing origin's scheme.
      useSecureCookies: adminAuth.secureCookies,
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
      },
    },
    plugins: [
      twoFactor({
        issuer: TOTP_ISSUER,
        // Require factor verification before enabling it; provisioning a secret alone does not prove the operator
        // can use it.
        skipVerificationOnEnable: false,
        backupCodeOptions: {
          // Pin encrypted recovery-code storage so a vendor default change cannot weaken key protection.
          // `dist/plugins/two-factor/index.mjs:25-27` <!-- expect: storeBackupCodes: "encrypted" -->
          storeBackupCodes: "encrypted",
          // Verification is an exact string match, so the vendor's mixed-case alphabet would
          // refuse a correctly read code.
          // `dist/plugins/two-factor/backup-codes/index.mjs:27` <!-- expect: options?.customBackupCodesGenerate ? options.customBackupCodesGenerate() -->
          customBackupCodesGenerate: generateRecoveryCodes,
        },
      }),
      // The breach lookup sends only five SHA-1 hex characters and fails closed; offline deployments must disable
      // it explicitly.
      haveIBeenPwned({ enabled: adminAuth.breachedPasswordCheck }),
      // Must stay immediately after `haveIBeenPwned`: it wraps whatever `password.hash` is
      // at its turn.
      breachLookupDiagnostics(adminAuth.breachedPasswordCheck, input.warn),
      // Declared for its models and its policy only. Enforcement is the QCMS membership
      // middleware, which calls the plugin's authorize function directly because the
      // plugin's HTTP `hasPermission` needs a signed cookie this API does not hold.
      organization({
        // A dot is a plain string in the plugin's comma-separated role list, so the
        // creator-role and last-owner protections work on the name ADR-41 uses.
        creatorRole: "forms.owner",
        // One declaration, read by the library here and by the membership resolver.
        ac: accessControl,
        roles,
        // Off: owner-defined roles cannot be enumerated in ADR-41's permissions matrix.
        dynamicAccessControl: { enabled: false },
        membershipLimit: MEMBERSHIP_LIMIT,
        teams: {
          enabled: true,
          // A team is a grant, so a default team would be a grant nobody wrote.
          defaultTeam: { enabled: false },
          // The plugin's default refuses removing an organisation's last team, which
          // would make the last grant unrevokable.
          allowRemovingAllTeams: true,
        },
        organizationHooks: pluginWriteBackstop(input.db),
        // A workspace is an operator act, not a sign-in side effect (ADR-41). QCMS inserts the
        // row and its first member row itself, in one transaction (`features/workspaces/create.ts`).
        allowUserToCreateOrganization: false,
        // A workspace is archived, never deleted (Q15).
        disableOrganizationDeletion: true,
        schema: {
          organization: {
            // Typed fields, never `organization.metadata` (Q39), which any holder of
            // `organization: update` can rewrite. All `input: false`.
            additionalFields: {
              isShared: { type: "boolean", required: false, defaultValue: false, input: false },
              requireSecondApprover: {
                type: "boolean",
                required: false,
                defaultValue: false,
                input: false,
              },
              appearanceLocked: {
                type: "boolean",
                required: false,
                defaultValue: false,
                input: false,
              },
              archivedAt: { type: "date", required: false, input: false },
            },
          },
          team: {
            // These two fields ARE the grant, so they are required with no default; the
            // matching columns are `NOT NULL` with no default, and the library's startup
            // schema check makes a `NOT NULL` column it never writes fatal.
            additionalFields: {
              roles: { type: "string[]", required: true },
              environments: { type: "string[]", required: true },
              // Written only by the directory sync path; declared now so the column
              // predates it rather than arriving as a migration against a live deployment.
              externalGroupId: { type: "string", required: false, input: false },
            },
          },
        },
      }),
    ],
  });
}
