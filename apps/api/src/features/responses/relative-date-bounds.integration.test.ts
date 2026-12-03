import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { FormId, type LockedSubmission, QuestionId } from "@roonga/qcms-core";
import {
  SEED_WORKSPACE_ID,
  createForm,
  createQuestion,
  createQuestionVersion,
  getSubmission,
  insertFormRelease,
  insertFormVersion,
} from "@roonga/qcms-db";
import {
  CONTAINER_BOOT_TIMEOUT_MS,
  DEFAULT_TEST_ENVIRONMENT,
  startTestDb,
  type TestDb,
} from "@roonga/qcms-db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createApp } from "../../app.js";
import type { Deps } from "../../deps.js";
import { fixedClock, internalTokenFor, makeDeps, validEnv } from "../../test-support.js";
import { registerServeStep } from "./serve-step/route.js";
import { registerAnonymousEntry, registerLinkEntry } from "./start-session/route.js";
import { registerSubmit } from "./submit/route.js";

// One wall-clock instant, read as two different days: the installation's zone is the only
// thing that decides which (ADR-45).
const NOW = new Date("2026-12-04T11:30:00.000Z");
const UTC_TODAY = "2026-12-04";
const AHEAD_TODAY = "2026-12-05";
const AHEAD_ZONE = "Pacific/Kiritimati";

const PUBLIC_ONLY = { public: true, internal: false, admin: false } as const;

type VersionInput = Parameters<typeof insertFormVersion>[1];

const REPO_ROOT = fileURLToPath(new URL("../../../../../", import.meta.url));
function readFixture(...segments: string[]): unknown {
  return JSON.parse(readFileSync(path.join(REPO_ROOT, ...segments), "utf8"));
}

interface Compiled {
  readonly documents: readonly { readonly stepId: string; readonly root: unknown }[];
  readonly compilerVersion: string;
  readonly a2uiSpecVersion: string;
}

const COMPILED = readFixture(
  "packages",
  "a2ui-compiler",
  "golden",
  "v5",
  "relative-date-bounds.a2ui.json",
) as Compiled;

const FORM_DEF = readFixture(
  "packages",
  "a2ui-compiler",
  "fixtures",
  "corpus",
  "forms",
  "relative-date-bounds.json",
) as VersionInput["definition"];

const QUESTIONS: readonly { readonly file: string; readonly slug: string }[] = [
  { file: "q-rdb-collection-date.json", slug: "collection-date" },
  { file: "q-rdb-driver-birth-date.json", slug: "driver-birth-date" },
  { file: "q-rdb-last-service-date.json", slug: "last-service-date" },
  { file: "q-rdb-mot-due-date.json", slug: "inspection-due-date" },
];

let testDb: TestDb;
let utcDeps: Deps;
let aheadDeps: Deps;
let utcApp: ReturnType<typeof createApp>;
let aheadApp: ReturnType<typeof createApp>;
let internalToken: string;

function appFor(deps: Deps): ReturnType<typeof createApp> {
  return createApp(deps, PUBLIC_ONLY, {
    groups: {
      anonymous: [registerAnonymousEntry],
      respondent: [registerLinkEntry, registerServeStep, registerSubmit],
    },
  });
}

beforeAll(async () => {
  testDb = await startTestDb();
  // One env, two zones: the secrets have to match or the second app would refuse the
  // first's internal token and the zone would never be the thing under test.
  const env = validEnv();
  utcDeps = makeDeps({ db: testDb.db, clock: fixedClock(NOW), env });
  aheadDeps = makeDeps({
    db: testDb.db,
    clock: fixedClock(NOW),
    env: { ...env, QCMS_TIME_ZONE: AHEAD_ZONE },
  });
  utcApp = appFor(utcDeps);
  aheadApp = appFor(aheadDeps);
  internalToken = internalTokenFor(utcDeps.config);

  for (const { file, slug } of QUESTIONS) {
    const definition = readFixture(
      "packages",
      "a2ui-compiler",
      "fixtures",
      "corpus",
      "questions",
      file,
    ) as Parameters<typeof createQuestionVersion>[1]["definition"];
    const questionId = QuestionId.parse((definition as { questionId: string }).questionId);
    await createQuestion(testDb.db, { workspaceId: SEED_WORKSPACE_ID, questionId, slug });
    await createQuestionVersion(testDb.db, { questionId, definition });
  }

  const formId = FormId.parse("frm_relative_date_bounds");
  await createForm(testDb.db, {
    workspaceId: SEED_WORKSPACE_ID,
    formId,
    slug: "moving-dates",
    defaultLocale: "en",
  });
  const version = await insertFormVersion(testDb.db, {
    formId,
    definition: FORM_DEF,
    appearance: null,
    compiled: COMPILED as unknown as VersionInput["compiled"],
    compilerVersion: COMPILED.compilerVersion,
    a2uiSpecVersion: COMPILED.a2uiSpecVersion,
    semanticsVersion: "1",
  });
  await insertFormRelease(testDb.db, {
    formId,
    environment: DEFAULT_TEST_ENVIRONMENT,
    version: version.version,
    releasedBy: "usr_fixture",
  });
}, CONTAINER_BOOT_TIMEOUT_MS);

afterAll(async () => {
  await testDb?.teardown();
}, CONTAINER_BOOT_TIMEOUT_MS);

interface StartBody {
  sessionId: string;
  sessionToken: string;
}

async function startSession(app: ReturnType<typeof createApp>): Promise<StartBody> {
  const res = await app.request("/sessions", {
    method: "POST",
    headers: { "content-type": "application/json", "x-qcms-internal-token": internalToken },
    body: JSON.stringify({ formSlug: "moving-dates" }),
  });
  expect(res.status).toBe(201);
  return (await res.json()) as StartBody;
}

function authed(token: string): Record<string, string> {
  return {
    "content-type": "application/json",
    "x-qcms-internal-token": internalToken,
    authorization: `Bearer ${token}`,
  };
}

async function getStep(
  app: ReturnType<typeof createApp>,
  session: StartBody,
): Promise<Response> {
  return app.request(`/sessions/${session.sessionId}/step`, {
    headers: authed(session.sessionToken),
  });
}

async function postAnswer(
  app: ReturnType<typeof createApp>,
  session: StartBody,
  questionId: string,
  value: unknown,
): Promise<Response> {
  return app.request(`/sessions/${session.sessionId}/answers`, {
    method: "POST",
    headers: authed(session.sessionToken),
    body: JSON.stringify({ questionId, value }),
  });
}

async function postBatch(
  app: ReturnType<typeof createApp>,
  session: StartBody,
  answers: readonly { questionId: string; value: unknown }[],
): Promise<Response> {
  return app.request(`/sessions/${session.sessionId}/answers/batch`, {
    method: "POST",
    headers: authed(session.sessionToken),
    body: JSON.stringify({ answers }),
  });
}

describe("the serve path carries the server's day, and never caches it", () => {
  it("puts the day on the step response and marks it no-store", async () => {
    const session = await startSession(utcApp);
    const res = await getStep(utcApp, session);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(((await res.json()) as { today: string }).today).toBe(UTC_TODAY);
  });

  it("does the same on the answer and batch responses, which carry it too", async () => {
    const session = await startSession(utcApp);
    const answer = await postAnswer(utcApp, session, "q_rdb_collection_date", UTC_TODAY);
    expect(answer.status).toBe(200);
    expect(answer.headers.get("cache-control")).toBe("no-store");
    expect(((await answer.json()) as { today: string }).today).toBe(UTC_TODAY);

    const batch = await postBatch(utcApp, session, [
      { questionId: "q_rdb_driver_birth_date", value: "1990-05-04" },
    ]);
    expect(batch.status).toBe(200);
    expect(batch.headers.get("cache-control")).toBe("no-store");
    expect(((await batch.json()) as { today: string }).today).toBe(UTC_TODAY);
  });

  it("reads the day in the configured zone, from the same instant", async () => {
    const session = await startSession(aheadApp);
    const res = await getStep(aheadApp, session);
    expect(((await res.json()) as { today: string }).today).toBe(AHEAD_TODAY);
  });
});

describe("a bound relative to today is enforced at the answer route", () => {
  it("accepts today itself and refuses the day after the window", async () => {
    const session = await startSession(utcApp);
    expect((await postAnswer(utcApp, session, "q_rdb_collection_date", UTC_TODAY)).status).toBe(
      200,
    );
    const refused = await postAnswer(utcApp, session, "q_rdb_collection_date", "2027-03-05");
    expect(refused.status).toBe(422);
    const body = (await refused.json()) as {
      error: { code: string; details: { errors: { code: string; constraint: string }[] } };
    };
    expect(body.error.code).toBe("INVALID_ANSWER");
    expect(body.error.details.errors.map((entry) => entry.code)).toEqual(["VALUE_ABOVE_MAX"]);
  });

  it("refuses yesterday against a floor of today, which no republish moved", async () => {
    const session = await startSession(utcApp);
    const refused = await postAnswer(utcApp, session, "q_rdb_collection_date", "2026-12-03");
    expect(refused.status).toBe(422);
  });

  it("judges the same answer differently in a zone that is already tomorrow", async () => {
    const utcSession = await startSession(utcApp);
    expect(
      (await postAnswer(utcApp, utcSession, "q_rdb_collection_date", AHEAD_TODAY)).status,
    ).toBe(200);
    const aheadSession = await startSession(aheadApp);
    // The same value is still inside the window there, and UTC's own today is not.
    expect(
      (await postAnswer(aheadApp, aheadSession, "q_rdb_collection_date", UTC_TODAY)).status,
    ).toBe(422);
  });
});

describe("the lock records the day it was judged on", () => {
  it("stores evaluatedOn inside the hashed content of the submission", async () => {
    const session = await startSession(utcApp);
    await postBatch(utcApp, session, [
      { questionId: "q_rdb_collection_date", value: UTC_TODAY },
      { questionId: "q_rdb_driver_birth_date", value: "1990-05-04" },
    ]);
    const res = await utcApp.request(`/sessions/${session.sessionId}/submit`, {
      method: "POST",
      headers: authed(session.sessionToken),
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);

    const stored = await getSubmission(testDb.db, session.sessionId as never);
    expect(stored).toBeDefined();
    const locked = stored?.lockedAnswers as LockedSubmission;
    expect(locked.evaluatedOn).toBe(UTC_TODAY);
  });
});
