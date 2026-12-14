// Every secret here is synthetic and generated in-test: no real secret enters a fixture.

import { and, eq } from "drizzle-orm";
import { generate } from "otplib";

import {
  SITE_ADMINISTRATOR_ROLE,
  addAccessGroupHolder,
  authSession,
  authTeamMember,
  authUser,
  createAccessGroup,
  ensureWorkspaceMember,
  listAccessGroups,
  listEnvironmentNames,
  listWorkspaces,
  needsEnvironments,
  setMemberRole,
} from "@roonga/qcms-db";

import type { Config, MountFlags } from "./config.js";
import { loadConfig } from "./config.js";
import type { Deps } from "./deps.js";
import { PROD_ENVIRONMENT, type Databases } from "./environments.js";
import { selectDraftAssistant } from "./features/agent/assistant.js";
import { buildProposal } from "./features/agent/tools/propose.js";
import { AGENT_PROPOSE_TOOL_NAMES } from "./features/agent/tools/registry.js";
import type { AgentContext, AssistContext, DraftAssistant } from "./features/agent/types.js";
import type { Mailer } from "./features/email/mailer.js";
import { refusingBrandFetcher } from "./features/workspaces/brand-fetcher/fake.js";
import { createLogoCodec } from "./features/workspaces/brand-fetcher/node-codec.js";
import type { BrandFetcher } from "./features/workspaces/brand-fetcher/port.js";
import { selectMailer } from "./features/email/smtp.js";
import { type ChallengeVerifier, nullChallengeVerifier } from "./features/responses/challenge.js";
import { createJsonLogger, createNullLogger, type Logger } from "./logger.js";
import { InMemoryRateLimitStore, type RateLimitStore } from "./rate-limit.js";
import type { Clock } from "./clock.js";
import type { Executor } from "@roonga/qcms-db";
import type { TestDb } from "@roonga/qcms-db/testing";

export function synthSecret(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Buffer.from(bytes).toString("base64url");
}

export function validEnv(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    DATABASE_URL: "postgres://qcms:synthetic@localhost:5432/qcms_test",
    QCMS_ENVIRONMENTS: "test,prod",
    QCMS_DATABASE_URL_TEST: "postgres://qcms:synthetic@localhost:5432/qcms_test",
    QCMS_DATABASE_URL_PROD: "postgres://qcms:synthetic@localhost:5432/qcms_test",
    QCMS_MOUNT: "all",
    QCMS_LINK_KEYS: synthSecret(),
    QCMS_SESSION_KEYS: synthSecret(),
    QCMS_INTERNAL_TOKEN: synthSecret(),
    QCMS_APP_KEY: synthSecret(),
    QCMS_PORTAL_BASE_URL: "https://forms.example.test",
    QCMS_ADMIN_AUTH_SECRET: synthSecret(),
    QCMS_ADMIN_BASE_URL: "https://admin.example.test",
    // Disable the breach check only in tests so setting passwords cannot depend on a live third party;
    // configuration tests pin the shipped default on.
    QCMS_ADMIN_PASSWORD_BREACH_CHECK: "false",
    // Off here only: the throttle allows three attempts per ten seconds in one bucket, so
    // a suite driving sign-in more than that would read 429s as its own failure.
    // `config.test.ts` pins the shipped default as on.
    QCMS_ADMIN_SIGNIN_THROTTLE: "false",
    ...overrides,
  };
}

export function fixedClock(at = new Date("2026-07-20T00:00:00.000Z")): Clock {
  return { now: () => at };
}

export interface TestDepsOverrides {
  /**
   * One handle fanned out to every pool, for a test with one database. The privilege
   * boundary between the real per-environment pools is asserted in
   * `apps/api/e2e/security/03-db-least-privilege.e2e.ts`; a test that needs the pools to
   * differ passes {@link TestDepsOverrides.databases} instead.
   */
  readonly db?: Executor;
  readonly databases?: Databases;
  readonly config?: Config;
  readonly logger?: Logger;
  readonly clock?: Clock;
  readonly challenge?: ChallengeVerifier;
  readonly draftAssistant?: DraftAssistant;
  readonly mailer?: Mailer;
  readonly env?: Record<string, string | undefined>;
  readonly rateLimitStore?: RateLimitStore;
  readonly brandFetcher?: BrandFetcher;
}

export function makeDeps(overrides: TestDepsOverrides = {}): Deps {
  const config = overrides.config ?? loadConfig(overrides.env ?? validEnv());
  const clock = overrides.clock ?? fixedClock();
  const one = overrides.db ?? unusedDb();
  return {
    databases: overrides.databases ?? singleDatabase(one, config),
    config,
    clock,
    logger: overrides.logger ?? createNullLogger(),
    rateLimitStore: overrides.rateLimitStore ?? new InMemoryRateLimitStore(clock),
    challenge: overrides.challenge ?? nullChallengeVerifier,
    // Selected from config, so a composition whose env names a provider gets the real tool
    // loop without every caller wiring it.
    draftAssistant:
      overrides.draftAssistant ??
      selectDraftAssistant(config, overrides.logger ?? createNullLogger()),
    mailer: overrides.mailer ?? selectMailer(config, overrides.logger ?? createNullLogger()),
    flags: config.flags,
    brandFetcher: overrides.brandFetcher ?? refusingBrandFetcher,
    logoCodec: createLogoCodec(),
  };
}

export function singleDatabase(exec: Executor, config: Config): Databases {
  return {
    control: exec,
    names: config.environments.map((environment) => environment.name),
    defaultEnvironment: PROD_ENVIRONMENT,
    for: () => exec,
    // The argument is honoured even though every pool is the same handle: a reporting read
    // takes the name as a parameter, so a suite exercising the environment switcher would
    // otherwise read `prod`'s views under a `test` header and pass.
    forRequest: (environment?: string) => ({
      environment: environment ?? PROD_ENVIRONMENT,
      exec,
    }),
  };
}

/** Any use rejects, so a test that unexpectedly hits the database fails loudly. */
export function unusedDb(): Executor {
  const handler: ProxyHandler<object> = {
    get() {
      return () => Promise.reject(new Error("test db handle was used unexpectedly"));
    },
  };
  return new Proxy({}, handler) as unknown as Executor;
}

export function internalTokenFor(config: Config): string {
  const first = config.keys.internal[0];
  if (first === undefined) throw new Error("config has no internal token");
  return first;
}

export function recordingLogger(): { logger: Logger; lines: Array<Record<string, unknown>> } {
  const lines: Array<Record<string, unknown>> = [];
  // The real JSON logger, so redaction is exercised rather than bypassed.
  const logger = createJsonLogger({
    write: (line) => lines.push(JSON.parse(line) as Record<string, unknown>),
    now: () => new Date("2026-07-20T00:00:00.000Z"),
  });
  return { logger, lines };
}

/**
 * Writes rows directly because the API does not link better-auth; no password hash, so no
 * credential. Seeds an account with workspace grants and no site role by default: under ADR-41
 * a session alone reaches only the membership surface.
 */
export async function seedAdminSession(
  exec: Executor,
  options: {
    /** Must match the app's clock, or the seeded session is not live. */
    readonly at?: Date;
    readonly expiresInMs?: number;
    readonly twoFactorEnabled?: boolean;
    /** True seeds an account still holding the provisional bootstrap credential. */
    readonly mustChangePassword?: boolean;
    /** A date seeds a disabled account, which is how criterion 66 sets the flag. */
    readonly disabledAt?: Date;
    /** `false` seeds an unclaimed account, which holds nothing; the default is claimed. */
    readonly claimed?: boolean;
    readonly label?: string;
    /** An empty list seeds no access group, so the account reaches nothing. */
    readonly grants?: readonly string[];
    readonly owner?: boolean;
    readonly workspaceId?: string;
    readonly membership?: boolean;
    /** `true` seeds a Site administrator; the default has no site role, as every new account. */
    readonly siteAdministrator?: boolean;
  } = {},
): Promise<{ token: string; userId: string; email: string }> {
  // Derived from `fixedClock` rather than a second copy of the literal, so changing the
  // clock's default moves this with it.
  const at = options.at ?? fixedClock().now();
  const label = options.label ?? "editor";
  const userId = `au_${label}_${synthSecret().slice(0, 12)}`;
  const token = `st_${synthSecret()}`;
  const email = `${label}.${userId}@admin.test`;
  await exec.insert(authUser).values({
    id: userId,
    name: `Test ${label}`,
    email,
    emailVerified: true,
    createdAt: at,
    updatedAt: at,
    twoFactorEnabled: options.twoFactorEnabled ?? true,
    mustChangePassword: options.mustChangePassword ?? false,
    role: options.siteAdministrator === true ? SITE_ADMINISTRATOR_ROLE : null,
    ...(options.disabledAt === undefined ? {} : { disabledAt: options.disabledAt }),
    claimedAt: options.claimed === false ? null : at,
  });
  await exec.insert(authSession).values({
    id: `ss_${synthSecret().slice(0, 16)}`,
    token,
    userId,
    createdAt: at,
    updatedAt: at,
    expiresAt: new Date(at.getTime() + (options.expiresInMs ?? 60 * 60 * 1000)),
  });

  if (options.membership !== false) {
    await seedGrants(exec, {
      userId,
      ...(options.workspaceId === undefined ? {} : { workspaceId: options.workspaceId }),
      ...(options.grants === undefined ? {} : { grants: options.grants }),
      ...(options.owner === undefined ? {} : { owner: options.owner }),
    });
  }
  return { token, userId, email };
}

/** Set the disabled flag directly, which is how criteria 66 and 67 are proven. */
export async function disableSeededAccount(
  exec: Executor,
  userId: string,
  at: Date,
): Promise<void> {
  await exec.update(authUser).set({ disabledAt: at }).where(eq(authUser.id, userId));
}

/** Suspend one seeded grant, as a credential reset does. */
export async function suspendSeededGrant(
  exec: Executor,
  input: {
    readonly teamId: string;
    readonly userId: string;
    readonly by: string;
    readonly at: Date;
  },
): Promise<void> {
  await exec
    .update(authTeamMember)
    .set({ suspendedAt: input.at, suspendedBy: input.by })
    .where(and(eq(authTeamMember.teamId, input.teamId), eq(authTeamMember.userId, input.userId)));
}

export const DEFAULT_SEEDED_GRANTS: readonly string[] = [
  "forms.viewer",
  "forms.editor",
  "forms.publisher",
  "responses.viewer",
  "responses.eraser",
];

/**
 * Written through `@roonga/qcms-db`'s own helpers rather than raw inserts, so a fixture and
 * the product's write path agree about the shape of a grant.
 *
 * It writes no audit row: a fixture is not an act somebody performed, and a seeded one
 * would leave every count-based assertion a row behind.
 */
export async function seedGrants(
  exec: Executor,
  options: {
    readonly userId: string;
    readonly workspaceId?: string;
    readonly grants?: readonly string[];
    readonly owner?: boolean;
  },
): Promise<{ readonly workspaceId: string; readonly teamIds: Record<string, string> }> {
  const workspaces = await listWorkspaces(exec);
  const workspaceId = options.workspaceId ?? workspaces[0]?.id;
  if (workspaceId === undefined) {
    throw new Error(
      "seedGrants needs a workspace: start the harness with its seeded workspace, or pass workspaceId",
    );
  }

  await ensureWorkspaceMember(exec, workspaceId, options.userId);
  if (options.owner !== false) {
    await setMemberRole(exec, workspaceId, options.userId, "forms.owner");
  }

  const live = await listEnvironmentNames(exec);
  const teamIds: Record<string, string> = {};
  for (const role of options.grants ?? DEFAULT_SEEDED_GRANTS) {
    const name = `Every environment: ${role}`;
    const existing = (await listAccessGroups(exec, workspaceId)).find(
      (group) => group.name === name,
    );
    const group =
      existing ??
      (await createAccessGroup(exec, {
        workspaceId,
        name,
        roles: [role],
        environments: needsEnvironments([role]) ? live : [],
      }));
    await addAccessGroupHolder(exec, group.teamId, options.userId);
    teamIds[role] = group.teamId;
  }
  return { workspaceId, teamIds };
}

/** A key of the right shape for a unit test; nothing it signs leaves the process. */
const TEST_APP_KEY = "test-app-key-test-app-key-test-ap";

/** The draft verbs a writer on the builder holds, which is what a unit-test turn exercises. */
const BUILDER_TOOLS = [
  "search_question_library",
  "propose_questions",
  "propose_draft",
  "validate_draft",
] as const;

/** The builder's own kinds, offered to a unit-test writer in the one test environment. */
const BUILDER_KINDS = ["apply-draft", "form.publish", "form.settings"] as const;

/**
 * A turn on the builder screen: the draft ports {@link AssistContext} holds, the draft
 * verbs, the propose tool a writer is offered, and an authorisation that has nothing to
 * refuse because no grant is resolved in a unit test.
 */
export function builderTurnContext(
  assist: AssistContext,
  facts: Readonly<Record<string, unknown>> = {},
): AgentContext {
  const offered = BUILDER_KINDS.map((kind) => ({ kind, environments: ["test"] }));
  return {
    screen: "/forms/[formId]",
    facts,
    defaults: { formId: assist.draft.formId, environment: "test" },
    conversation: assist.conversation,
    maxSteps: assist.maxSteps,
    tools: [...BUILDER_TOOLS, ...AGENT_PROPOSE_TOOL_NAMES],
    authorize: () => Promise.resolve(),
    draft: assist.draft,
    questionLibrary: assist.questionLibrary,
    validate: assist.validate,
    formDefinition: () =>
      Promise.resolve({ formId: assist.draft.formId, definition: assist.draft }),
    offeredActionKinds: offered,
    propose: (input) =>
      buildProposal({
        ...input,
        subject: "usr_test",
        appKey: TEST_APP_KEY,
        current: "test",
        offered,
        requireSecondApprover: false,
        productionEnvironment: PROD_ENVIRONMENT,
        formId: assist.draft.formId,
        issuedAt: new Date(),
        validate: assist.validate,
      }),
  };
}

export type { MountFlags };

/** Elapsed rather than counted, so a slow poll cannot push the red path past the 5s timeout. */
const BLOCKED_WAIT_MS = 2_000;

// The green path waits about two polls; only a request that never waits spends the budget,
// and it has to fail with the reason below rather than with a test's own timeout.
async function untilBlocked(testDb: TestDb): Promise<void> {
  const deadline = Date.now() + BLOCKED_WAIT_MS;
  do {
    const { rows } = await testDb.client.query<{ n: string }>(
      "select count(*) as n from pg_locks where not granted",
    );
    if (Number(rows[0]?.n ?? "0") > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  } while (Date.now() < deadline);
  throw new Error("the request never waited on the held lock");
}

/**
 * Run `hold` in a transaction, send the request once it holds, and commit once the request
 * waits on what the transaction holds, so the request decides after the commit.
 */
export async function whileHolding(
  testDb: TestDb,
  hold: (tx: Executor) => Promise<unknown>,
  send: () => Promise<Response>,
): Promise<Response> {
  let pending: Promise<Response> | undefined;
  await testDb.db.transaction(async (tx) => {
    await hold(tx);
    pending = send();
    await untilBlocked(testDb);
  });
  if (pending === undefined) throw new Error("the request was never sent");
  return pending;
}

const TOTP_PERIOD_MS = 30_000;
const spentTotpSteps = new Map<string, number>();

/**
 * A TOTP code for `secret` at a time step no earlier call here used, since the server accepts
 * each step once. Waits for the clock when the steps the server still accepts are spent.
 */
export async function freshTotpCode(secret: string): Promise<string> {
  for (;;) {
    const now = Math.floor(Date.now() / TOTP_PERIOD_MS);
    const step = Math.max(now, (spentTotpSteps.get(secret) ?? now - 1) + 1);
    if (step <= now + 1) {
      spentTotpSteps.set(secret, step);
      return generate({ secret, epoch: (step * TOTP_PERIOD_MS) / 1000 });
    }
    await new Promise((resolve) =>
      setTimeout(resolve, (now + 1) * TOTP_PERIOD_MS - Date.now() + 50),
    );
  }
}
