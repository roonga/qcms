import {
  type FormDefinition,
  FormId,
  GroupId,
  InstanceId,
  parseFormDefinition,
  QuestionId,
  SessionId,
} from "@roonga/qcms-core";
import type { AnswerValue, LockedSubmission } from "@roonga/qcms-core";
import type { CompiledForm } from "@roonga/qcms-a2ui-compiler";
import {
  SEED_WORKSPACE_ID,
  addAccessGroupHolder,
  authSession,
  createAccessGroup,
  insertWorkspace,
  countAccessAuditByKind,
  disableAccount,
  listAccountHoldings,
  markAccountClaimed,
  reactivateAccount,
  reconfirmHold,
  revokeAccountSessions,
  suspendResponseMemberships,
  unclaimAccount,
  listAccessAudit,
  addInstances,
  createForm,
  createSession,
  insertFormVersion,
  insertSubmission,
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
import type { Deps } from "../../../deps.js";
import { FLAG_REASONS, FlagReason } from "../flag-reasons.js";
import { registerGrantCheck } from "../../membership/middleware.js";
import { ADMIN_SESSION_HEADER, registerAdminAuth } from "../../../middleware/admin-auth.js";
import {
  REQUEST_ENVIRONMENT_HEADER,
  registerRequestEnvironment,
} from "../../../middleware/request-environment.js";
import {
  disableSeededAccount,
  fixedClock,
  internalTokenFor,
  makeDeps,
  seedAdminSession,
  seedGrants,
  validEnv,
} from "../../../test-support.js";
import { registerAdminResponses } from "./route.js";

const ADMIN_ONLY = { public: false, internal: false, admin: true } as const;

let testDb: TestDb;
let deps: Deps;
let app: ReturnType<typeof createApp>;
let internalToken: string;
let adminSessionToken: string;

beforeAll(async () => {
  testDb = await startTestDb();
  deps = makeDeps({ db: testDb.db, env: validEnv() });
  app = createApp(deps, ADMIN_ONLY, {
    groups: { admin: [registerAdminAuth, registerGrantCheck, registerAdminResponses] },
  });
  internalToken = internalTokenFor(deps.config);
  adminSessionToken = (await seedAdminSession(testDb.db)).token;
}, CONTAINER_BOOT_TIMEOUT_MS);

afterAll(async () => {
  await testDb?.teardown();
}, CONTAINER_BOOT_TIMEOUT_MS);

function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    "content-type": "application/json",
    "x-qcms-internal-token": internalToken,
    [ADMIN_SESSION_HEADER]: adminSessionToken,
    ...extra,
  };
}
async function get(path: string): Promise<Response> {
  return app.request(`/admin${path}`, { headers: authHeaders() });
}
async function post(path: string, body?: unknown): Promise<Response> {
  return app.request(`/admin${path}`, {
    method: "POST",
    headers: authHeaders(),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

const emptyCompiled = {} as unknown as CompiledForm;

function formDefinition(formId: string, steps: [string, string[]][]): FormDefinition {
  const raw = {
    formId,
    defaultLocale: "en",
    title: { en: "A form" },
    steps: steps.map(([stepId, ids]) => ({
      stepId,
      title: { en: stepId },
      items: ids.map((questionId) => ({ questionId, version: 1 })),
    })),
    rules: [],
  };
  const parsed = parseFormDefinition(raw);
  if (!parsed.ok) throw new Error(`fixture form ${formId} did not parse`);
  return parsed.value;
}

async function seedForm(formId: string, steps: [string, string[]][]): Promise<FormId> {
  const id = FormId.parse(formId);
  await createForm(testDb.db, {
    workspaceId: SEED_WORKSPACE_ID,
    formId: id,
    slug: formId.replace(/_/g, "-"),
    defaultLocale: "en",
  });
  await insertFormVersion(testDb.db, {
    formId: id,
    definition: formDefinition(formId, steps),
    appearance: null,
    compiled: emptyCompiled,
    compilerVersion: "1.0.0",
    a2uiSpecVersion: "1.0.0",
    semanticsVersion: "1",
  });
  return id;
}

function lockedSubmission(
  entries: ReadonlyArray<{ questionId: string; value: AnswerValue }>,
): LockedSubmission {
  return {
    answers: entries.map((e) => ({ questionId: QuestionId.parse(e.questionId), value: e.value })),
    // `reporting.responses` reads `visible` for the live instance list.
    flowState: {
      visible: entries.map((e) => ({ stepId: "stp_a", questionId: e.questionId })),
    },
    contentHash: "0".repeat(64),
  } as unknown as LockedSubmission;
}

async function seedSubmitted(opts: {
  formId: FormId;
  sessionId: string;
  entries: ReadonlyArray<{ questionId: string; value: AnswerValue }>;
  submittedAt: Date;
  contentHash?: string;
  flaggedReason?: string;
  formVersion?: number;
}): Promise<SessionId> {
  const sessionId = SessionId.parse(opts.sessionId);
  await createSession(testDb.db, {
    environment: DEFAULT_TEST_ENVIRONMENT,
    sessionId,
    formId: opts.formId,
    formVersion: opts.formVersion ?? 1,
    accessMode: "anonymous",
    expiresAt: new Date(Date.now() + 86_400_000),
  });
  await markSubmitted(testDb.db, sessionId);
  await insertSubmission(testDb.db, {
    sessionId,
    contentHash: opts.contentHash ?? "0".repeat(64),
    lockedAnswers: lockedSubmission(opts.entries),
    submittedAt: opts.submittedAt,
    ...(opts.flaggedReason !== undefined ? { flaggedReason: opts.flaggedReason } : {}),
  });
  return sessionId;
}

interface ListBody {
  responses: Array<{
    sessionId: string;
    formVersion: number;
    flaggedReason: string | null;
    answers: Record<string, unknown>;
  }>;
  formVersions: number[];
  page: number;
  pageSize: number;
  total: number;
}

describe("list, detail, and filters (exit criterion 1)", () => {
  it("lists submitted responses, filters, and exposes flagged reason", async () => {
    const formId = await seedForm("frm_list_api", [
      ["stp_a", ["q_name"]],
      ["stp_b", ["q_pick"]],
    ]);
    await seedSubmitted({
      formId,
      sessionId: "ses_api_clean",
      entries: [{ questionId: "q_name", value: "Ada" }],
      submittedAt: new Date("2026-02-01T00:00:00.000Z"),
    });
    await seedSubmitted({
      formId,
      sessionId: "ses_api_flagged",
      entries: [{ questionId: "q_name", value: "Bad Actor" }],
      submittedAt: new Date("2026-02-10T00:00:00.000Z"),
      flaggedReason: FlagReason.HONEYPOT,
    });

    const all = (await (await get("/forms/frm_list_api/responses")).json()) as ListBody;
    expect(all.total).toBe(2);
    expect(all.page).toBe(1);
    expect(all.responses.map((r) => r.sessionId)).toEqual(["ses_api_flagged", "ses_api_clean"]);

    const flagged = (await (
      await get("/forms/frm_list_api/responses?flagged=true")
    ).json()) as ListBody;
    expect(flagged.responses.map((r) => r.sessionId)).toEqual(["ses_api_flagged"]);
    expect(flagged.responses[0]!.flaggedReason).toBe("HONEYPOT");

    const windowed = (await (
      await get("/forms/frm_list_api/responses?from=2026-02-05T00:00:00.000Z")
    ).json()) as ListBody;
    expect(windowed.responses.map((r) => r.sessionId)).toEqual(["ses_api_flagged"]);
  });

  it("reports every version this form's responses carry, whatever the filters narrow to", async () => {
    // The export dialog's version list for a caller who cannot read the form definition:
    // it comes off this route, so it describes the whole form and not the page.
    const formId = await seedForm("frm_versions_api", [["stp_a", ["q_name"]]]);
    await insertFormVersion(testDb.db, {
      formId,
      definition: formDefinition("frm_versions_api", [["stp_a", ["q_name"]]]),
      appearance: null,
      compiled: emptyCompiled,
      compilerVersion: "1.0.0",
      a2uiSpecVersion: "1.0.0",
      semanticsVersion: "1",
    });
    await seedSubmitted({
      formId,
      sessionId: "ses_versions_v1",
      entries: [{ questionId: "q_name", value: "Ada" }],
      submittedAt: new Date("2026-03-01T00:00:00.000Z"),
    });
    await seedSubmitted({
      formId,
      sessionId: "ses_versions_v2",
      entries: [{ questionId: "q_name", value: "Grace" }],
      submittedAt: new Date("2026-03-02T00:00:00.000Z"),
      formVersion: 2,
    });

    const all = (await (await get("/forms/frm_versions_api/responses")).json()) as ListBody;
    expect(all.formVersions).toEqual([2, 1]);

    const narrowed = (await (
      await get("/forms/frm_versions_api/responses?version=1")
    ).json()) as ListBody;
    expect(narrowed.responses.map((r) => r.sessionId)).toEqual(["ses_versions_v1"]);
    expect(narrowed.formVersions).toEqual([2, 1]);
  });

  it("reports no version for a form nothing has been submitted to", async () => {
    await seedForm("frm_no_versions_api", [["stp_a", ["q_name"]]]);

    const empty = (await (await get("/forms/frm_no_versions_api/responses")).json()) as ListBody;
    expect(empty.formVersions).toEqual([]);
  });

  it("surfaces every enumerated flag reason in the listing (task 026)", async () => {
    const formId = await seedForm("frm_reasons_api", [["stp_a", ["q_name"]]]);
    let i = 0;
    for (const reason of FLAG_REASONS) {
      await seedSubmitted({
        formId,
        sessionId: `ses_reason_${reason.toLowerCase()}`,
        entries: [{ questionId: "q_name", value: "x" }],
        submittedAt: new Date(`2026-03-0${String(++i)}T00:00:00.000Z`),
        flaggedReason: reason,
      });
    }
    const flagged = (await (
      await get("/forms/frm_reasons_api/responses?flagged=true")
    ).json()) as ListBody;
    const reasons = new Set(flagged.responses.map((r) => r.flaggedReason));
    expect(reasons).toEqual(
      new Set([FlagReason.HONEYPOT, FlagReason.MIN_TIME, FlagReason.RATE_ANOMALY]),
    );
  });

  it("returns full detail with the answer ledger and content hash", async () => {
    const formId = await seedForm("frm_detail_api", [["stp_a", ["q_name"]]]);
    const sessionId = await seedSubmitted({
      formId,
      sessionId: "ses_detail_api",
      entries: [{ questionId: "q_name", value: "Grace" }],
      submittedAt: new Date("2026-03-01T00:00:00.000Z"),
      contentHash: "f".repeat(64),
    });

    const res = await get(`/forms/frm_detail_api/responses/${sessionId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      sessionId: string;
      contentHash: string;
      answers: Record<string, unknown>;
      ledger: unknown[];
    };
    expect(body.contentHash).toBe("f".repeat(64));
    expect(body.answers).toEqual({ q_name: "Grace" });
    expect(Array.isArray(body.ledger)).toBe(true);
  });

  it("400s a malformed session id and 404s an unknown response", async () => {
    await seedForm("frm_404_api", [["stp_a", ["q_name"]]]);
    expect((await get("/forms/frm_404_api/responses/not-a-session")).status).toBe(400);
    expect((await get("/forms/frm_404_api/responses/ses_missing")).status).toBe(404);
  });
});

describe("CSV golden export + JSON round-trip (exit criterion 2)", () => {
  it("emits the byte-for-byte insurance CSV (BOM, quoting, multiChoice, column order)", async () => {
    const formId = await seedForm("frm_insurance", [
      ["stp_applicant", ["q_full_name", "q_age"]],
      ["stp_history", ["q_at_fault_accident", "q_coverage", "q_conditions"]],
    ]);
    const submittedAt = new Date("2026-03-15T09:00:00.000Z");
    await seedSubmitted({
      formId,
      sessionId: "ses_ins_001",
      submittedAt,
      entries: [
        { questionId: "q_full_name", value: "Doe, Jane" },
        { questionId: "q_age", value: 34 },
        { questionId: "q_at_fault_accident", value: false },
        { questionId: "q_coverage", value: "opt_gold" },
        {
          questionId: "q_conditions",
          value: ["opt_diabetes", "opt_asthma"] as unknown as AnswerValue,
        },
      ],
    });
    await seedSubmitted({
      formId,
      sessionId: "ses_ins_002",
      submittedAt,
      entries: [
        { questionId: "q_full_name", value: "Ada" },
        { questionId: "q_age", value: 29 },
        { questionId: "q_at_fault_accident", value: true },
        { questionId: "q_coverage", value: "opt_silver" },
      ],
    });

    const res = await get("/forms/frm_insurance/export?format=csv&version=1");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");

    // `Response.text()` strips a leading BOM, so decode with `ignoreBOM` to keep it.
    const bytes = new Uint8Array(await res.arrayBuffer());
    const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
    const expected =
      "﻿" +
      "session_id,form_version,submitted_at,access_mode,q_full_name,q_age,q_at_fault_accident,q_coverage,q_conditions\r\n" +
      'ses_ins_001,1,2026-03-15T09:00:00.000Z,anonymous,"Doe, Jane",34,false,opt_gold,opt_diabetes;opt_asthma\r\n' +
      "ses_ins_002,1,2026-03-15T09:00:00.000Z,anonymous,Ada,29,true,opt_silver,\r\n";
    expect(text).toBe(expected);
    expect([bytes[0], bytes[1], bytes[2]]).toEqual([0xef, 0xbb, 0xbf]);
  });

  it("defuses a respondent answer a spreadsheet would execute on open (issue #470)", async () => {
    // Fixture text is deliberately inert rather than a working payload.
    const formId = await seedForm("frm_formula_guard", [
      ["stp_a", ["q_note", "q_score", "q_balance"]],
    ]);
    await seedSubmitted({
      formId,
      sessionId: "ses_formula_001",
      submittedAt: new Date("2026-03-15T09:00:00.000Z"),
      entries: [
        { questionId: "q_note", value: "=FIXTURE_PAYLOAD" },
        { questionId: "q_score", value: "@FIXTURE_PAYLOAD" },
        { questionId: "q_balance", value: -5 },
      ],
    });

    const res = await get("/forms/frm_formula_guard/export?format=csv&version=1");
    expect(res.status).toBe(200);
    const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(
      new Uint8Array(await res.arrayBuffer()),
    );

    expect(text).toContain(",'=FIXTURE_PAYLOAD,'@FIXTURE_PAYLOAD,-5\r\n");
    // The naive split is sound here only because this fixture quotes nothing.
    const cells = text
      .replace(/^\uFEFF/, "")
      .split("\r\n")
      .filter((line) => line.length > 0)
      .flatMap((line) => line.split(","));
    expect(cells.length).toBeGreaterThan(0);
    for (const cell of cells) {
      if (/^-?\d+(?:\.\d+)?$/.test(cell)) continue;
      expect(/^[=+\-@\t\r]/.test(cell)).toBe(false);
    }
  });

  it("requires a version for CSV and 404s an unknown version", async () => {
    await seedForm("frm_csv_guard", [["stp_a", ["q_name"]]]);
    expect((await get("/forms/frm_csv_guard/export?format=csv")).status).toBe(400);
    expect((await get("/forms/frm_csv_guard/export?format=csv&version=9")).status).toBe(404);
  });

  it("400s a version filter above int4 rather than 500ing on the driver (#645)", async () => {
    // 2_147_483_648: one past the `form_versions.version` column's int4 ceiling.
    await seedForm("frm_version_range", [["stp_a", ["q_name"]]]);

    const exported = await get("/forms/frm_version_range/export?format=csv&version=2147483648");
    expect(exported.status).toBe(400);
    expect(((await exported.json()) as { error: { code: string } }).error.code).toBe(
      "INVALID_QUERY",
    );

    const listed = await get("/forms/frm_version_range/responses?version=2147483648");
    expect(listed.status).toBe(400);
    expect(((await listed.json()) as { error: { code: string } }).error.code).toBe("INVALID_QUERY");

    expect(
      (await get("/forms/frm_version_range/export?format=csv&version=2147483647")).status,
    ).toBe(404);
  });

  it("JSON export round-trips canonical values as reporting rows", async () => {
    const formId = await seedForm("frm_json_api", [["stp_a", ["q_name", "q_pick"]]]);
    await seedSubmitted({
      formId,
      sessionId: "ses_json_1",
      submittedAt: new Date("2026-04-01T00:00:00.000Z"),
      entries: [
        { questionId: "q_name", value: "Ada" },
        { questionId: "q_pick", value: ["opt_a", "opt_b"] as unknown as AnswerValue },
      ],
    });

    const res = await get("/forms/frm_json_api/export?format=json");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
    const rows = (await res.json()) as Array<{
      sessionId: string;
      formId: string;
      formVersion: number;
      answers: Record<string, unknown>;
    }>;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.answers).toEqual({ q_name: "Ada", q_pick: ["opt_a", "opt_b"] });
    expect(rows[0]!.formId).toBe("frm_json_api");
  });
});

describe("large export streams without buffering the whole table (exit criterion 3)", () => {
  // 60 s: two 10k-row container inserts and a streamed read back, so the wall time
  // tracks host load rather than the behaviour under test.
  it("exports 10k responses in bounded chunks, no chunk near the document size", async () => {
    const formId = FormId.parse("frm_bulk");
    await seedForm("frm_bulk", [["stp_a", ["q_t"]]]);

    // `generate_series` rather than 30k helper calls: far faster to seed.
    await testDb.client.query(
      `insert into sessions (session_id, form_id, form_version, access_mode, environment, status, expires_at, created_at)
       select 'ses_bulk_' || lpad(g::text, 6, '0'), $1, 1, 'anonymous', 'prod', 'submitted', now() + interval '1 day', now()
       from generate_series(1, 10000) g`,
      [formId],
    );
    await testDb.client.query(
      `insert into submissions (session_id, content_hash, locked_answers, submitted_at)
       select 'ses_bulk_' || lpad(g::text, 6, '0'), repeat('0', 64),
              jsonb_build_object('answers',
                jsonb_build_array(jsonb_build_object('questionId', 'q_t', 'value', 'v' || g::text))),
              now()
       from generate_series(1, 10000) g`,
    );

    const res = await get("/forms/frm_bulk/export?format=csv&version=1");
    expect(res.status).toBe(200);

    const reader = res.body!.getReader();
    let chunks = 0;
    let totalBytes = 0;
    let maxChunkBytes = 0;
    let dataRows = 0;
    const decoder = new TextDecoder();
    let carry = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks += 1;
      totalBytes += value.byteLength;
      maxChunkBytes = Math.max(maxChunkBytes, value.byteLength);
      carry += decoder.decode(value, { stream: true });
      const lines = carry.split("\r\n");
      carry = lines.pop() ?? "";
      dataRows += lines.length;
    }
    carry += decoder.decode();
    if (carry.length > 0) dataRows += 1;

    expect(dataRows).toBe(10001);
    expect(chunks).toBeGreaterThan(1);
    expect(maxChunkBytes * 4).toBeLessThan(totalBytes);
  }, 60_000);
});

describe("a running export stops on a disable and on nothing else (criterion 67)", () => {
  /** Enough rows that every format pulls several pages, so a page follows the disable. */
  async function bulkSubmitted(formId: FormId, prefix: string, questionId: string): Promise<void> {
    await testDb.client.query(
      `insert into sessions (session_id, form_id, form_version, access_mode, environment, status, expires_at, created_at)
       select $2::text || lpad(g::text, 6, '0'), $1, 1, 'anonymous', 'prod', 'submitted', now() + interval '1 day', now()
       from generate_series(1, 2600) g`,
      [formId, prefix],
    );
    await testDb.client.query(
      `insert into submissions (session_id, content_hash, locked_answers, submitted_at)
       select $1::text || lpad(g::text, 6, '0'), repeat('0', 64),
              jsonb_build_object('answers',
                jsonb_build_array(jsonb_build_object('questionId', $2::text, 'value', 'v' || g::text))),
              now()
       from generate_series(1, 2600) g`,
      [prefix, questionId],
    );
  }

  /** Each case exports as its own account, so disabling one leaves the others alone. */
  async function stopsMidBody(path: string, label: string): Promise<void> {
    const exporter = await seedAdminSession(testDb.db, { label });
    const res = await app.request(`/admin${path}`, {
      headers: {
        "x-qcms-internal-token": internalToken,
        [ADMIN_SESSION_HEADER]: exporter.token,
      },
    });
    expect(res.status).toBe(200);

    const reader = res.body!.getReader();
    await reader.read();
    await disableSeededAccount(testDb.db, exporter.userId, new Date());

    let stopped = false;
    let completed = false;
    try {
      for (let read = 0; read < 40; read += 1) {
        const { done } = await reader.read();
        if (done) {
          completed = true;
          break;
        }
      }
    } catch {
      stopped = true;
    }
    expect(completed).toBe(false);
    expect(stopped).toBe(true);
  }

  beforeAll(async () => {
    await seedForm("frm_disable_export", [["stp_a", ["q_t"]]]);
    await bulkSubmitted(FormId.parse("frm_disable_export"), "ses_off_", "q_t");
    // A repeating group, which is what makes the export a zip of several entries.
    await seedRepeatForm("frm_disable_zip", [2]);
    await bulkSubmitted(FormId.parse("frm_disable_zip"), "ses_zip_", "q_booking_ref");
  }, CONTAINER_BOOT_TIMEOUT_MS);

  it("errors the CSV stream mid-body rather than finishing the file", async () => {
    await stopsMidBody("/forms/frm_disable_export/export?format=csv&version=1", "exporter-csv");
  }, 60_000);

  it("errors the JSON stream mid-body rather than finishing the file", async () => {
    await stopsMidBody("/forms/frm_disable_export/export?format=json", "exporter-json");
  }, 60_000);

  it("errors the zip stream mid-entry rather than finishing the archive", async () => {
    await stopsMidBody("/forms/frm_disable_zip/export?format=csv&version=1", "exporter-zip");
  }, 60_000);

  it("finishes the file through a reset and a suspension of the exporter", async () => {
    const exporter = await seedAdminSession(testDb.db, { label: "exporter-reset" });
    const res = await app.request("/admin/forms/frm_disable_export/export?format=csv&version=1", {
      headers: {
        "x-qcms-internal-token": internalToken,
        [ADMIN_SESSION_HEADER]: exporter.token,
      },
    });
    expect(res.status).toBe(200);

    const reader = res.body!.getReader();
    await reader.read();
    const at = new Date();
    await unclaimAccount(testDb.db, exporter.userId, at);
    await revokeAccountSessions(testDb.db, exporter.userId, undefined);
    const suspended = await suspendResponseMemberships(testDb.db, {
      userId: exporter.userId,
      by: "au_resetter",
      at,
    });
    expect(suspended.length).toBeGreaterThan(0);

    let completed = false;
    for (let read = 0; read < 10_000; read += 1) {
      const { done } = await reader.read();
      if (done) {
        completed = true;
        break;
      }
    }
    expect(completed).toBe(true);
  }, 60_000);
});

describe("a reactivated account reads no responses until re-confirmed (criterion 68)", () => {
  async function sessionFor(userId: string): Promise<string> {
    const at = fixedClock().now();
    const token = `st_reactivated_${userId}`;
    await testDb.db.insert(authSession).values({
      id: `ss_reactivated_${userId}`,
      token,
      userId,
      createdAt: at,
      updatedAt: at,
      expiresAt: new Date(at.getTime() + 60 * 60 * 1000),
    });
    return token;
  }

  async function readAs(token: string): Promise<number> {
    const res = await app.request("/admin/forms/frm_reactivated_read/responses", {
      headers: { "x-qcms-internal-token": internalToken, [ADMIN_SESSION_HEADER]: token },
    });
    return res.status;
  }

  it("refuses the response read while the membership is suspended, and serves it after", async () => {
    await seedForm("frm_reactivated_read", [["stp_a", ["q_t"]]]);
    const reader = await seedAdminSession(testDb.db, { label: "reactivated" });
    expect(await readAs(reader.token)).toBe(200);

    const at = new Date();
    await disableAccount(testDb.db, reader.userId, at);
    await revokeAccountSessions(testDb.db, reader.userId, undefined);
    await reactivateAccount(testDb.db, reader.userId, at);
    await suspendResponseMemberships(testDb.db, {
      userId: reader.userId,
      by: "au_reactivator",
      at,
    });
    await markAccountClaimed(testDb.db, reader.userId, at);
    const session = await sessionFor(reader.userId);
    expect(await readAs(session)).toBe(403);

    for (const group of (await listAccountHoldings(testDb.db, reader.userId)).responseGroups) {
      await reconfirmHold(testDb.db, group.teamId, reader.userId);
    }
    expect(await readAs(session)).toBe(200);
  });
});

describe("erase excludes from all read paths; unflag releases the event (exit criterion 4)", () => {
  async function outboxCount(sessionId: string): Promise<number> {
    const r = await testDb.client.query(
      `select count(*)::int as n from outbox where event_type = 'response.submitted' and payload->>'sessionId' = $1`,
      [sessionId],
    );
    return (r.rows[0] as { n: number }).n;
  }

  it("erases a session and excludes it from list, detail, export, then lists the tombstone", async () => {
    const formId = await seedForm("frm_erase_api", [["stp_a", ["q_name"]]]);
    const kept = await seedSubmitted({
      formId,
      sessionId: "ses_erase_kept",
      entries: [{ questionId: "q_name", value: "keep" }],
      submittedAt: new Date("2026-05-01T00:00:00.000Z"),
    });
    const erased = await seedSubmitted({
      formId,
      sessionId: "ses_erase_gone",
      entries: [{ questionId: "q_name", value: "secret" }],
      submittedAt: new Date("2026-05-02T00:00:00.000Z"),
    });

    const eraseRes = await post(`/forms/frm_erase_api/responses/${erased}/erase`, {
      reason: "subject_request",
    });
    expect(eraseRes.status).toBe(200);
    const tombstone = (await eraseRes.json()) as { sessionId: string; alreadyErased: boolean };
    expect(tombstone.sessionId).toBe(erased);
    expect(tombstone.alreadyErased).toBe(false);

    const list = (await (await get("/forms/frm_erase_api/responses")).json()) as ListBody;
    expect(list.responses.map((r) => r.sessionId)).toEqual([kept]);
    expect(list.total).toBe(1);

    expect((await get(`/forms/frm_erase_api/responses/${erased}`)).status).toBe(404);
    expect((await get(`/forms/frm_erase_api/responses/${kept}`)).status).toBe(200);

    const rows = (await (await get("/forms/frm_erase_api/export?format=json")).json()) as Array<{
      sessionId: string;
    }>;
    expect(rows.map((r) => r.sessionId)).toEqual([kept]);

    const siteAdmin = await seedAdminSession(testDb.db, {
      label: "tombstones",
      siteAdministrator: true,
    });
    const erasuresRes = await app.request("/admin/erasures?formId=frm_erase_api", {
      headers: authHeaders({ [ADMIN_SESSION_HEADER]: siteAdmin.token }),
    });
    const erasures = (await erasuresRes.json()) as {
      erasures: Array<{ sessionId: string; reason: string }>;
    };
    expect(erasures.erasures.map((e) => e.sessionId)).toContain(erased);

    const again = await post(`/forms/frm_erase_api/responses/${erased}/erase`, {
      reason: "subject_request",
    });
    expect(((await again.json()) as { alreadyErased: boolean }).alreadyErased).toBe(true);
  });

  it("unflag releases the withheld response.submitted event exactly once", async () => {
    const formId = await seedForm("frm_unflag_api", [["stp_a", ["q_name"]]]);
    const sessionId = await seedSubmitted({
      formId,
      sessionId: "ses_unflag_api",
      entries: [{ questionId: "q_name", value: "review me" }],
      submittedAt: new Date("2026-06-01T00:00:00.000Z"),
      flaggedReason: "too_fast",
    });

    expect(await outboxCount(sessionId)).toBe(0);

    const first = await post(`/forms/frm_unflag_api/responses/${sessionId}/unflag`);
    expect(first.status).toBe(200);
    expect(((await first.json()) as { released: boolean }).released).toBe(true);
    expect(await outboxCount(sessionId)).toBe(1);

    const flagged = (await (
      await get("/forms/frm_unflag_api/responses?flagged=true")
    ).json()) as ListBody;
    expect(flagged.responses.map((r) => r.sessionId)).not.toContain(sessionId);

    const second = await post(`/forms/frm_unflag_api/responses/${sessionId}/unflag`);
    expect(((await second.json()) as { released: boolean }).released).toBe(false);
    expect(await outboxCount(sessionId)).toBe(1);
  });

  it("404s unflag for a real session that has no submission", async () => {
    const formId = await seedForm("frm_unflag_nosub", [["stp_a", ["q_name"]]]);
    const sessionId = SessionId.parse("ses_unflag_nosub");
    await createSession(testDb.db, {
      environment: DEFAULT_TEST_ENVIRONMENT,
      sessionId,
      formId,
      formVersion: 1,
      accessMode: "anonymous",
      expiresAt: new Date(Date.now() + 86_400_000),
    });

    const res = await post(`/forms/${formId}/responses/${sessionId}/unflag`);
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      "SUBMISSION_NOT_FOUND",
    );
  });

  it("404s unflag for a session id that names nothing", async () => {
    const res = await post("/forms/frm_unflag_api/responses/ses_no_submission/unflag");
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      "SESSION_NOT_FOUND",
    );
  });
});

// The 404 is deliberately the one an unknown id takes: "not yours" rather than
// "not here" would itself disclose that someone else's response exists.
describe("form scope on erase and unflag (issue #305)", () => {
  async function submissionRow(
    sessionId: string,
  ): Promise<{ flagged_reason: string | null; content_hash: string } | undefined> {
    const r = await testDb.client.query(
      `select flagged_reason, content_hash from submissions where session_id = $1`,
      [sessionId],
    );
    return r.rows[0] as { flagged_reason: string | null; content_hash: string } | undefined;
  }

  async function tombstones(sessionId: string): Promise<number> {
    const r = await testDb.client.query(
      `select count(*)::int as n from erasure_tombstones where session_id = $1`,
      [sessionId],
    );
    return (r.rows[0] as { n: number }).n;
  }

  async function releasedEvents(sessionId: string): Promise<number> {
    const r = await testDb.client.query(
      `select count(*)::int as n from outbox
        where event_type = 'response.submitted' and payload->>'sessionId' = $1`,
      [sessionId],
    );
    return (r.rows[0] as { n: number }).n;
  }

  it("erases a session named under its own form", async () => {
    const formId = await seedForm("frm_scope_erase_own", [["stp_a", ["q_name"]]]);
    const sessionId = await seedSubmitted({
      formId,
      sessionId: "ses_scope_erase_own",
      entries: [{ questionId: "q_name", value: "in scope" }],
      submittedAt: new Date("2026-06-02T00:00:00.000Z"),
    });

    const res = await post(`/forms/${formId}/responses/${sessionId}/erase`, {
      reason: "subject_request",
    });

    expect(res.status).toBe(200);
    expect(((await res.json()) as { alreadyErased: boolean }).alreadyErased).toBe(false);
    expect(await tombstones(sessionId)).toBe(1);
  });

  it("404s an erase naming another form, and erases nothing", async () => {
    const owner = await seedForm("frm_scope_erase_owner", [["stp_a", ["q_name"]]]);
    const bystander = await seedForm("frm_scope_erase_other", [["stp_a", ["q_name"]]]);
    const sessionId = await seedSubmitted({
      formId: owner,
      sessionId: "ses_scope_erase_target",
      entries: [{ questionId: "q_name", value: "not yours to erase" }],
      submittedAt: new Date("2026-06-03T00:00:00.000Z"),
      contentHash: "a".repeat(64),
    });

    // Fixture-is-real: without this the 404 below could pass for a missing row.
    const before = await submissionRow(sessionId);
    expect(before).toBeDefined();
    expect(before?.content_hash).toBe("a".repeat(64));
    expect((await get(`/forms/${owner}/responses/${sessionId}`)).status).toBe(200);

    const res = await post(`/forms/${bystander}/responses/${sessionId}/erase`, {
      reason: "subject_request",
    });
    expect(res.status).toBe(404);

    expect(await tombstones(sessionId)).toBe(0);
    expect(await submissionRow(sessionId)).toEqual(before);
    expect((await get(`/forms/${owner}/responses/${sessionId}`)).status).toBe(200);

    const owned = await post(`/forms/${owner}/responses/${sessionId}/erase`, {
      reason: "subject_request",
    });
    expect(owned.status).toBe(200);
    expect(await tombstones(sessionId)).toBe(1);
    expect(await submissionRow(sessionId)).toBeUndefined();

    // Cross-form repeat, not a duplicate of the same-form one above: an unscoped
    // tombstone lookup would answer 200 here and disclose the erasure.
    const afterErasure = await post(`/forms/${bystander}/responses/${sessionId}/erase`, {
      reason: "subject_request",
    });
    expect(afterErasure.status).toBe(404);
    expect(await tombstones(sessionId)).toBe(1);
  });

  it("unflags a session named under its own form", async () => {
    const formId = await seedForm("frm_scope_unflag_own", [["stp_a", ["q_name"]]]);
    const sessionId = await seedSubmitted({
      formId,
      sessionId: "ses_scope_unflag_own",
      entries: [{ questionId: "q_name", value: "in scope" }],
      submittedAt: new Date("2026-06-04T00:00:00.000Z"),
      flaggedReason: "too_fast",
    });

    const res = await post(`/forms/${formId}/responses/${sessionId}/unflag`);

    expect(res.status).toBe(200);
    expect(((await res.json()) as { released: boolean }).released).toBe(true);
    expect((await submissionRow(sessionId))?.flagged_reason).toBeNull();
    expect(await releasedEvents(sessionId)).toBe(1);
  });

  it("404s an unflag naming another form, and releases nothing", async () => {
    const owner = await seedForm("frm_scope_unflag_owner", [["stp_a", ["q_name"]]]);
    const bystander = await seedForm("frm_scope_unflag_other", [["stp_a", ["q_name"]]]);
    const sessionId = await seedSubmitted({
      formId: owner,
      sessionId: "ses_scope_unflag_target",
      entries: [{ questionId: "q_name", value: "still withheld" }],
      submittedAt: new Date("2026-06-05T00:00:00.000Z"),
      flaggedReason: "too_fast",
    });

    // Fixture-is-real: absent or already released, the refusal below proves nothing.
    expect((await submissionRow(sessionId))?.flagged_reason).toBe("too_fast");
    expect(await releasedEvents(sessionId)).toBe(0);

    const res = await post(`/forms/${bystander}/responses/${sessionId}/unflag`);
    expect(res.status).toBe(404);

    expect((await submissionRow(sessionId))?.flagged_reason).toBe("too_fast");
    expect(await releasedEvents(sessionId)).toBe(0);

    expect((await post(`/forms/${owner}/responses/${sessionId}/unflag`)).status).toBe(200);
    expect(await releasedEvents(sessionId)).toBe(1);
  });
});

function repeatFormDefinition(formId: string, max: number): FormDefinition {
  const parsed = parseFormDefinition({
    formId,
    defaultLocale: "en",
    title: { en: "A booking" },
    steps: [
      {
        stepId: "stp_booking",
        title: { en: "Booking" },
        items: [{ questionId: "q_booking_ref", version: 1 }],
      },
      {
        stepId: "stp_pax",
        title: { en: "Passengers" },
        items: [
          {
            groupId: "grp_passengers",
            label: { en: "Passengers" },
            instanceLabel: { en: "Passenger {n}" },
            items: [
              { questionId: "q_name", version: 1 },
              { questionId: "q_meal", version: 1 },
            ],
            count: { source: "open", min: 0, max },
          },
          { questionId: "q_notes", version: 1 },
        ],
      },
    ],
    rules: [],
  });
  if (!parsed.ok) throw new Error(`repeat fixture ${formId} did not parse`);
  return parsed.value;
}

async function seedRepeatForm(formId: string, maxima: readonly number[]): Promise<FormId> {
  const id = FormId.parse(formId);
  await createForm(testDb.db, {
    workspaceId: SEED_WORKSPACE_ID,
    formId: id,
    slug: formId.replace(/_/g, "-"),
    defaultLocale: "en",
  });
  for (const max of maxima) {
    await insertFormVersion(testDb.db, {
      formId: id,
      definition: repeatFormDefinition(formId, max),
      appearance: null,
      compiled: emptyCompiled,
      compilerVersion: "1.0.0",
      a2uiSpecVersion: "1.0.0",
      semanticsVersion: "1",
    });
  }
  return id;
}

// The roster rows are required: a `LockedAnswer` names its instance and not its
// group, so `reporting.responses` resolves the group from `answer_group_instances`.
async function seedRepeatSubmitted(opts: {
  formId: FormId;
  formVersion: number;
  sessionId: string;
  instances: ReadonlyArray<{ instanceId: string; name?: string; meal?: string[] }>;
  outside: Record<string, AnswerValue>;
}): Promise<SessionId> {
  const sessionId = SessionId.parse(opts.sessionId);
  await createSession(testDb.db, {
    environment: DEFAULT_TEST_ENVIRONMENT,
    sessionId,
    formId: opts.formId,
    formVersion: opts.formVersion,
    accessMode: "anonymous",
    expiresAt: new Date(Date.now() + 86_400_000),
  });
  await markSubmitted(testDb.db, sessionId);
  await addInstances(testDb.db, {
    sessionId,
    groupId: GroupId.parse("grp_passengers"),
    instanceIds: opts.instances.map((i) => InstanceId.parse(i.instanceId)),
    occurredAt: new Date("2026-05-01T00:00:00.000Z"),
  });
  const answers = [
    ...Object.entries(opts.outside).map(([questionId, value]) => ({
      questionId: QuestionId.parse(questionId),
      value,
    })),
    ...opts.instances.flatMap((instance) => [
      ...(instance.name === undefined
        ? []
        : [
            {
              questionId: QuestionId.parse("q_name"),
              instanceId: InstanceId.parse(instance.instanceId),
              value: instance.name,
            },
          ]),
      ...(instance.meal === undefined
        ? []
        : [
            {
              questionId: QuestionId.parse("q_meal"),
              instanceId: InstanceId.parse(instance.instanceId),
              value: instance.meal as unknown as AnswerValue,
            },
          ]),
    ]),
  ];
  await insertSubmission(testDb.db, {
    sessionId,
    contentHash: "0".repeat(64),
    lockedAnswers: {
      answers,
      // An unanswered instance is still live (ADR-42), so it stays in `visible`.
      flowState: {
        visible: [
          ...Object.keys(opts.outside).map((questionId) => ({ stepId: "stp_booking", questionId })),
          ...opts.instances.flatMap((instance) =>
            ["q_name", "q_meal"].map((questionId) => ({
              stepId: "stp_pax",
              questionId,
              instanceId: instance.instanceId,
            })),
          ),
        ],
      },
      contentHash: "0".repeat(64),
    } as unknown as LockedSubmission,
    submittedAt: new Date("2026-05-01T00:00:00.000Z"),
  });
  return sessionId;
}

// Read here rather than shelled out to `unzip` so the test has no tool dependency.
function readZip(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decode = (from: number, length: number): string =>
    new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes.subarray(from, from + length));
  const end = bytes.length - 22;
  if (view.getUint32(end, true) !== 0x06054b50) throw new Error("not a zip");
  const files = new Map<string, string>();
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left -= 1) {
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const dataAt = local + 30 + view.getUint16(local + 26, true);
    files.set(decode(at + 46, nameLength), decode(dataAt, size));
    at += 46 + nameLength;
  }
  return files;
}

async function exportBytes(path: string): Promise<{ res: Response; bytes: Uint8Array }> {
  const res = await get(path);
  return { res, bytes: new Uint8Array(await res.arrayBuffer()) };
}

describe("CSV export of a repeating group, both shapes (cases 46 to 48)", () => {
  let formId: FormId;

  beforeAll(async () => {
    formId = await seedRepeatForm("frm_booking", [2, 4]);
    await seedRepeatSubmitted({
      formId,
      formVersion: 1,
      sessionId: "ses_book_001",
      outside: { q_booking_ref: "ABC123", q_notes: "window seats" },
      instances: [
        { instanceId: "ins_pax_a", name: "Ada", meal: ["opt_vegan"] },
        { instanceId: "ins_pax_b", name: "Lovelace, Grace", meal: ["opt_halal", "opt_kosher"] },
      ],
    });
    await seedRepeatSubmitted({
      formId,
      formVersion: 1,
      sessionId: "ses_book_002",
      outside: { q_booking_ref: "=FIXTURE_PAYLOAD" },
      instances: [{ instanceId: "ins_pax_c", name: "@FIXTURE_PAYLOAD" }],
    });
    // Two instances rather than three: v1 declares `max: 2`, so three is a state the API refuses and the system
    // could never produce it.
    await seedRepeatSubmitted({
      formId,
      formVersion: 1,
      sessionId: "ses_book_003",
      outside: { q_booking_ref: "DEF456" },
      instances: [{ instanceId: "ins_pax_d" }, { instanceId: "ins_pax_e", name: "Grace" }],
    });
  }, CONTAINER_BOOT_TIMEOUT_MS);

  it("case 46: the long shape is a zip of responses.csv and one group file, joinable on session_id", async () => {
    const { res, bytes } = await exportBytes("/forms/frm_booking/export?format=csv&version=1");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/zip");
    expect(res.headers.get("content-disposition")).toBe(
      'attachment; filename="frm_booking-prod-v1-responses.zip"',
    );

    const files = readZip(bytes);
    expect([...files.keys()]).toEqual(["responses.csv", "grp_passengers.csv"]);

    expect(files.get("responses.csv")).toBe(
      "﻿session_id,form_version,submitted_at,access_mode,q_booking_ref,q_notes\r\n" +
        "ses_book_001,1,2026-05-01T00:00:00.000Z,anonymous,ABC123,window seats\r\n" +
        "ses_book_002,1,2026-05-01T00:00:00.000Z,anonymous,'=FIXTURE_PAYLOAD,\r\n" +
        "ses_book_003,1,2026-05-01T00:00:00.000Z,anonymous,DEF456,\r\n",
    );

    expect(files.get("grp_passengers.csv")).toBe(
      "﻿session_id,instance_ordinal,instance_id,q_name,q_meal\r\n" +
        "ses_book_001,1,ins_pax_a,Ada,opt_vegan\r\n" +
        'ses_book_001,2,ins_pax_b,"Lovelace, Grace",opt_halal;opt_kosher\r\n' +
        "ses_book_002,1,ins_pax_c,'@FIXTURE_PAYLOAD,\r\n" +
        "ses_book_003,1,ins_pax_d,,\r\n" +
        "ses_book_003,2,ins_pax_e,Grace,\r\n",
    );

    const sessions = new Set(
      files
        .get("responses.csv")!
        .split("\r\n")
        .slice(1)
        .filter((line) => line !== "")
        .map((line) => line.split(",")[0]),
    );
    for (const line of files.get("grp_passengers.csv")!.split("\r\n").slice(1)) {
      if (line === "") continue;
      expect(sessions.has(line.split(",")[0])).toBe(true);
    }
  });

  it("case 47: the wide shape is one flat file whose header follows the version's max", async () => {
    const narrow = await exportBytes("/forms/frm_booking/export?format=csv&shape=wide&version=1");
    expect(narrow.res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(narrow.res.headers.get("content-disposition")).toBe(
      'attachment; filename="frm_booking-prod-v1-responses.csv"',
    );
    const narrowText = new TextDecoder("utf-8", { ignoreBOM: true }).decode(narrow.bytes);
    expect(narrowText).toBe(
      "﻿session_id,form_version,submitted_at,access_mode,q_booking_ref," +
        "q_name__1,q_name__2,q_meal__1,q_meal__2,q_notes\r\n" +
        'ses_book_001,1,2026-05-01T00:00:00.000Z,anonymous,ABC123,Ada,"Lovelace, Grace",' +
        "opt_vegan,opt_halal;opt_kosher,window seats\r\n" +
        "ses_book_002,1,2026-05-01T00:00:00.000Z,anonymous,'=FIXTURE_PAYLOAD," +
        "'@FIXTURE_PAYLOAD,,,,\r\n" +
        "ses_book_003,1,2026-05-01T00:00:00.000Z,anonymous,DEF456,,Grace,,,\r\n",
    );

    const wider = await exportBytes("/forms/frm_booking/export?format=csv&shape=wide&version=2");
    const widerHeader = new TextDecoder("utf-8", { ignoreBOM: true })
      .decode(wider.bytes)
      .split("\r\n")[0];
    expect(widerHeader).toBe(
      "﻿session_id,form_version,submitted_at,access_mode,q_booking_ref," +
        "q_name__1,q_name__2,q_name__3,q_name__4," +
        "q_meal__1,q_meal__2,q_meal__3,q_meal__4,q_notes",
    );
  });

  it("refuses an unknown shape rather than silently exporting the default", async () => {
    expect((await get("/forms/frm_booking/export?format=csv&shape=tall&version=1")).status).toBe(
      400,
    );
  });

  it("case 48: a form with no group is byte-identical in either shape", async () => {
    const long = await exportBytes("/forms/frm_insurance/export?format=csv&version=1");
    const wide = await exportBytes("/forms/frm_insurance/export?format=csv&shape=wide&version=1");
    const explicitlyLong = await exportBytes(
      "/forms/frm_insurance/export?format=csv&shape=long&version=1",
    );
    for (const got of [wide, explicitlyLong]) {
      expect(got.res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
      expect(got.res.headers.get("content-disposition")).toBe(
        long.res.headers.get("content-disposition"),
      );
      expect([...got.bytes]).toEqual([...long.bytes]);
    }
    expect(new TextDecoder("utf-8", { ignoreBOM: true }).decode(long.bytes)).toContain(
      "session_id,form_version,submitted_at,access_mode," +
        "q_full_name,q_age,q_at_fault_accident,q_coverage,q_conditions\r\n",
    );
  });

  it("JSON export carries the group's instances inside answers", async () => {
    const res = await get("/forms/frm_booking/export?format=json");
    const rows = (await res.json()) as Array<{
      sessionId: string;
      answers: Record<string, unknown>;
    }>;
    const row = rows.find((r) => r.sessionId === "ses_book_001")!;
    expect(row.answers["grp_passengers"]).toEqual([
      { instance_id: "ins_pax_a", q_name: "Ada", q_meal: ["opt_vegan"] },
      { instance_id: "ins_pax_b", q_name: "Lovelace, Grace", q_meal: ["opt_halal", "opt_kosher"] },
    ]);
  });
});

describe("every response read, export and erasure writes one audit row (criterion 8)", () => {
  const FORM = "frm_audit_eight";

  async function counts(): Promise<Readonly<Record<string, number>>> {
    return countAccessAuditByKind(testDb.db, SEED_WORKSPACE_ID);
  }

  beforeAll(async () => {
    const formId = await seedForm(FORM, [["stp_a", ["q_name"]]]);
    await seedSubmitted({
      formId,
      sessionId: "ses_audit8_one",
      entries: [{ questionId: "q_name", value: "Ada" }],
      submittedAt: new Date("2026-03-01T00:00:00.000Z"),
    });
    await seedSubmitted({
      formId,
      sessionId: "ses_audit8_two",
      entries: [{ questionId: "q_name", value: "Grace" }],
      submittedAt: new Date("2026-03-02T00:00:00.000Z"),
    });
  });

  it("writes one `read` row for a list and one for a detail, and none without", async () => {
    const before = await counts();
    expect((await get(`/forms/${FORM}/responses`)).status).toBe(200);
    expect((await counts()).read ?? 0).toBe((before.read ?? 0) + 1);

    expect((await get(`/forms/${FORM}/responses/ses_audit8_one`)).status).toBe(200);
    expect((await counts()).read ?? 0).toBe((before.read ?? 0) + 2);
  });

  it("writes the row even when the read found nothing, because the act happened", async () => {
    const before = await counts();
    const res = await get(`/forms/${FORM}/responses/ses_000000000000000000000000000a`);
    expect(res.status).toBe(404);
    expect((await counts()).read ?? 0).toBe((before.read ?? 0) + 1);
  });

  it("writes one `export` row before a byte leaves", async () => {
    const before = await counts();
    const res = await get(`/forms/${FORM}/export?format=csv&version=1`);
    expect(res.status).toBe(200);
    await res.text();
    expect((await counts()).export ?? 0).toBe((before.export ?? 0) + 1);
  });

  it("carries the seven SEC-15 fields, with `detail` empty on a read (Q61)", async () => {
    expect((await get(`/forms/${FORM}/responses`)).status).toBe(200);
    const { rows } = await listAccessAudit(testDb.db, SEED_WORKSPACE_ID, { kind: "read" });
    // Found by form, not by recency: this suite's fixed clock gives every row the
    // same instant, so "newest" is not an order.
    const row = rows.find((entry) => entry.formId === FORM);
    expect(row).toBeDefined();
    expect(row?.workspaceId).toBe(SEED_WORKSPACE_ID);
    expect(row?.actor.length).toBeGreaterThan(0);
    expect(row?.environment).toBe(DEFAULT_TEST_ENVIRONMENT);
    expect(row?.formId).toBe(FORM);
    expect(row?.kind).toBe("read");
    expect(row?.occurredAt).toBeInstanceOf(Date);
    expect(row?.detail).toBeNull();
  });

  it("writes one `erasure` row in the erasure's own transaction", async () => {
    const before = await counts();
    const res = await post(`/forms/${FORM}/responses/ses_audit8_two/erase`, {
      reason: "criterion 8",
    });
    expect(res.status).toBe(200);
    expect((await counts()).erasure ?? 0).toBe((before.erasure ?? 0) + 1);
    const { rows } = await listAccessAudit(testDb.db, SEED_WORKSPACE_ID, { kind: "erasure" });
    const row = rows.find((entry) => entry.formId === FORM);
    expect(row).toBeDefined();
    expect(row?.environment).toBe(DEFAULT_TEST_ENVIRONMENT);
    expect(row?.detail).toBeNull();
  });
});

describe("the erasure scope carries the selected environment's tombstone (issue #1336)", () => {
  const formName = "frm_scope_tomb";
  const never = "ses_scope_never";
  let envApp: ReturnType<typeof createApp>;
  let erased: string;
  let live: string;
  let eraser: { token: string };
  let viewer: { token: string };
  let elsewhere: { token: string };
  let testOnly: { token: string };

  async function scope(
    caller: { readonly token: string },
    environment: string,
    sessionId: string,
  ): Promise<Response> {
    return envApp.request(`/admin/forms/${formName}/responses/${sessionId}/erasure-scope`, {
      headers: {
        "content-type": "application/json",
        "x-qcms-internal-token": internalToken,
        [ADMIN_SESSION_HEADER]: caller.token,
        [REQUEST_ENVIRONMENT_HEADER]: environment,
      },
    });
  }

  beforeAll(async () => {
    envApp = createApp(deps, ADMIN_ONLY, {
      groups: {
        admin: [
          registerAdminAuth,
          registerRequestEnvironment,
          registerGrantCheck,
          registerAdminResponses,
        ],
      },
    });
    const formId = await seedForm(formName, [["stp_a", ["q_name"]]]);
    erased = await seedSubmitted({
      formId,
      sessionId: "ses_scope_erased",
      entries: [{ questionId: "q_name", value: "gone" }],
      submittedAt: new Date("2026-05-03T00:00:00.000Z"),
    });
    live = await seedSubmitted({
      formId,
      sessionId: "ses_scope_live",
      entries: [{ questionId: "q_name", value: "kept" }],
      submittedAt: new Date("2026-05-04T00:00:00.000Z"),
    });
    const erase = await post(`/forms/${formName}/responses/${erased}/erase`, {
      reason: "subject_request",
    });
    expect(erase.status).toBe(200);

    eraser = await seedAdminSession(testDb.db, {
      label: "scope_eraser",
      grants: ["responses.eraser"],
      owner: false,
    });
    viewer = await seedAdminSession(testDb.db, {
      label: "scope_viewer",
      grants: ["responses.viewer"],
      owner: false,
    });

    const outsider = await seedAdminSession(testDb.db, {
      label: "scope_elsewhere",
      membership: false,
    });
    const other = await insertWorkspace(testDb.db, {
      name: "Scope elsewhere",
      slug: "scope-elsewhere",
      firstAdministratorId: outsider.userId,
    });
    await seedGrants(testDb.db, {
      userId: outsider.userId,
      workspaceId: other.id,
      grants: ["responses.eraser"],
      owner: false,
    });
    elsewhere = outsider;

    const narrow = await seedAdminSession(testDb.db, {
      label: "scope_test_only",
      grants: [],
      owner: false,
    });
    const group = await createAccessGroup(testDb.db, {
      workspaceId: SEED_WORKSPACE_ID,
      name: "Erase in test only",
      roles: ["responses.eraser"],
      environments: ["test"],
    });
    await addAccessGroupHolder(testDb.db, group.teamId, narrow.userId);
    testOnly = narrow;
  });

  it("gives an eraser without the installation claim the tombstone it erased", async () => {
    const res = await scope(eraser, "prod", erased);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      alreadyErased: boolean;
      tombstone?: Record<string, unknown>;
    };
    expect(body.alreadyErased).toBe(true);
    expect(body.tombstone).toEqual({
      sessionId: erased,
      formId: formName,
      formVersion: 1,
      erasedAt: expect.any(String) as unknown,
      reason: "subject_request",
    });
  });

  it("carries no tombstone for a session that was not erased", async () => {
    const res = await scope(eraser, "prod", live);
    expect(res.status).toBe(200);
    expect(await res.json()).not.toHaveProperty("tombstone");
  });

  it("answers an unknown session the same 404 it did before", async () => {
    const res = await scope(eraser, "prod", never);
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      "SESSION_NOT_FOUND",
    );
  });

  it("serves the tombstone where the per-environment grant check admits the caller", async () => {
    const there = await scope(testOnly, "test", erased);
    expect(there.status).toBe(200);
    expect(await there.json()).toHaveProperty("tombstone");
  });

  it.each([
    ["a viewer without the erase cell", () => viewer],
    ["an eraser in another workspace", () => elsewhere],
    ["an eraser in another environment of this workspace", () => testOnly],
  ])("refuses %s alike for an erased and an unknown session", async (_who, caller) => {
    const forErased = await scope(caller(), "prod", erased);
    const forUnknown = await scope(caller(), "prod", never);
    expect(forErased.status).toBeGreaterThanOrEqual(400);
    expect(forErased.status).toBe(forUnknown.status);
    const erasedBody = (await forErased.json()) as { error?: { code: string; message: string } };
    const unknownBody = (await forUnknown.json()) as { error?: { code: string; message: string } };
    expect(erasedBody).not.toHaveProperty("tombstone");
    expect(erasedBody.error?.code).toBe(unknownBody.error?.code);
    expect(erasedBody.error?.message).toBe(unknownBody.error?.message);
  });
});

describe("the tombstone is visible to anyone who can open the response (issue #1336)", () => {
  const formName = "frm_read_tomb";
  let envApp: ReturnType<typeof createApp>;
  let erased: string;
  let live: string;
  let viewer: { token: string };
  let author: { token: string };
  let elsewhere: { token: string };

  async function tombstone(caller: { readonly token: string }, sessionId: string) {
    return envApp.request(`/admin/forms/${formName}/responses/${sessionId}/tombstone`, {
      headers: {
        "content-type": "application/json",
        "x-qcms-internal-token": internalToken,
        [ADMIN_SESSION_HEADER]: caller.token,
        [REQUEST_ENVIRONMENT_HEADER]: "prod",
      },
    });
  }

  async function auditRows(): Promise<number> {
    const counts = await countAccessAuditByKind(testDb.db, SEED_WORKSPACE_ID);
    return Object.values(counts).reduce((sum, n) => sum + n, 0);
  }

  beforeAll(async () => {
    envApp = createApp(deps, ADMIN_ONLY, {
      groups: {
        admin: [
          registerAdminAuth,
          registerRequestEnvironment,
          registerGrantCheck,
          registerAdminResponses,
        ],
      },
    });
    const formId = await seedForm(formName, [["stp_a", ["q_name"]]]);
    erased = await seedSubmitted({
      formId,
      sessionId: "ses_read_erased",
      entries: [{ questionId: "q_name", value: "gone" }],
      submittedAt: new Date("2026-05-05T00:00:00.000Z"),
    });
    live = await seedSubmitted({
      formId,
      sessionId: "ses_read_live",
      entries: [{ questionId: "q_name", value: "kept" }],
      submittedAt: new Date("2026-05-06T00:00:00.000Z"),
    });
    expect(
      (await post(`/forms/${formName}/responses/${erased}/erase`, { reason: "subject_request" }))
        .status,
    ).toBe(200);

    viewer = await seedAdminSession(testDb.db, {
      label: "tomb_viewer",
      grants: ["responses.viewer"],
      owner: false,
    });
    author = await seedAdminSession(testDb.db, {
      label: "tomb_author",
      grants: ["forms.editor"],
      owner: false,
    });
    const outsider = await seedAdminSession(testDb.db, {
      label: "tomb_elsewhere",
      membership: false,
    });
    const other = await insertWorkspace(testDb.db, {
      name: "Tombstone elsewhere",
      slug: "tombstone-elsewhere",
      firstAdministratorId: outsider.userId,
    });
    await seedGrants(testDb.db, {
      userId: outsider.userId,
      workspaceId: other.id,
      grants: ["responses.viewer"],
      owner: false,
    });
    elsewhere = outsider;
  });

  it("gives a response viewer the tombstone, and writes no audit row", async () => {
    const before = await auditRows();
    const res = await tombstone(viewer, erased);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      sessionId: erased,
      formId: formName,
      formVersion: 1,
      erasedAt: expect.any(String) as unknown,
      reason: "subject_request",
    });
    expect(await auditRows()).toBe(before);
  });

  it("answers 404 for a response that was not erased", async () => {
    const res = await tombstone(viewer, live);
    expect(res.status).toBe(404);
  });

  it.each([
    ["an author without the response read cell", () => author],
    ["a viewer in another workspace", () => elsewhere],
  ])("refuses %s alike for an erased and a live response", async (_who, caller) => {
    const forErased = await tombstone(caller(), erased);
    const forLive = await tombstone(caller(), live);
    expect(forErased.status).toBeGreaterThanOrEqual(400);
    expect(forErased.status).toBe(forLive.status);
    expect(await forErased.text()).not.toContain("subject_request");
  });
});

describe("bulk erase of selected responses (issue #1386)", () => {
  const formName = "frm_bulk_erase";
  let formId: FormId;
  let viewer: { token: string };
  let elsewhere: { token: string };

  async function eraseBatch(body: unknown, token: string = adminSessionToken): Promise<Response> {
    return app.request(`/admin/forms/${formName}/responses/erase-batch`, {
      method: "POST",
      headers: { ...authHeaders(), [ADMIN_SESSION_HEADER]: token },
      body: JSON.stringify(body),
    });
  }

  async function tombstoneCount(ids: readonly string[]): Promise<number> {
    const r = await testDb.client.query(
      `select count(*)::int as n from erasure_tombstones where session_id = any($1)`,
      [ids],
    );
    return (r.rows[0] as { n: number }).n;
  }

  async function erasures(): Promise<number> {
    return (await countAccessAuditByKind(testDb.db, SEED_WORKSPACE_ID)).erasure ?? 0;
  }

  async function submitted(sessionId: string, day: number): Promise<string> {
    return seedSubmitted({
      formId,
      sessionId,
      entries: [{ questionId: "q_name", value: sessionId }],
      submittedAt: new Date(Date.UTC(2026, 5, day)),
    });
  }

  beforeAll(async () => {
    formId = await seedForm(formName, [["stp_a", ["q_name"]]]);
    viewer = await seedAdminSession(testDb.db, {
      label: "bulk_viewer",
      grants: ["responses.viewer"],
      owner: false,
    });
    const outsider = await seedAdminSession(testDb.db, {
      label: "bulk_elsewhere",
      membership: false,
    });
    const other = await insertWorkspace(testDb.db, {
      name: "Bulk elsewhere",
      slug: "bulk-elsewhere",
      firstAdministratorId: outsider.userId,
    });
    await seedGrants(testDb.db, {
      userId: outsider.userId,
      workspaceId: other.id,
      grants: ["responses.eraser"],
      owner: false,
    });
    elsewhere = outsider;
  });

  it("erases every selected response and writes one audit row for each", async () => {
    const ids = [await submitted("ses_bulk_one", 1), await submitted("ses_bulk_two", 2)];
    const before = await erasures();
    const res = await eraseBatch({ sessionIds: [...ids, ids[0]], reason: "subject_request" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { erased: { sessionId: string; alreadyErased: boolean }[] };
    expect(body.erased.map((row) => row.sessionId)).toEqual(ids);
    expect(body.erased.every((row) => !row.alreadyErased)).toBe(true);
    expect(await tombstoneCount(ids)).toBe(2);
    expect(await erasures()).toBe(before + 2);
    const list = await get(`/forms/${formName}/responses`);
    const listed = ((await list.json()) as { responses: { sessionId: string }[] }).responses;
    expect(listed.map((row) => row.sessionId)).not.toContain(ids[0]);
  });

  it("refuses the whole act for an id the form does not hold, and erases nothing", async () => {
    const kept = await submitted("ses_bulk_kept", 3);
    const before = await erasures();
    const res = await eraseBatch({
      sessionIds: [kept, "ses_bulk_never"],
      reason: "subject_request",
    });
    expect(res.status).toBe(404);
    expect(await tombstoneCount([kept])).toBe(0);
    expect(await erasures()).toBe(before);
  });

  it("reports an already-erased session and changes nothing for it", async () => {
    const once = await submitted("ses_bulk_once", 4);
    expect((await eraseBatch({ sessionIds: [once], reason: "subject_request" })).status).toBe(200);
    const again = await eraseBatch({ sessionIds: [once], reason: "operator_error" });
    expect(again.status).toBe(200);
    const body = (await again.json()) as { erased: { alreadyErased: boolean; reason: string }[] };
    expect(body.erased[0]?.alreadyErased).toBe(true);
    expect(body.erased[0]?.reason).toBe("subject_request");
  });

  it.each([
    ["a response viewer without the erase cell", () => viewer],
    ["an eraser in another workspace", () => elsewhere],
  ])("refuses %s and erases nothing", async (_who, caller) => {
    const target = await submitted(`ses_bulk_${String(Date.now())}`, 5);
    const res = await eraseBatch(
      { sessionIds: [target], reason: "subject_request" },
      caller().token,
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await tombstoneCount([target])).toBe(0);
  });

  it("erases a session still in progress named beside a submitted one", async () => {
    const done = await submitted("ses_bulk_done", 6);
    const open = SessionId.parse("ses_bulk_open");
    await createSession(testDb.db, {
      environment: DEFAULT_TEST_ENVIRONMENT,
      sessionId: open,
      formId,
      formVersion: 1,
      accessMode: "anonymous",
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    const res = await eraseBatch({ sessionIds: [open, done], reason: "subject_request" });
    expect(res.status, await res.clone().text()).toBe(200);
    const body = (await res.json()) as { erased: { sessionId: string }[] };
    expect(body.erased.map((row) => row.sessionId)).toEqual([open, done]);
    expect(await tombstoneCount([open, done])).toBe(2);
  });

  it("refuses a reason outside the closed set", async () => {
    const target = await submitted("ses_bulk_reason", 7);
    const res = await eraseBatch({ sessionIds: [target], reason: "because" });
    expect(res.status).toBe(400);
    expect(await tombstoneCount([target])).toBe(0);
  });

  it("refuses an empty selection and one over the cap", async () => {
    expect((await eraseBatch({ sessionIds: [], reason: "subject_request" })).status).toBe(400);
    const many = Array.from({ length: 101 }, (_, index) => `ses_bulk_cap_${String(index)}`);
    expect((await eraseBatch({ sessionIds: many, reason: "subject_request" })).status).toBe(400);
  });
});
