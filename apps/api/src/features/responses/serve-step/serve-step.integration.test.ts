import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  type Appearance,
  deriveAppearance,
  FormId,
  QuestionDefinition,
  QuestionId,
  SessionId,
} from "@roonga/qcms-core";
import {
  SEED_WORKSPACE_ID,
  answerLedger,
  createForm,
  createQuestion,
  createQuestionVersion,
  createSession,
  insertFormRelease,
  insertFormVersion,
  latestAnswers,
  markSubmitted,
} from "@roonga/qcms-db";
import {
  CONTAINER_BOOT_TIMEOUT_MS,
  startTestDb,
  type TestDb,
  DEFAULT_TEST_ENVIRONMENT,
} from "@roonga/qcms-db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createApp } from "../../../app.js";
import { CLIENT_ADDRESS_HEADER } from "../../../client-address.js";
import type { Deps } from "../../../deps.js";
import { fixedClock, internalTokenFor, makeDeps, validEnv } from "../../../test-support.js";
import { importSessionKeys, mintSessionToken } from "../session-token.js";
import { registerAnonymousEntry, registerLinkEntry } from "../start-session/route.js";
import { registerServeStep } from "./route.js";
import { HeldValues } from "./schema.js";

const NOW = new Date("2026-07-20T00:00:00.000Z");
const TTL_MS = 24 * 60 * 60 * 1000;
const PUBLIC_ONLY = { public: true, internal: false, admin: false } as const;

type VersionInput = Parameters<typeof insertFormVersion>[1];

const REPO_ROOT = fileURLToPath(new URL("../../../../../../", import.meta.url));
function readFixture(...segments: string[]): unknown {
  return JSON.parse(readFileSync(path.join(REPO_ROOT, ...segments), "utf8"));
}

const INSURANCE_DEF = readFixture(
  "packages",
  "core",
  "fixtures",
  "forms",
  "valid",
  "insurance.json",
) as VersionInput["definition"];
const Q_ACCIDENT_DEF = readFixture(
  "packages",
  "core",
  "fixtures",
  "questions",
  "valid",
  "boolean.json",
) as Parameters<typeof createQuestionVersion>[1]["definition"];
const Q_ACCIDENT_COUNT_DEF = readFixture(
  "packages",
  "core",
  "fixtures",
  "questions",
  "valid",
  "number.json",
) as Parameters<typeof createQuestionVersion>[1]["definition"];

interface CompiledDoc {
  readonly stepId: string;
  readonly root: unknown;
}
interface Compiled {
  readonly documents: readonly CompiledDoc[];
  readonly compilerVersion: string;
  readonly a2uiSpecVersion: string;
}

const KITCHEN_SINK_DEF = readFixture(
  "packages",
  "core",
  "fixtures",
  "forms",
  "valid",
  "kitchen-sink.json",
) as VersionInput["definition"];
const KITCHEN_SINK_GOLDEN = readFixture(
  "packages",
  "a2ui-compiler",
  "golden",
  "v1",
  "kitchen-sink.a2ui.json",
) as Compiled;

const GOLDEN = readFixture(
  "packages",
  "a2ui-compiler",
  "golden",
  "v1",
  "insurance.a2ui.json",
) as Compiled;

const CONSENT_DEF = readFixture(
  "packages",
  "a2ui-compiler",
  "fixtures",
  "corpus",
  "forms",
  "consent.json",
) as VersionInput["definition"];
const CONSENT_GOLDEN = readFixture(
  "packages",
  "a2ui-compiler",
  "golden",
  "v5",
  "consent.a2ui.json",
) as Compiled;

let testDb: TestDb;
let deps: Deps;
let app: ReturnType<typeof createApp>;
let internalToken: string;

beforeAll(async () => {
  testDb = await startTestDb();
  deps = makeDeps({ db: testDb.db, clock: fixedClock(NOW), env: validEnv() });
  app = createApp(deps, PUBLIC_ONLY, {
    groups: {
      anonymous: [registerAnonymousEntry],
      respondent: [registerLinkEntry, registerServeStep],
    },
  });
  internalToken = internalTokenFor(deps.config);
}, CONTAINER_BOOT_TIMEOUT_MS);

afterAll(async () => {
  await testDb?.teardown();
}, CONTAINER_BOOT_TIMEOUT_MS);

async function seedQuestions(): Promise<void> {
  await createQuestion(testDb.db, {
    workspaceId: SEED_WORKSPACE_ID,
    questionId: QuestionId.parse("q_at_fault_accident"),
    slug: "accident",
  });
  // The form pins q_at_fault_accident@2, so v1 then v2 with the same definition.
  await createQuestionVersion(testDb.db, {
    questionId: QuestionId.parse("q_at_fault_accident"),
    definition: Q_ACCIDENT_DEF,
  });
  await createQuestionVersion(testDb.db, {
    questionId: QuestionId.parse("q_at_fault_accident"),
    definition: Q_ACCIDENT_DEF,
  });
  await createQuestion(testDb.db, {
    workspaceId: SEED_WORKSPACE_ID,
    questionId: QuestionId.parse("q_accident_count"),
    slug: "accident-count",
  });
  await createQuestionVersion(testDb.db, {
    questionId: QuestionId.parse("q_accident_count"),
    definition: Q_ACCIDENT_COUNT_DEF,
  });
}

async function seedForm(
  id: string,
  slug: string,
  compiled: VersionInput["compiled"],
  semanticsVersion = "1",
): Promise<FormId> {
  const formId = FormId.parse(id);
  await createForm(testDb.db, {
    workspaceId: SEED_WORKSPACE_ID,
    formId,
    slug,
    defaultLocale: "en",
  });
  const version = await insertFormVersion(testDb.db, {
    formId,
    definition: INSURANCE_DEF,
    appearance: null,
    compiled,
    compilerVersion: GOLDEN.compilerVersion,
    a2uiSpecVersion: GOLDEN.a2uiSpecVersion,
    semanticsVersion,
  });
  // A version has to be released to be served: publishing reaches no environment (ADR-40).
  await insertFormRelease(testDb.db, {
    formId,
    environment: DEFAULT_TEST_ENVIRONMENT,
    version: version.version,
    releasedBy: "usr_fixture",
  });
  return formId;
}

interface StartBody {
  sessionId: string;
  sessionToken: string;
}
interface ErrBody {
  error: { code: string; message: string; details?: unknown };
}
interface StepBody {
  step: CompiledDoc | null;
  values: Record<string, unknown>;
  a2uiSpecVersion: string;
  compilerVersion: string;
  flowState: {
    currentStep: string | null;
    visibleQuestions: string[];
    missingRequired: string[];
    readyToSubmit: boolean;
  };
  progress: { stepIndex: number; totalVisibleSteps: number };
}

async function startSession(slug: string, clientAddress?: string): Promise<StartBody> {
  const res = await app.request("/sessions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-qcms-internal-token": internalToken,
      ...(clientAddress === undefined ? {} : { [CLIENT_ADDRESS_HEADER]: clientAddress }),
    },
    body: JSON.stringify({ formSlug: slug }),
  });
  expect(res.status).toBe(201);
  return (await res.json()) as StartBody;
}

async function getStep(id: string, token?: string): Promise<Response> {
  const headers: Record<string, string> = { "x-qcms-internal-token": internalToken };
  if (token !== undefined) headers.authorization = `Bearer ${token}`;
  return app.request(`/sessions/${id}/step`, { headers });
}

async function getStepAt(id: string, token: string, index: number): Promise<Response> {
  return app.request(`/sessions/${id}/step?step=${String(index)}`, {
    headers: { "x-qcms-internal-token": internalToken, authorization: `Bearer ${token}` },
  });
}

async function postAnswer(
  id: string,
  token: string,
  questionId: string,
  value: unknown,
): Promise<Response> {
  return app.request(`/sessions/${id}/answers`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-qcms-internal-token": internalToken,
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ questionId, value }),
  });
}

describe("get-step serves the stored compiled document (exit criterion 2)", () => {
  beforeAll(async () => {
    await seedQuestions();
    await seedForm("frm_auto_quote", "auto", GOLDEN as unknown as VersionInput["compiled"]);
  });

  it("serves the current step's stored golden document, never a recompilation", async () => {
    const { sessionId, sessionToken } = await startSession("auto");
    const res = await getStep(sessionId, sessionToken);
    expect(res.status).toBe(200);
    const body = (await res.json()) as StepBody;

    // Structural equality, not byte-exact: JSONB does not preserve key order.
    expect(body.step).toEqual(GOLDEN.documents[0]);
    expect(body.a2uiSpecVersion).toBe(GOLDEN.a2uiSpecVersion);
    expect(body.compilerVersion).toBe(GOLDEN.compilerVersion);
    expect(body.flowState.currentStep).toBe("stp_history");
    expect(body.flowState.visibleQuestions).toEqual(["q_at_fault_accident"]);
    expect(body.flowState.missingRequired).toEqual(["q_at_fault_accident"]);
    expect(body.flowState.readyToSubmit).toBe(false);
    expect(body.progress).toEqual({ stepIndex: 0, totalVisibleSteps: 1 });
  });

  it("serves the exact stored bytes even when they are not a valid compile (proves no recompile)", async () => {
    // A document the real compiler would never emit for this form.
    const sentinelRoot = { type: "Text", props: { as: "h1" }, children: "SENTINEL-STORED-19" };
    const sentinel = {
      documents: [{ stepId: "stp_history", root: sentinelRoot }],
      compilerVersion: "0.0.0",
      a2uiSpecVersion: "1.0.0-preview.7",
    };
    await seedForm("frm_sentinel", "sentinel", sentinel as unknown as VersionInput["compiled"]);

    const { sessionId, sessionToken } = await startSession("sentinel");
    const res = await getStep(sessionId, sessionToken);
    expect(res.status).toBe(200);
    const body = (await res.json()) as StepBody;
    expect(body.step).toEqual({ stepId: "stp_history", root: sentinelRoot });
  });
});

describe("branching answer loop (exit criterion 1)", () => {
  it("q_at_fault_accident=true reveals q_accident_count; q_at_fault_accident=false hides it; ledger keeps all rows", async () => {
    const { sessionId, sessionToken } = await startSession("auto");

    const r1 = await postAnswer(sessionId, sessionToken, "q_at_fault_accident", true);
    expect(r1.status).toBe(200);
    const b1 = (await r1.json()) as StepBody;
    expect(b1.flowState.currentStep).toBe("stp_history");
    expect(b1.flowState.visibleQuestions).toEqual(["q_at_fault_accident", "q_accident_count"]);
    expect(b1.flowState.missingRequired).toEqual(["q_accident_count"]);
    expect(b1.flowState.readyToSubmit).toBe(false);

    const r2 = await postAnswer(sessionId, sessionToken, "q_accident_count", 10);
    expect(r2.status).toBe(200);
    const b2 = (await r2.json()) as StepBody;
    expect(b2.step).toBeNull();
    expect(b2.flowState.currentStep).toBeNull();
    expect(b2.flowState.visibleQuestions).toEqual([]);
    expect(b2.flowState.readyToSubmit).toBe(true);
    expect(b2.flowState.missingRequired).toEqual([]);
    expect(b2.progress).toEqual({ stepIndex: 1, totalVisibleSteps: 1 });

    const r3 = await postAnswer(sessionId, sessionToken, "q_at_fault_accident", false);
    expect(r3.status).toBe(200);
    const b3 = (await r3.json()) as StepBody;
    expect(b3.flowState.visibleQuestions).not.toContain("q_accident_count");
    expect(b3.flowState.readyToSubmit).toBe(true);
    expect(b3.step).toBeNull();

    // Cast: `answers` references the enum-bearing `sessions` table, so its
    // `$inferSelect` resolves to a TS error type through the emitted .d.ts.
    const ledger = (await answerLedger(testDb.db, SessionId.parse(sessionId))) as {
      questionId: string;
    }[];
    expect(ledger.map((row) => row.questionId)).toEqual([
      "q_at_fault_accident",
      "q_accident_count",
      "q_at_fault_accident",
    ]);
    const latest = await latestAnswers(testDb.db, SessionId.parse(sessionId));
    expect(latest.get(QuestionId.parse("q_at_fault_accident"))).toBe(false);
    expect(latest.get(QuestionId.parse("q_accident_count"))).toBe(10);
  });
});

describe("answer retraction (ADR-33)", () => {
  it("a null value retracts: the question becomes required-missing again and the ledger records it", async () => {
    const { sessionId, sessionToken } = await startSession("auto");
    const sid = SessionId.parse(sessionId);

    await postAnswer(sessionId, sessionToken, "q_at_fault_accident", true);
    const answered = (await (
      await postAnswer(sessionId, sessionToken, "q_accident_count", 10)
    ).json()) as StepBody;
    expect(answered.flowState.readyToSubmit).toBe(true);

    const res = await postAnswer(sessionId, sessionToken, "q_accident_count", null);
    expect(res.status).toBe(200);
    const body = (await res.json()) as StepBody;
    expect(body.flowState.missingRequired).toEqual(["q_accident_count"]);
    expect(body.flowState.readyToSubmit).toBe(false);

    const latest = await latestAnswers(testDb.db, sid);
    expect(latest.has(QuestionId.parse("q_accident_count"))).toBe(false);
    expect(latest.get(QuestionId.parse("q_at_fault_accident"))).toBe(true);
    const ledger = (await answerLedger(testDb.db, sid)) as {
      questionId: string;
      value: unknown;
      retracted: boolean;
    }[];
    expect(ledger.map((row) => [row.questionId, row.value, row.retracted])).toEqual([
      ["q_at_fault_accident", true, false],
      ["q_accident_count", 10, false],
      ["q_accident_count", null, true],
    ]);

    const reanswered = (await (
      await postAnswer(sessionId, sessionToken, "q_accident_count", 7)
    ).json()) as StepBody;
    expect(reanswered.flowState.readyToSubmit).toBe(true);
    expect((await latestAnswers(testDb.db, sid)).get(QuestionId.parse("q_accident_count"))).toBe(7);
  });

  it("retracting a question that was never answered is a no-op, not an error and not a tombstone", async () => {
    const { sessionId, sessionToken } = await startSession("auto");
    const sid = SessionId.parse(sessionId);

    const res = await postAnswer(sessionId, sessionToken, "q_at_fault_accident", null);
    expect(res.status).toBe(200);
    const body = (await res.json()) as StepBody;
    expect(body.flowState.missingRequired).toEqual(["q_at_fault_accident"]);
    expect(body.flowState.readyToSubmit).toBe(false);
    expect((await answerLedger(testDb.db, sid)) as unknown[]).toEqual([]);
  });

  it("is not a validation bypass: an invalid real answer is still 422 and appends nothing", async () => {
    const { sessionId, sessionToken } = await startSession("auto");
    const sid = SessionId.parse(sessionId);
    await postAnswer(sessionId, sessionToken, "q_at_fault_accident", true);

    const invalid = await postAnswer(sessionId, sessionToken, "q_accident_count", "ten");
    expect(invalid.status).toBe(422);
    expect(((await invalid.json()) as ErrBody).error.code).toBe("INVALID_ANSWER");
    const ledger = (await answerLedger(testDb.db, sid)) as { questionId: string }[];
    expect(ledger.map((row) => row.questionId)).toEqual(["q_at_fault_accident"]);
  });

  it("is authorized exactly like an answer write: hidden question 409, unknown 404, no token 401", async () => {
    const { sessionId, sessionToken } = await startSession("auto");

    const hidden = await postAnswer(sessionId, sessionToken, "q_accident_count", null);
    expect(hidden.status).toBe(409);
    expect(((await hidden.json()) as ErrBody).error.code).toBe("QUESTION_NOT_VISIBLE");

    const unknown = await postAnswer(sessionId, sessionToken, "q_not_in_form", null);
    expect(unknown.status).toBe(404);
    expect(((await unknown.json()) as ErrBody).error.code).toBe("UNKNOWN_QUESTION");

    const unauthed = await app.request(`/sessions/${sessionId}/answers`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-qcms-internal-token": internalToken },
      body: JSON.stringify({ questionId: "q_at_fault_accident", value: null }),
    });
    expect(unauthed.status).toBe(401);
  });
});

/**
 * A native form posts the WHOLE step, so the BFF forwards every tagged field, including a
 * `null` retraction for a field the respondent emptied. Pins what that round does to the
 * ledger.
 */
describe("a no-JS whole-step round, at the ledger (issue #127)", () => {
  /**
   * A session created and signed directly, since the frozen clock puts every start-session
   * call in this file in one per-IP rate-limit window (20/hour) and the file sits at its edge.
   */
  async function ledgerSession(id: string): Promise<{ sessionId: string; sessionToken: string }> {
    const sessionId = SessionId.parse(id);
    const expiresAt = new Date(NOW.getTime() + TTL_MS);
    await createSession(testDb.db, {
      environment: DEFAULT_TEST_ENVIRONMENT,
      sessionId,
      formId: FormId.parse("frm_auto_quote"),
      formVersion: 1,
      accessMode: "anonymous",
      expiresAt,
    });
    const [signingKey] = await importSessionKeys(deps.config);
    if (signingKey === undefined) throw new Error("no session signing key in test config");
    return { sessionId, sessionToken: await mintSessionToken(sessionId, expiresAt, signingKey) };
  }

  it("appends the tombstone beside the round's other writes, in the order they were posted", async () => {
    const { sessionId, sessionToken } = await ledgerSession("ses_nojs_round");
    const sid = SessionId.parse(sessionId);

    await postAnswer(sessionId, sessionToken, "q_at_fault_accident", true);
    await postAnswer(sessionId, sessionToken, "q_accident_count", 10);

    // Round two, exactly as the whole-step route forwards it: every tagged field of
    // the step, in document order. The boolean is untouched and so is re-posted with
    // the same value; the number was emptied and so arrives as a retraction.
    const unchanged = await postAnswer(sessionId, sessionToken, "q_at_fault_accident", true);
    expect(unchanged.status).toBe(200);
    const cleared = await postAnswer(sessionId, sessionToken, "q_accident_count", null);
    expect(cleared.status).toBe(200);

    // The consequence a 200 alone cannot show: the required question is unanswered
    // again, so the round did NOT leave the respondent submittable on a value they
    // believe they removed. That is the defect the issue was raised for.
    const body = (await cleared.json()) as StepBody;
    expect(body.flowState.missingRequired).toEqual(["q_accident_count"]);
    expect(body.flowState.readyToSubmit).toBe(false);

    const latest = await latestAnswers(testDb.db, sid);
    expect(latest.has(QuestionId.parse("q_accident_count"))).toBe(false);

    // Nothing is erased: the re-posted answer is its own row (the no-JS path has no
    // client-side dedupe to lean on) and the tombstone is the last row, marked.
    const ledger = (await answerLedger(testDb.db, sid)) as {
      questionId: string;
      value: unknown;
      retracted: boolean;
    }[];
    expect(ledger.map((row) => [row.questionId, row.value, row.retracted])).toEqual([
      ["q_at_fault_accident", true, false],
      ["q_accident_count", 10, false],
      ["q_at_fault_accident", true, false],
      ["q_accident_count", null, true],
    ]);
  });

  it("refuses a clear for a question the same round just hid, and appends no tombstone", async () => {
    const { sessionId, sessionToken } = await ledgerSession("ses_nojs_hidden");
    const sid = SessionId.parse(sessionId);
    await postAnswer(sessionId, sessionToken, "q_at_fault_accident", true);
    await postAnswer(sessionId, sessionToken, "q_accident_count", 10);

    // The form was rendered BEFORE the boolean flip, so the BFF still forwards a clear for the
    // number, which is no longer visible.
    await postAnswer(sessionId, sessionToken, "q_at_fault_accident", false);
    const stale = await postAnswer(sessionId, sessionToken, "q_accident_count", null);
    expect(stale.status).toBe(409);
    expect(((await stale.json()) as ErrBody).error.code).toBe("QUESTION_NOT_VISIBLE");

    // No tombstone: a stale marker cannot write past the visibility gate. The route swallows
    // the refusal as for any just-hidden question.
    const ledger = (await answerLedger(testDb.db, sid)) as {
      questionId: string;
      retracted: boolean;
    }[];
    expect(ledger.map((row) => [row.questionId, row.retracted])).toEqual([
      ["q_at_fault_accident", false],
      ["q_accident_count", false],
      ["q_at_fault_accident", false],
    ]);
  });
});

// Seeds the kitchen-sink form for its required shortText and multiChoice. ONE session for
// the block: the fixed clock puts every session create in one rate-limit window (20/hour).
describe("an empty value is refused, never stored and never a retraction (ADR-33)", () => {
  beforeAll(async () => {
    for (const [questionId, slug, file] of [
      ["q_full_name", "full-name", "short-text.json"],
      ["q_dob", "dob", "date.json"],
      ["q_preexisting_conditions", "conditions", "multi-choice.json"],
      ["q_medical_history", "history", "long-text.json"],
      ["q_coverage_level", "coverage", "single-choice.json"],
    ] as const) {
      await createQuestion(testDb.db, {
        workspaceId: SEED_WORKSPACE_ID,
        questionId: QuestionId.parse(questionId),
        slug,
      });
      await createQuestionVersion(testDb.db, {
        questionId: QuestionId.parse(questionId),
        definition: readFixture(
          "packages",
          "core",
          "fixtures",
          "questions",
          "valid",
          file,
        ) as Parameters<typeof createQuestionVersion>[1]["definition"],
      });
    }
    const formId = FormId.parse("frm_kitchen_sink");
    await createForm(testDb.db, {
      workspaceId: SEED_WORKSPACE_ID,
      formId,
      slug: "kitchen",
      defaultLocale: "en",
    });
    const kitchenVersion = await insertFormVersion(testDb.db, {
      formId,
      definition: KITCHEN_SINK_DEF,
      appearance: null,
      compiled: KITCHEN_SINK_GOLDEN as unknown as VersionInput["compiled"],
      compilerVersion: KITCHEN_SINK_GOLDEN.compilerVersion,
      a2uiSpecVersion: KITCHEN_SINK_GOLDEN.a2uiSpecVersion,
      semanticsVersion: "1",
    });
    // Released, because publishing reaches no environment (ADR-40).
    await insertFormRelease(testDb.db, {
      formId,
      environment: DEFAULT_TEST_ENVIRONMENT,
      version: kitchenVersion.version,
      releasedBy: "usr_fixture",
    });
  }, CONTAINER_BOOT_TIMEOUT_MS);

  /** The one error an empty post must produce, whatever else the question asks. */
  const EMPTY_ERROR = {
    code: "EMPTY_ANSWER_NOT_ALLOWED",
    constraint: "encoding",
    message: "An empty value is not an answer; send null to clear the answer",
  };

  it('rejects "" and [] with nothing appended; whitespace-only text is stored but absent', async () => {
    const { sessionId, sessionToken } = await startSession("kitchen");
    const sid = SessionId.parse(sessionId);

    // 1. A required shortText. Before this batch, "" was stored and SATISFIED
    //    required - the ADR-33 hole. Now it is refused, value-free.
    const emptyText = await postAnswer(sessionId, sessionToken, "q_full_name", "");
    expect(emptyText.status).toBe(422);
    const textBody = (await emptyText.json()) as ErrBody;
    expect(textBody.error.code).toBe("INVALID_ANSWER");
    expect(textBody.error.details).toEqual({
      questionId: "q_full_name",
      errors: [EMPTY_ERROR],
    });

    expect((await answerLedger(testDb.db, sid)) as unknown[]).toEqual([]);
    const afterEmpty = (await (await getStep(sessionId, sessionToken)).json()) as StepBody;
    expect(afterEmpty.flowState.missingRequired).toContain("q_full_name");

    // The empty rule fires ahead of the question's own constraints (minLength, pattern), so the
    // respondent is told it was not an answer rather than asked to type more.

    // 2. Answer it for real, then walk to the multiChoice on the next step.
    const real = await postAnswer(sessionId, sessionToken, "q_full_name", "Ada Lovelace");
    expect(real.status).toBe(200);
    expect(((await real.json()) as StepBody).flowState.missingRequired).not.toContain(
      "q_full_name",
    );
    await postAnswer(sessionId, sessionToken, "q_dob", "1990-05-04");

    // 3. The multiChoice counterpart. `[]` reports the empty error ALONE - not
    //    the question's own minSelected:1, which would read as "select more"
    //    when the truth is "that was never a selection".
    const emptySelection = await postAnswer(
      sessionId,
      sessionToken,
      "q_preexisting_conditions",
      [],
    );
    expect(emptySelection.status).toBe(422);
    expect(((await emptySelection.json()) as ErrBody).error.details).toEqual({
      questionId: "q_preexisting_conditions",
      errors: [EMPTY_ERROR],
    });

    // 4. Whitespace-only text is a legal value, appended and echoed as typed; presence is
    //    pinned in the kernel tests. The optional longText is used because the required text
    //    question's pattern rejects whitespace first.
    await postAnswer(sessionId, sessionToken, "q_preexisting_conditions", ["opt_asthma"]);
    const blank = await postAnswer(sessionId, sessionToken, "q_medical_history", "   ");
    expect(blank.status).toBe(200);
    const blankBody = (await blank.json()) as StepBody;
    expect(blankBody.values.q_medical_history).toBe("   ");

    // 5. `HeldValues` is the canonical AnswerValue map, so this fails if the projection emits
    //    something outside the ledger's encodings.
    const parsed = HeldValues.safeParse(blankBody.values);
    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual(blankBody.values);
    // Every canonical encoding is accepted, the multiChoice array and the two
    // string-shaped types (date, singleChoice) that the untagged union folds
    // into its text member included.
    expect(
      HeldValues.safeParse({
        q_full_name: "Ada Lovelace",
        q_dob: "1990-05-04",
        q_preexisting_conditions: ["opt_asthma", "opt_diabetes"],
        q_coverage_level: "opt_gold",
        q_at_fault_accident: true,
        q_accident_count: 4,
      }).success,
    ).toBe(true);
    // `null` is not an AnswerValue: an unanswered or retracted question is an ABSENT key
    // (ADR-33).
    expect(HeldValues.safeParse({ q_medical_history: null }).success).toBe(false);

    // Only the real answers are on the ledger; both refusals wrote nothing, and
    // neither left a tombstone - a refusal is not a retraction.
    const ledger = (await answerLedger(testDb.db, sid)) as {
      questionId: string;
      value: unknown;
      retracted: boolean;
    }[];
    expect(ledger.map((row) => [row.questionId, row.value, row.retracted])).toEqual([
      ["q_full_name", "Ada Lovelace", false],
      ["q_dob", "1990-05-04", false],
      ["q_preexisting_conditions", ["opt_asthma"], false],
      ["q_medical_history", "   ", false],
    ]);
  });
});

// Two sessions for the whole block, on purpose: the fixed clock means every
// session create in this file counts against one rate-limit window, and the file
// already sits close to the default 20/hour.
describe("the served step carries the answers the server holds (issue #146)", () => {
  it("a resumed read, and every answer write, return the rendered step's stored answers", async () => {
    const { sessionId, sessionToken } = await startSession("auto");

    // Nothing answered yet: an empty map, never a missing field (the client seeds
    // its display state from it unconditionally).
    const fresh = (await (await getStep(sessionId, sessionToken)).json()) as StepBody;
    expect(fresh.values).toEqual({});

    // Each write returns the same map, so a branch reveal arrives with whatever
    // the newly-visible question already holds.
    const first = (await (
      await postAnswer(sessionId, sessionToken, "q_at_fault_accident", true)
    ).json()) as StepBody;
    expect(first.values).toEqual({ q_at_fault_accident: true });
    // The second answer completes the single-step flow, so this response draws no
    // step - and a response with no step carries no values either.
    const second = (await (
      await postAnswer(sessionId, sessionToken, "q_accident_count", 4)
    ).json()) as StepBody;
    expect(second.step).toBeNull();
    expect(second.values).toEqual({});

    // A cursor read - what a resumed page load and a Back/Continue perform - keeps
    // drawing the step (ADR-28's no-collapse path) and carries both answers in
    // their canonical encoding, so the step renders them.
    const resumed = (await (await getStepAt(sessionId, sessionToken, 0)).json()) as StepBody;
    expect(resumed.values).toEqual({ q_at_fault_accident: true, q_accident_count: 4 });
    // The compiled document is untouched by this: still the stored bytes (ADR-18).
    expect(resumed.step).toEqual(GOLDEN.documents[0]);
  });

  it("a retraction resumes as unanswered, and an answer the flow now hides is never disclosed", async () => {
    const { sessionId, sessionToken } = await startSession("auto");
    await postAnswer(sessionId, sessionToken, "q_at_fault_accident", true);
    await postAnswer(sessionId, sessionToken, "q_accident_count", 4);
    await postAnswer(sessionId, sessionToken, "q_accident_count", null);

    // `latestAnswers` drops the retracted row AFTER its DISTINCT ON pick, so the
    // read model already resolves the tombstone to unanswered; this pins that the
    // serving projection honours it rather than reviving the pre-retraction value.
    const retracted = (await (await getStep(sessionId, sessionToken)).json()) as StepBody;
    expect(retracted.values).toEqual({ q_at_fault_accident: true });
    expect("q_accident_count" in retracted.values).toBe(false);
    expect(retracted.flowState.missingRequired).toEqual(["q_accident_count"]);

    // q_accident_count is hidden while the ledger keeps its answer (R3); the values map follows
    // VISIBILITY, so a hidden answer never crosses the client boundary.
    await postAnswer(sessionId, sessionToken, "q_accident_count", 9);
    await postAnswer(sessionId, sessionToken, "q_at_fault_accident", false);
    const hidden = (await (await getStepAt(sessionId, sessionToken, 0)).json()) as StepBody;
    expect(hidden.flowState.visibleQuestions).toEqual(["q_at_fault_accident"]);
    expect(hidden.values).toEqual({ q_at_fault_accident: false });
    const held = await latestAnswers(testDb.db, SessionId.parse(sessionId));
    expect(Object.fromEntries(held)).toEqual({ q_at_fault_accident: false, q_accident_count: 9 });
  });
});

describe("explicit navigation cursor renders the requested step (ADR-28)", () => {
  it("?step renders that visible step even when the flow is complete (no collapse-on-answer)", async () => {
    const { sessionId, sessionToken } = await startSession("auto");

    // Answer the only required question false: q_accident_count stays hidden, so
    // the single step is complete and the derived cursor is null.
    const answered = await postAnswer(sessionId, sessionToken, "q_at_fault_accident", false);
    const ab = (await answered.json()) as StepBody;
    expect(ab.flowState.readyToSubmit).toBe(true);
    expect(ab.flowState.currentStep).toBeNull();

    // No cursor: legacy projection collapses to no step (currentStep null).
    const legacy = (await (await getStep(sessionId, sessionToken)).json()) as StepBody;
    expect(legacy.step).toBeNull();
    expect(legacy.progress.stepIndex).toBe(1); // == totalVisibleSteps when complete

    // Cursor at index 0: the step still renders (ADR-28 - a completed step never
    // collapses; the respondent can review and Submit). flowState stays the
    // authority: readyToSubmit true, currentStep null.
    const res = await getStepAt(sessionId, sessionToken, 0);
    expect(res.status).toBe(200);
    const body = (await res.json()) as StepBody;
    expect(body.step).toEqual(GOLDEN.documents[0]);
    expect(body.flowState.visibleQuestions).toEqual(["q_at_fault_accident"]);
    expect(body.flowState.readyToSubmit).toBe(true);
    expect(body.flowState.currentStep).toBeNull();
    expect(body.progress).toEqual({ stepIndex: 0, totalVisibleSteps: 1 });
  });

  it("?step clamps an out-of-range index to the last visible step", async () => {
    const { sessionId, sessionToken } = await startSession("auto");
    const res = await getStepAt(sessionId, sessionToken, 9);
    expect(res.status).toBe(200);
    const body = (await res.json()) as StepBody;
    // Only one visible step, so any index >= 0 clamps to it.
    expect(body.step).toEqual(GOLDEN.documents[0]);
    expect(body.progress).toEqual({ stepIndex: 0, totalVisibleSteps: 1 });
  });

  it("POST answer with ?step keeps rendering the cursor step while a branch reveals within it (guards M)", async () => {
    const { sessionId, sessionToken } = await startSession("auto");
    // Answer q_at_fault_accident = true carrying the cursor: the follow-up
    // becomes visible *within the same step*, and the response still renders that
    // cursor step (index 0) rather than advancing away from it.
    const answered = await app.request(`/sessions/${sessionId}/answers?step=0`, {
      method: "post",
      headers: {
        "content-type": "application/json",
        "x-qcms-internal-token": internalToken,
        authorization: `Bearer ${sessionToken}`,
      },
      body: JSON.stringify({ questionId: "q_at_fault_accident", value: true }),
    });
    expect(answered.status).toBe(200);
    const body = (await answered.json()) as StepBody;
    expect(body.step).toEqual(GOLDEN.documents[0]);
    expect(body.progress.stepIndex).toBe(0);
    expect(body.flowState.visibleQuestions).toEqual(["q_at_fault_accident", "q_accident_count"]);
    expect(body.flowState.missingRequired).toEqual(["q_accident_count"]);
    expect(body.flowState.readyToSubmit).toBe(false);
  });
});

describe("typed rejects (exit criterion 3)", () => {
  it("invalid value → 422 with the kernel's error codes", async () => {
    const { sessionId, sessionToken } = await startSession("auto");
    await postAnswer(sessionId, sessionToken, "q_at_fault_accident", true);
    const res = await postAnswer(sessionId, sessionToken, "q_accident_count", -1); // below min 0
    expect(res.status).toBe(422);
    const body = (await res.json()) as ErrBody;
    expect(body.error.code).toBe("INVALID_ANSWER");
    const details = body.error.details as { errors: { code: string }[] };
    expect(details.errors.map((e) => e.code)).toContain("VALUE_BELOW_MIN");
  });

  /**
   * Author validation messages are presentation payload (ADR-32): the API keeps emitting the
   * kernel's `{ code, constraint, message }` triples. Asserted as BYTES, via `arrayBuffer`.
   */
  it("048: the 422 body is byte-identical for content carrying no author messages", async () => {
    const { sessionId, sessionToken } = await startSession("auto");
    await postAnswer(sessionId, sessionToken, "q_at_fault_accident", true);
    const res = await postAnswer(sessionId, sessionToken, "q_accident_count", -1);
    expect(res.status).toBe(422);
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(new TextDecoder().decode(bytes)).toBe(
      '{"error":{"code":"INVALID_ANSWER","message":"The answer failed validation",' +
        '"details":{"questionId":"q_accident_count","errors":[' +
        '{"code":"VALUE_BELOW_MIN","constraint":"min","message":"Answer must be at least 0"}' +
        "]}}}",
    );
  });

  it("answering a hidden question → 409 QUESTION_NOT_VISIBLE", async () => {
    const { sessionId, sessionToken } = await startSession("auto");
    // q_accident_count is hidden until q_at_fault_accident = true.
    const res = await postAnswer(sessionId, sessionToken, "q_accident_count", 5);
    expect(res.status).toBe(409);
    expect(((await res.json()) as ErrBody).error.code).toBe("QUESTION_NOT_VISIBLE");
  });

  it("answering a question not in the form → 404 UNKNOWN_QUESTION", async () => {
    const { sessionId, sessionToken } = await startSession("auto");
    const res = await postAnswer(sessionId, sessionToken, "q_not_in_form", "x");
    expect(res.status).toBe(404);
    expect(((await res.json()) as ErrBody).error.code).toBe("UNKNOWN_QUESTION");
  });

  it("a submitted session is rejected on both endpoints (SESSION_SUBMITTED)", async () => {
    const { sessionId, sessionToken } = await startSession("auto");
    await markSubmitted(testDb.db, SessionId.parse(sessionId));

    const stepRes = await getStep(sessionId, sessionToken);
    expect(stepRes.status).toBe(409);
    expect(((await stepRes.json()) as ErrBody).error.code).toBe("SESSION_SUBMITTED");

    const answerRes = await postAnswer(sessionId, sessionToken, "q_at_fault_accident", true);
    expect(answerRes.status).toBe(409);
    expect(((await answerRes.json()) as ErrBody).error.code).toBe("SESSION_SUBMITTED");
  });

  it("an expired session is rejected with a valid token (SESSION_EXPIRED)", async () => {
    // Valid (future-expiry) token binding a session row whose expiry is past -
    // so the token verifies but the session is expired-by-time.
    const sessionId = SessionId.parse("ses_expired00000000");
    await createSession(testDb.db, {
      environment: DEFAULT_TEST_ENVIRONMENT,
      sessionId,
      formId: FormId.parse("frm_auto_quote"),
      formVersion: 1,
      accessMode: "anonymous",
      expiresAt: new Date(NOW.getTime() - 1000),
    });
    const [signingKey] = await importSessionKeys(deps.config);
    if (signingKey === undefined) throw new Error("no session signing key in test config");
    const token = await mintSessionToken(sessionId, new Date(NOW.getTime() + TTL_MS), signingKey);

    const res = await getStep(sessionId, token);
    expect(res.status).toBe(409);
    expect(((await res.json()) as ErrBody).error.code).toBe("SESSION_EXPIRED");
  });

  it("get-step without a session token → 401", async () => {
    const { sessionId } = await startSession("auto");
    const res = await getStep(sessionId);
    expect(res.status).toBe(401);
  });
});

describe("the stored semanticsVersion gates serving and answering (ADR-16)", () => {
  beforeAll(async () => {
    // The pinned library questions are already seeded by the first suite.
    // Same definition and same compiled document as the happy-path form; only
    // the stored stamp differs, so the stamp is the only thing under test.
    await seedForm(
      "frm_alien_semantics",
      "alien-semantics",
      GOLDEN as unknown as VersionInput["compiled"],
      "999", // a semantics version this evaluator does not implement
    );
    await seedForm(
      "frm_bad_semantics",
      "bad-semantics",
      GOLDEN as unknown as VersionInput["compiled"],
      "not-a-number", // a corrupt stamp: `Number()` would have made it NaN
    );
  });

  /**
   * A pinned session on `formId`, created and signed directly to spare the per-IP
   * rate-limit window (the frozen clock shares one across the file).
   */
  async function sessionOn(
    formId: string,
    id: string,
  ): Promise<{ sessionId: string; sessionToken: string }> {
    const sessionId = SessionId.parse(id);
    const expiresAt = new Date(NOW.getTime() + TTL_MS);
    await createSession(testDb.db, {
      environment: DEFAULT_TEST_ENVIRONMENT,
      sessionId,
      formId: FormId.parse(formId),
      formVersion: 1,
      accessMode: "anonymous",
      expiresAt,
    });
    const [signingKey] = await importSessionKeys(deps.config);
    if (signingKey === undefined) throw new Error("no session signing key in test config");
    return { sessionId, sessionToken: await mintSessionToken(sessionId, expiresAt, signingKey) };
  }

  it("get-step refuses a snapshot recorded under superseded semantics (UNSUPPORTED_SEMANTICS_VERSION)", async () => {
    const { sessionId, sessionToken } = await sessionOn("frm_alien_semantics", "ses_alien_step");
    const res = await getStep(sessionId, sessionToken);
    expect(res.status).toBe(409);
    expect(((await res.json()) as ErrBody).error.code).toBe("UNSUPPORTED_SEMANTICS_VERSION");
  });

  it("post-answer refuses it too, so no answer is branched under the wrong semantics", async () => {
    const { sessionId, sessionToken } = await sessionOn("frm_alien_semantics", "ses_alien_answer");
    const res = await postAnswer(sessionId, sessionToken, "q_at_fault_accident", true);
    expect(res.status).toBe(409);
    expect(((await res.json()) as ErrBody).error.code).toBe("UNSUPPORTED_SEMANTICS_VERSION");

    // The refusal happens before the append: the ledger stays empty.
    const ledger = await answerLedger(testDb.db, SessionId.parse(sessionId));
    expect(ledger).toHaveLength(0);
  });

  it("a stamp that is not a number is refused, never coerced to NaN and mismatched silently", async () => {
    const { sessionId, sessionToken } = await sessionOn("frm_bad_semantics", "ses_bad_stamp");

    const stepRes = await getStep(sessionId, sessionToken);
    expect(stepRes.status).toBe(409);
    expect(((await stepRes.json()) as ErrBody).error.code).toBe("UNSUPPORTED_SEMANTICS_VERSION");

    const answerRes = await postAnswer(sessionId, sessionToken, "q_at_fault_accident", true);
    expect(answerRes.status).toBe(409);
    expect(((await answerRes.json()) as ErrBody).error.code).toBe("UNSUPPORTED_SEMANTICS_VERSION");
  });

  it("the matching stamp still serves: the gate does not touch the happy path", async () => {
    const { sessionId, sessionToken } = await sessionOn("frm_auto_quote", "ses_good_stamp");
    const res = await getStep(sessionId, sessionToken);
    expect(res.status).toBe(200);
    const body = (await res.json()) as StepBody;
    expect(body.flowState.visibleQuestions).toEqual(["q_at_fault_accident"]);
  });
});

describe("concurrent answers are serialized by the advisory lock (exit criterion 4)", () => {
  it("two simultaneous answers to one session both land; ledger order is well-formed", async () => {
    const { sessionId, sessionToken } = await startSession("auto");
    await postAnswer(sessionId, sessionToken, "q_at_fault_accident", true); // reveal q_accident_count

    // Two concurrent revisions of q_accident_count; the per-session advisory lock
    // serializes the transactions so both commit fully (no lost update).
    const [a, b] = await Promise.all([
      postAnswer(sessionId, sessionToken, "q_accident_count", 10),
      postAnswer(sessionId, sessionToken, "q_accident_count", 20),
    ]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);

    const ledger = (await answerLedger(testDb.db, SessionId.parse(sessionId))) as {
      questionId: string;
    }[];
    // q_at_fault_accident first, then both q_accident_count rows landed (append-only order).
    expect(ledger.map((row) => row.questionId)).toEqual([
      "q_at_fault_accident",
      "q_accident_count",
      "q_accident_count",
    ]);
    const latest = await latestAnswers(testDb.db, SessionId.parse(sessionId));
    expect([10, 20]).toContain(latest.get(QuestionId.parse("q_accident_count")));
  });
});

interface RailBody extends StepBody {
  steps: {
    stepId: string;
    label: string;
    state: string;
    cursor: number | null;
  }[];
  progressMode: string;
}

const RAIL_DEF = {
  formId: "frm_rail",
  defaultLocale: "en",
  title: { en: "Rail" },
  steps: [
    {
      stepId: "stp_history",
      title: { en: "Driving history" },
      items: [{ questionId: "q_at_fault_accident", version: 2 }],
    },
    {
      stepId: "stp_count",
      title: { en: "Accidents" },
      items: [{ questionId: "q_accident_count", version: 1 }],
    },
    {
      stepId: "stp_name",
      title: { en: "About you" },
      items: [{ questionId: "q_rail_name", version: 1 }],
    },
  ],
  rules: [
    {
      ruleId: "rul_accident_followup",
      when: { op: "equals", questionId: "q_at_fault_accident", value: true },
      show: ["q_accident_count"],
    },
  ],
} as unknown as VersionInput["definition"];

function railAppearance(): Appearance {
  const derived = deriveAppearance({ primary: "#2456c6" });
  return {
    palettes: derived.palettes,
    logo: null,
    face: derived.face,
    corners: "subtle",
    density: "comfortable",
    textSize: 16,
    progress: "side-rail",
    pageTint: derived.pageTint,
  };
}

async function railAt(id: string, token: string, index?: number): Promise<RailBody> {
  const res = index === undefined ? await getStep(id, token) : await getStepAt(id, token, index);
  expect(res.status).toBe(200);
  return (await res.json()) as RailBody;
}

const states = (body: RailBody): [string, string, number | null][] =>
  body.steps.map((step) => [step.stepId, step.state, step.cursor]);

describe("the step rail and the cursor's back-jump (ADR-28, Q8)", () => {
  beforeAll(async () => {
    await createQuestion(testDb.db, {
      workspaceId: SEED_WORKSPACE_ID,
      questionId: QuestionId.parse("q_rail_name"),
      slug: "rail-name",
    });
    await createQuestionVersion(testDb.db, {
      questionId: QuestionId.parse("q_rail_name"),
      definition: QuestionDefinition.parse({
        type: "shortText",
        questionId: "q_rail_name",
        label: { en: "Your name" },
        required: true,
      }),
    });
    const formId = FormId.parse("frm_rail");
    await createForm(testDb.db, {
      workspaceId: SEED_WORKSPACE_ID,
      formId,
      slug: "rail",
      defaultLocale: "en",
    });
    const documents = RAIL_DEF.steps.map((step) => ({
      stepId: step.stepId,
      root: { type: "Text", props: { as: "h1" }, children: step.stepId },
    }));
    const version = await insertFormVersion(testDb.db, {
      formId,
      definition: RAIL_DEF,
      appearance: railAppearance(),
      compiled: { documents } as unknown as VersionInput["compiled"],
      compilerVersion: GOLDEN.compilerVersion,
      a2uiSpecVersion: GOLDEN.a2uiSpecVersion,
      semanticsVersion: "1",
    });
    await insertFormRelease(testDb.db, {
      formId,
      environment: DEFAULT_TEST_ENVIRONMENT,
      version: version.version,
      releasedBy: "usr_fixture",
    });
  });

  it("lists every step in the version's order, a rule-hidden one as notNeeded", async () => {
    const { sessionId, sessionToken } = await startSession("rail", "198.51.100.1");
    const body = await railAt(sessionId, sessionToken);
    expect(body.progressMode).toBe("side-rail");
    expect(body.steps.map((step) => [step.stepId, step.label])).toEqual([
      ["stp_history", "Driving history"],
      ["stp_count", "Accidents"],
      ["stp_name", "About you"],
    ]);
    expect(states(body)).toEqual([
      ["stp_history", "current", null],
      ["stp_count", "notNeeded", null],
      ["stp_name", "ahead", null],
    ]);
    expect(
      body.steps.filter((step) => Object.hasOwn(step, "questions")),
      "the rail carries steps, with no question labels",
    ).toEqual([]);
  });

  it("refuses a forward jump, serving the first incomplete step instead", async () => {
    const { sessionId, sessionToken } = await startSession("rail", "198.51.100.2");
    const fresh = await railAt(sessionId, sessionToken, 1);
    expect(fresh.step?.stepId).toBe("stp_history");
    expect(fresh.progress.stepIndex).toBe(0);

    await postAnswer(sessionId, sessionToken, "q_at_fault_accident", true);
    const skipped = await railAt(sessionId, sessionToken, 2);
    expect(skipped.step?.stepId).toBe("stp_count");
    expect(skipped.progress.stepIndex).toBe(1);
    expect(skipped.flowState.visibleQuestions).toEqual(["q_accident_count"]);

    const next = await railAt(sessionId, sessionToken, 1);
    expect(next.step?.stepId).toBe("stp_count");
  });

  it("accepts a back-jump to a completed step, and answering there turns a later step notNeeded", async () => {
    const { sessionId, sessionToken } = await startSession("rail", "198.51.100.3");
    await postAnswer(sessionId, sessionToken, "q_at_fault_accident", true);
    await postAnswer(sessionId, sessionToken, "q_accident_count", 2);

    const resumed = await railAt(sessionId, sessionToken);
    expect(resumed.step?.stepId).toBe("stp_name");
    expect(states(resumed)).toEqual([
      ["stp_history", "completed", 0],
      ["stp_count", "completed", 1],
      ["stp_name", "current", null],
    ]);

    const back = await railAt(sessionId, sessionToken, 0);
    expect(back.step?.stepId).toBe("stp_history");
    expect(states(back)).toEqual([
      ["stp_history", "current", null],
      ["stp_count", "completed", 1],
      ["stp_name", "ahead", null],
    ]);

    const changed = await app.request(`/sessions/${sessionId}/answers?step=0`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-qcms-internal-token": internalToken,
        authorization: `Bearer ${sessionToken}`,
      },
      body: JSON.stringify({ questionId: "q_at_fault_accident", value: false }),
    });
    expect(changed.status).toBe(200);
    const body = (await changed.json()) as RailBody;
    expect(body.step?.stepId).toBe("stp_history");
    expect(states(body)).toEqual([
      ["stp_history", "current", null],
      ["stp_count", "notNeeded", null],
      ["stp_name", "ahead", null],
    ]);
    expect(body.progress.totalVisibleSteps).toBe(2);
  });

  it("defaults to the top indicator where the pinned version carries no appearance", async () => {
    const { sessionId, sessionToken } = await startSession("auto", "198.51.100.4");
    const body = await railAt(sessionId, sessionToken);
    expect(body.progressMode).toBe("top-indicator");
    expect(states(body)).toEqual([["stp_history", "current", null]]);
  });
});

// The whole point of `requiredTrue` is what the ledger may hold, so the assertion is here
// and not only in the kernel: `true`, a tombstone, or nothing (ADR-36).
describe("a consent question records agreement or nothing, never a refusal", () => {
  beforeAll(async () => {
    for (const [questionId, slug] of [
      ["q_consent_terms", "consent-terms"],
      ["q_consent_privacy", "consent-privacy"],
      ["q_consent_marketing", "consent-marketing"],
    ] as const) {
      await createQuestion(testDb.db, {
        workspaceId: SEED_WORKSPACE_ID,
        questionId: QuestionId.parse(questionId),
        slug,
      });
      await createQuestionVersion(testDb.db, {
        questionId: QuestionId.parse(questionId),
        definition: readFixture(
          "packages",
          "a2ui-compiler",
          "fixtures",
          "corpus",
          "questions",
          `${questionId.replaceAll("_", "-")}.json`,
        ) as Parameters<typeof createQuestionVersion>[1]["definition"],
      });
    }
    const formId = FormId.parse("frm_consent");
    await createForm(testDb.db, {
      workspaceId: SEED_WORKSPACE_ID,
      formId,
      slug: "consent",
      defaultLocale: "en",
    });
    const version = await insertFormVersion(testDb.db, {
      formId,
      definition: CONSENT_DEF,
      appearance: null,
      compiled: CONSENT_GOLDEN as unknown as VersionInput["compiled"],
      compilerVersion: CONSENT_GOLDEN.compilerVersion,
      a2uiSpecVersion: CONSENT_GOLDEN.a2uiSpecVersion,
      semanticsVersion: "1",
    });
    await insertFormRelease(testDb.db, {
      formId,
      environment: DEFAULT_TEST_ENVIRONMENT,
      version: version.version,
      releasedBy: "usr_fixture",
    });
  }, CONTAINER_BOOT_TIMEOUT_MS);

  it("refuses false with MUST_BE_TRUE and appends nothing", async () => {
    const { sessionId, sessionToken } = await startSession("consent", "198.51.100.20");
    const sid = SessionId.parse(sessionId);

    const res = await postAnswer(sessionId, sessionToken, "q_consent_terms", false);
    expect(res.status).toBe(422);
    const body = (await res.json()) as ErrBody;
    expect(body.error.code).toBe("INVALID_ANSWER");
    const details = body.error.details as {
      errors: { code: string; constraint: string; message: string }[];
    };
    expect(details.errors).toEqual([
      {
        code: "MUST_BE_TRUE",
        constraint: "requiredTrue",
        // The kernel's wording. The author's own is carried by the compiled document and
        // substituted where the question renders, as for every other constraint.
        message: "You must agree to continue.",
      },
    ]);
    expect((await answerLedger(testDb.db, sid)) as unknown[]).toEqual([]);
  });

  it("accepts true, and a retraction over it leaves a tombstone and no false", async () => {
    const { sessionId, sessionToken } = await startSession("consent", "198.51.100.21");
    const sid = SessionId.parse(sessionId);

    expect((await postAnswer(sessionId, sessionToken, "q_consent_terms", true)).status).toBe(200);
    expect((await postAnswer(sessionId, sessionToken, "q_consent_terms", null)).status).toBe(200);

    const ledger = (await answerLedger(testDb.db, sid)) as {
      questionId: string;
      value: unknown;
      retracted: boolean;
    }[];
    expect(ledger.map((row) => [row.questionId, row.value, row.retracted])).toEqual([
      ["q_consent_terms", true, false],
      ["q_consent_terms", null, true],
    ]);
    expect(ledger.some((row) => row.value === false)).toBe(false);
    const latest = await latestAnswers(testDb.db, sid);
    expect(latest.has(QuestionId.parse("q_consent_terms"))).toBe(false);
  });

  it("leaves the question missing until it is agreed to", async () => {
    const { sessionId, sessionToken } = await startSession("consent", "198.51.100.22");
    const refused = await postAnswer(sessionId, sessionToken, "q_consent_privacy", false);
    expect(refused.status).toBe(422);

    const agreed = await postAnswer(sessionId, sessionToken, "q_consent_privacy", true);
    const body = (await agreed.json()) as StepBody;
    expect(body.flowState.missingRequired).toEqual(["q_consent_terms", "q_consent_marketing"]);
    expect(body.flowState.readyToSubmit).toBe(false);
  });

  it("still records false for an ordinary yes-or-no question on the same step", async () => {
    const { sessionId, sessionToken } = await startSession("consent", "198.51.100.23");
    const sid = SessionId.parse(sessionId);

    expect((await postAnswer(sessionId, sessionToken, "q_consent_marketing", false)).status).toBe(
      200,
    );
    expect((await latestAnswers(testDb.db, sid)).get(QuestionId.parse("q_consent_marketing"))).toBe(
      false,
    );
  });
});
