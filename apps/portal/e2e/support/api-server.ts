import { Buffer } from "node:buffer";
import { createRequire } from "node:module";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";

import {
  adminLogin,
  buildEnv,
  composeApi,
  environmentDatabases,
  mintInsuranceLink,
  releaseSeededVersionTo,
  seedAuthorMessagesForm,
  seedRelativeDateForm,
  seedConsentForm,
  seedComparisonsForm,
  seedExclusiveOptionForm,
  seedInsuranceForm,
  seedKitchenSinkForm,
  seedRepeatFleetForm,
  seedRepeatTourForm,
  seedTwoStepRepeatForm,
  seedRepeatTableForm,
  seedRailForm,
  seedLongRailForm,
  seedOptionalLastStepForm,
  seedUnpublishedPinForm,
  siteAdminLogin,
  startTestDb,
  MOUNT,
  NOW,
  type TestDb,
} from "../../../api/e2e/support/index.js";
import {
  fixtureBrandFetcher,
  startBrandFixtureServer,
  type BrandFixtureServer,
} from "../../../api/e2e/support/brand-fixture-server.js";
import { createJsonLogger } from "../../../api/src/logger.js";

import { ADMIN_BASE_URL, FIXED_AUTH_SECRET } from "../../../admin/e2e/support/harness-config.js";

import {
  API_PORT,
  FIXED_APP_KEY,
  FIXED_INTERNAL_TOKEN,
  FIXTURES_PATH,
  SERVER_LOG_DIR,
  SERVER_LOG_FILES,
} from "./harness-config.js";

const INTERNAL_TOKEN_HEADER = "x-qcms-internal-token";
const ADMIN_SESSION_HEADER = "x-qcms-admin-session";

const ONE_HOUR_MS = 60 * 60 * 1000;

/**
 * How long a link or session minted here stays live: the gap between the suite's pinned
 * clock and the real one the browser and portal run on, and then a day. The portal
 * compares `expiresAt` with its own clock, and SEC-2 takes the cookie's max age from it.
 */
const LIVE_WINDOW_MS = Math.max(Date.now() - NOW.getTime(), 0) + 24 * ONE_HOUR_MS;

/** The first run and CI's two retries. */
export const RESUME_ATTEMPTS = 3;

/** The minimal shape of `@hono/node-server`'s returned server we depend on. */
interface ClosableServer {
  close(callback?: (err?: Error) => void): void;
}
type Serve = (options: {
  fetch: (request: Request) => Response | Promise<Response>;
  port: number;
  hostname?: string;
}) => ClosableServer;

const apiRequire = createRequire(new URL("../../../api/package.json", import.meta.url));
const { serve } = apiRequire("@hono/node-server") as { serve: Serve };

/** A form the per-form appearance suite publishes appearances into, one per test. */
export interface AppearanceForm {
  readonly formId: string;
  readonly slug: string;
}

/** The colour and face axes `deriveAppearance` returns, which the suite builds appearances from. */
export interface DerivedLook {
  readonly palettes: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly face: string;
  readonly pageTint: boolean;
}

const APPEARANCE_FORMS = [
  "own",
  "frozen",
  "theme",
  "axe",
  "noJs",
  "noLogo",
  "brandName",
  "face",
  "faceNoJs",
  "done",
  "takedown",
] as const;
type AppearanceFormName = (typeof APPEARANCE_FORMS)[number];

export interface FormAppearanceFixtures {
  readonly adminSessionToken: string;
  readonly siteAdminSessionToken: string;
  readonly workspaceId: string;
  readonly forms: Readonly<Record<AppearanceFormName, AppearanceForm>>;
  /** Keyed by the seed primary. `butter` is light enough to fail 3:1 on a white page. */
  readonly looks: Readonly<Record<"teal" | "crimson" | "butter", DerivedLook>>;
  /** Every control type on one form, for the look to be read off each of them. */
  readonly kitchenSink: AppearanceForm;
}

/** The fixtures the specs read: the form slug and one link token per outcome. */
export interface PortalFixtures {
  readonly slug: string;
  readonly kitchenSinkSlug: string;
  readonly authorMessagesSlug: string;
  readonly relativeDateSlug: string;
  readonly consentSlug: string;
  readonly exclusiveOptionSlug: string;
  /** Two comparisons over three steps, one authored message and one portal default. */
  readonly comparisonsSlug: string;
  readonly repeatFleetSlug: string;
  readonly repeatTourSlug: string;
  readonly twoStepRepeatSlug: string;
  readonly repeatTableSlug: string;
  /** The kitchen sink as a side rail, and again with no progress shown. */
  readonly railSlug: string;
  readonly railNoneSlug: string;
  /** A side rail of twenty-six steps, longer than the rail's box and the fold's list. */
  readonly longRailSlug: string;
  /** The kitchen sink whose last step holds only an optional question. */
  readonly optionalLastStepSlug: string;
  readonly databaseUrl: string;
  readonly validToken: string;
  readonly expiredToken: string;
  readonly consumedToken: string;
  readonly revokedToken: string;
  readonly invalidToken: string;
  /**
   * A perfectly good link into a form that has since been closed (ADR-39): the whole-form closed state overrides every link, so this is the
   * closed explanation rather than a link failure.
   */
  readonly closedFormToken: string;
  readonly testEnvironmentToken: string;
  /** One unused one-time link per attempt, since a retry cannot reuse a link the failed attempt spent. */
  readonly resumeOnceTokens: readonly string[];
  readonly resumeReusableToken: string;
  readonly unpublishedPinFormId: string;
  readonly formAppearance: FormAppearanceFixtures;
}

interface RunningApi {
  readonly testDb: TestDb;
  readonly server: ClosableServer;
  /** The local TLS origin the derive route's fetcher is pointed at. */
  readonly brandSite: BrandFixtureServer;
}

/*
 * The brand site the derive specs read: a header colour, a link colour, a heading face and a
 * logo, and nothing else. The link colour is there so the derive has a runner-up to offer and
 * the ranking has something to get wrong: counting tokens would read it as the brand.
 */
const BRAND_PAGE = `<!doctype html><html><head><title>Bright Start</title>
<meta name="theme-color" content="#0f766e">
<link rel="apple-touch-icon" href="/logo.png">
<style>body{color:#111111;background:#ffffff;font-family:Arial,sans-serif}
h1,h2{font-family:Lexend,sans-serif}
.site-header,.nav-bar{background-color:#0f766e}
a,a:hover,.link,.footer a,.card a{color:#b45309}</style>
</head><body><h1>Bright Start Early Learning</h1></body></html>`;

/** A page that declares no colour at all, which is the route's `nothing found`. */
const PLAIN_PAGE =
  "<!doctype html><html><head><title>Plain</title></head><body>Hello</body></html>";

/* A one-pixel PNG, so the derive exercises the sniff and the re-encode with no fixture file. */
const LOGO_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function serveBrandSite(site: BrandFixtureServer): void {
  site.route("brand.example", "/", (_request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(BRAND_PAGE);
  });
  site.route("brand.example", "/logo.png", (_request, response) => {
    response.writeHead(200, { "content-type": "image/png" }).end(Buffer.from(LOGO_PNG, "base64"));
  });
  site.route("other-site.example", "/", (_request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(PLAIN_PAGE);
  });
}

let running: RunningApi | undefined;

/**
 * Boot the database, compose + serve the API, seed the insurance form, mint one
 * link token per outcome, and write the fixtures file the specs consume. Idempotent
 * per process: a second call is a no-op.
 */
export async function startApiServer(): Promise<void> {
  if (running !== undefined) return;

  mkdirSync(SERVER_LOG_DIR, { recursive: true });
  writeFileSync(SERVER_LOG_FILES.api, "", "utf8");
  writeFileSync(SERVER_LOG_FILES.postgres, "", "utf8");

  const testDb = await startTestDb();

  const pgLogs = await testDb.container.logs();
  pgLogs.on("data", (chunk: Buffer | string) => {
    appendFileSync(SERVER_LOG_FILES.postgres, chunk.toString());
  });
  pgLogs.on("error", () => undefined);

  const apiLogger = createJsonLogger({
    write: (line) => appendFileSync(SERVER_LOG_FILES.api, `${line}\n`),
    base: { service: "qcms-api" },
    sendToOpenTelemetry: true,
  });

  const env = buildEnv({
    // A session minted on the pinned clock has to be live on the real one too, or the
    // portal writes its cookie already expired (SEC-2) and the browser drops it.
    QCMS_SESSION_TTL_MS: String(LIVE_WINDOW_MS),
    QCMS_INTERNAL_TOKEN: FIXED_INTERNAL_TOKEN,
    QCMS_APP_KEY: FIXED_APP_KEY,
    DATABASE_URL: testDb.connectionUri,
    QCMS_ENVIRONMENTS: "test,prod",
    QCMS_DATABASE_URL_TEST: testDb.connectionUri,
    QCMS_DATABASE_URL_PROD: testDb.connectionUri,
    QCMS_MOUNT: "all",
    QCMS_ADMIN_AUTH_SECRET: FIXED_AUTH_SECRET,
    QCMS_ADMIN_BASE_URL: ADMIN_BASE_URL,
    QCMS_RL_ANSWERS_SESSION_MAX: "1000000",
    QCMS_RL_ANSWERS_IP_MAX: "1000000",
    QCMS_RL_SESSION_CREATE_MAX: "1000000",
    QCMS_RL_SUBMIT_SESSION_MAX: "1000000",
    QCMS_RL_ROSTER_SESSION_MAX: "1000000",
    QCMS_RL_ROSTER_IP_MAX: "1000000",
    QCMS_FLAG_AGENT_AUTHORING: "fake",
    QCMS_RL_AGENT_ASSIST_MAX: "1000000",
    // The read walk calls one tool per step, and a seeded owner holds every cell, so the
    // ceiling has to clear the whole registry for one turn to finish the walk.
    QCMS_AGENT_MAX_STEPS: "40",
    // `summary` makes reasoning events arrive, so the browser suite can see the disclosure.
    QCMS_AGENT_THINKING: "summary",
  });
  const databases = environmentDatabases(testDb);
  const brandSite = await startBrandFixtureServer();
  serveBrandSite(brandSite);
  const composed = composeApi(testDb.db, env, MOUNT.all, {
    logger: apiLogger,
    databases,
    brandFetcher: fixtureBrandFetcher(brandSite),
  });
  const app = composed.app;
  const config = composed.deps.config;

  const { slug, formId } = await seedInsuranceForm(testDb.db);
  const { slug: kitchenSinkSlug } = await seedKitchenSinkForm(testDb.db, {
    sharedQuestionsSeeded: true,
  });
  const { slug: authorMessagesSlug } = await seedAuthorMessagesForm(testDb.db);
  const { slug: relativeDateSlug } = await seedRelativeDateForm(testDb.db);
  const { slug: consentSlug } = await seedConsentForm(testDb.db);
  const { slug: exclusiveOptionSlug } = await seedExclusiveOptionForm(testDb.db);
  const { slug: comparisonsSlug } = await seedComparisonsForm(testDb.db);
  const { slug: repeatFleetSlug } = await seedRepeatFleetForm(testDb.db);
  const { slug: repeatTourSlug } = await seedRepeatTourForm(testDb.db);
  const { slug: twoStepRepeatSlug } = await seedTwoStepRepeatForm(testDb.db);
  const { slug: repeatTableSlug } = await seedRepeatTableForm(testDb.db);
  const { slug: railSlug } = await seedRailForm(testDb.db, {
    formId: "frm_rail",
    slug: "rail",
    progress: "side-rail",
  });
  const { slug: railNoneSlug } = await seedRailForm(testDb.db, {
    formId: "frm_rail_none",
    slug: "rail-none",
    progress: "none",
  });
  const { slug: longRailSlug } = await seedLongRailForm(testDb.db);
  const { slug: optionalLastStepSlug } = await seedOptionalLastStepForm(testDb.db);

  const nowMs = NOW.getTime();

  const validToken = await mintInsuranceLink(testDb.db, config, formId, {
    linkId: "lnk_valid",
    expiresAt: new Date(nowMs + LIVE_WINDOW_MS),
  });
  const expiredToken = await mintInsuranceLink(testDb.db, config, formId, {
    linkId: "lnk_expired",
    expiresAt: new Date(nowMs - 60_000),
  });

  const consumedToken = await mintInsuranceLink(testDb.db, config, formId, {
    linkId: "lnk_consumed",
    expiresAt: new Date(nowMs + LIVE_WINDOW_MS),
    oneTime: true,
  });
  const consumeRes = await app.request("/sessions/link", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      [INTERNAL_TOKEN_HEADER]: composed.internalToken,
    },
    body: JSON.stringify({ token: consumedToken }),
  });
  if (consumeRes.status !== 201) {
    throw new Error(`expected 201 consuming one-time link, got ${consumeRes.status}`);
  }

  const revokedToken = await mintInsuranceLink(testDb.db, config, formId, {
    linkId: "lnk_revoked",
    expiresAt: new Date(nowMs + LIVE_WINDOW_MS),
  });
  const adminSessionToken = await adminLogin(testDb.db);
  const revokeRes = await app.request(`/admin/forms/${formId}/links/lnk_revoked/revoke`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      [INTERNAL_TOKEN_HEADER]: composed.internalToken,
      [ADMIN_SESSION_HEADER]: adminSessionToken,
    },
  });
  if (revokeRes.status !== 200) {
    throw new Error(`expected 200 revoking link, got ${revokeRes.status}`);
  }

  const { formId: closedFormId } = await seedInsuranceForm(testDb.db, {
    formId: "frm_closed_link",
    slug: "closed-link",
    sharedQuestionsSeeded: true,
    closed: true,
  });
  const closedFormToken = await mintInsuranceLink(testDb.db, config, closedFormId, {
    linkId: "lnk_closed_form",
    expiresAt: new Date(nowMs + LIVE_WINDOW_MS),
  });

  await releaseSeededVersionTo(testDb.db, formId, 1, "test");
  const testEnvironmentToken = await mintInsuranceLink(testDb.db, config, formId, {
    linkId: "lnk_test_env",
    expiresAt: new Date(nowMs + LIVE_WINDOW_MS),
    environment: "test",
  });

  const resumeOnceTokens: string[] = [];
  for (let attempt = 0; attempt < RESUME_ATTEMPTS; attempt += 1) {
    resumeOnceTokens.push(
      await mintInsuranceLink(testDb.db, config, formId, {
        linkId: `lnk_resume_once_${String(attempt)}`,
        expiresAt: new Date(nowMs + LIVE_WINDOW_MS),
        oneTime: true,
      }),
    );
  }
  const resumeReusableToken = await mintInsuranceLink(testDb.db, config, formId, {
    linkId: "lnk_resume_reusable",
    expiresAt: new Date(nowMs + LIVE_WINDOW_MS),
  });

  const { formId: unpublishedPinFormId } = await seedUnpublishedPinForm(testDb.db);
  const siteAdminSessionToken = await siteAdminLogin(testDb.db);
  const formAppearance = await seedAppearanceForms(
    testDb.db,
    adminSessionToken,
    siteAdminSessionToken,
  );

  const fixtures: PortalFixtures = {
    slug,
    kitchenSinkSlug,
    authorMessagesSlug,
    relativeDateSlug,
    consentSlug,
    exclusiveOptionSlug,
    comparisonsSlug,
    repeatFleetSlug,
    repeatTourSlug,
    twoStepRepeatSlug,
    repeatTableSlug,
    railSlug,
    railNoneSlug,
    longRailSlug,
    optionalLastStepSlug,
    databaseUrl: testDb.connectionUri,
    validToken,
    expiredToken,
    consumedToken,
    revokedToken,
    invalidToken: "not-a-real-link-token",
    closedFormToken,
    testEnvironmentToken,
    resumeOnceTokens,
    resumeReusableToken,
    unpublishedPinFormId,
    formAppearance,
  };
  mkdirSync(dirname(FIXTURES_PATH), { recursive: true });
  writeFileSync(FIXTURES_PATH, JSON.stringify(fixtures, null, 2), "utf8");

  const server = serve({ fetch: app.fetch, port: API_PORT, hostname: "127.0.0.1" });
  running = { testDb, server, brandSite };
}

interface CoreAppearance {
  deriveAppearance(seed: { primary: string }): DerivedLook;
}

/**
 * Each form starts as a copy of the insurance form with no appearance. The suite then
 * publishes appearances through the admin API, so what it checks went through a real
 * freeze rather than a storage door.
 */
async function seedAppearanceForms(
  db: TestDb["db"],
  adminSessionToken: string,
  siteAdminSessionToken: string,
): Promise<FormAppearanceFixtures> {
  const forms = {} as Record<keyof FormAppearanceFixtures["forms"], AppearanceForm>;
  for (const name of APPEARANCE_FORMS) {
    const slug = `appearance-${name.toLowerCase()}`;
    const { formId } = await seedInsuranceForm(db, {
      formId: `frm_appearance_${name.toLowerCase()}`,
      slug,
      sharedQuestionsSeeded: true,
    });
    forms[name] = { formId, slug };
  }
  const kitchenSink = await seedKitchenSinkForm(db, {
    formId: "frm_appearance_kitchen",
    slug: "appearance-kitchen",
    sharedQuestionsSeeded: true,
    ownQuestionsSeeded: true,
  });
  const core = (await import(
    pathToFileURL(apiRequire.resolve("@roonga/qcms-core")).href
  )) as CoreAppearance;
  const testing = (await import(
    pathToFileURL(apiRequire.resolve("@roonga/qcms-db/testing")).href
  )) as { SEED_WORKSPACE_ID: string };
  return {
    adminSessionToken,
    siteAdminSessionToken,
    workspaceId: testing.SEED_WORKSPACE_ID,
    forms,
    looks: {
      teal: core.deriveAppearance({ primary: "#0f766e" }),
      crimson: core.deriveAppearance({ primary: "#b91c1c" }),
      butter: core.deriveAppearance({ primary: "#fdd957" }),
    },
    kitchenSink,
  };
}

export async function stopApiServer(): Promise<void> {
  const current = running;
  running = undefined;
  if (current === undefined) return;
  await new Promise<void>((resolve, reject) => {
    current.server.close((err) => (err ? reject(err) : resolve()));
  });
  await current.brandSite.close();
  await current.testDb.teardown();
}
