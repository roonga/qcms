import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { FormId, QuestionId } from "@roonga/qcms-core";
import type { FormDefinition } from "@roonga/qcms-core";

import { authOrganization } from "../schema/index.js";
import {
  CONTAINER_BOOT_TIMEOUT_MS,
  DEFAULT_TEST_ENVIRONMENT,
  SEED_WORKSPACE_ID,
  startTestDb,
  type TestDb,
} from "../testing/harness.js";
import {
  createForm,
  createQuestion,
  createQuestionVersion,
  insertFormRelease,
  insertFormVersion,
  listFormsPage,
  listQuestionsPage,
  publishQuestionVersion,
  upsertDraft,
} from "./index.js";

let testDb: TestDb;

const OTHER_WORKSPACE = "org_list_page_other";
const ENVIRONMENT = DEFAULT_TEST_ENVIRONMENT;

beforeAll(async () => {
  testDb = await startTestDb();
  await testDb.db
    .insert(authOrganization)
    .values({ id: OTHER_WORKSPACE, name: "List page other", slug: "list-page-other" });

  // Seven forms in the seed workspace: odd ones titled "Lark", even ones "Wren".
  for (let n = 1; n <= 7; n += 1) {
    const formId = FormId.parse(`frm_lp_${String(n).padStart(2, "0")}`);
    await createForm(testDb.db, {
      workspaceId: SEED_WORKSPACE_ID,
      formId,
      slug: `lp-${String(n).padStart(2, "0")}`,
      defaultLocale: "en",
    });
    await upsertDraft(testDb.db, {
      formId,
      definition: { title: { en: n % 2 === 1 ? "Lark" : "Wren" } } as unknown as FormDefinition,
      appearance: null,
    });
  }
  await createForm(testDb.db, {
    workspaceId: OTHER_WORKSPACE,
    formId: FormId.parse("frm_lp_other"),
    slug: "lp-other",
    defaultLocale: "en",
  });
  const released = FormId.parse("frm_lp_02");
  await insertFormVersion(testDb.db, {
    formId: released,
    definition: { title: { en: "Wren" } } as unknown as FormDefinition,
    appearance: null,
    compiled: {} as never,
    compilerVersion: "1.0.0",
    a2uiSpecVersion: "1.0.0",
    semanticsVersion: "1",
  });
  await insertFormRelease(testDb.db, {
    formId: released,
    environment: ENVIRONMENT,
    version: 1,
    releasedBy: "list-page-fixture",
  });

  for (let n = 1; n <= 7; n += 1) {
    const questionId = QuestionId.parse(`q_lp_${String(n).padStart(2, "0")}`);
    await createQuestion(testDb.db, {
      workspaceId: SEED_WORKSPACE_ID,
      questionId,
      slug: `lp-q-${String(n).padStart(2, "0")}`,
    });
    await createQuestionVersion(testDb.db, {
      questionId,
      definition: {
        questionId,
        type: n % 2 === 1 ? "shortText" : "number",
        label: { en: n % 2 === 1 ? "Lark" : "Wren" },
      } as never,
    });
    if (n <= 2) await publishQuestionVersion(testDb.db, { questionId, version: 1 });
  }
  const otherQuestion = QuestionId.parse("q_lp_other");
  await createQuestion(testDb.db, {
    workspaceId: OTHER_WORKSPACE,
    questionId: otherQuestion,
    slug: "lp-q-other",
  });
  await createQuestionVersion(testDb.db, {
    questionId: otherQuestion,
    definition: { questionId: otherQuestion, type: "number", label: { en: "Wren" } } as never,
  });
}, CONTAINER_BOOT_TIMEOUT_MS);

afterAll(async () => {
  await testDb?.teardown();
}, CONTAINER_BOOT_TIMEOUT_MS);

const FORMS = { environment: ENVIRONMENT, sort: "slug-asc", search: "lp-" } as const;

describe("listFormsPage", () => {
  it("cuts the page after counting every match, and reads empty past the end", async () => {
    const first = await listFormsPage(testDb.db, { ...FORMS, limit: 3, offset: 0 });
    expect(first.total).toBe(8);
    expect(first.rows.map((row) => row.slug)).toEqual(["lp-01", "lp-02", "lp-03"]);

    const last = await listFormsPage(testDb.db, { ...FORMS, limit: 3, offset: 6 });
    expect(last.rows.map((row) => row.slug)).toEqual(["lp-07", "lp-other"]);

    const past = await listFormsPage(testDb.db, { ...FORMS, limit: 3, offset: 9 });
    expect(past).toEqual({ rows: [], total: 8 });
  });

  it("keeps one order across pages, so the pages together are the whole list", async () => {
    const whole = await listFormsPage(testDb.db, { ...FORMS, limit: 50, offset: 0 });
    const paged = [];
    for (let offset = 0; offset < whole.total; offset += 2) {
      paged.push(...(await listFormsPage(testDb.db, { ...FORMS, limit: 2, offset })).rows);
    }
    expect(paged.map((row) => row.formId)).toEqual(whole.rows.map((row) => row.formId));
    const descending = await listFormsPage(testDb.db, {
      ...FORMS,
      sort: "slug-desc",
      limit: 2,
      offset: 0,
    });
    expect(descending.rows.map((row) => row.slug)).toEqual(["lp-other", "lp-07"]);
  });

  it("searches the title before the page is cut", async () => {
    const page = await listFormsPage(testDb.db, { ...FORMS, search: "WREN", limit: 2, offset: 2 });
    expect(page.total).toBe(3);
    expect(page.rows.map((row) => row.slug)).toEqual(["lp-06"]);
  });

  it("filters on availability in the environment named", async () => {
    const live = await listFormsPage(testDb.db, {
      ...FORMS,
      availability: "open",
      limit: 50,
      offset: 0,
    });
    expect(live.rows.map((row) => [row.slug, row.releasedVersion, row.latestVersion])).toEqual([
      ["lp-02", 1, 1],
    ]);
    const elsewhere = await listFormsPage(testDb.db, {
      ...FORMS,
      environment: "list-page-elsewhere",
      availability: "open",
      limit: 50,
      offset: 0,
    });
    expect(elsewhere.total).toBe(0);
  });

  it("holds the workspace boundary, and an empty grant list reads nothing", async () => {
    const own = await listFormsPage(testDb.db, {
      ...FORMS,
      workspaceIds: [OTHER_WORKSPACE],
      limit: 50,
      offset: 0,
    });
    expect(own.rows.map((row) => row.slug)).toEqual(["lp-other"]);
    expect(
      await listFormsPage(testDb.db, { ...FORMS, workspaceIds: [], limit: 50, offset: 0 }),
    ).toEqual({ rows: [], total: 0 });
  });
});

const QUESTIONS = { search: "q_lp_" } as const;

describe("listQuestionsPage", () => {
  it("cuts the page after counting every match, in id order", async () => {
    const first = await listQuestionsPage(testDb.db, { ...QUESTIONS, limit: 3, offset: 3 });
    expect(first.total).toBe(8);
    expect(first.rows.map((row) => row.questionId)).toEqual(["q_lp_04", "q_lp_05", "q_lp_06"]);
    const past = await listQuestionsPage(testDb.db, { ...QUESTIONS, limit: 3, offset: 9 });
    expect(past).toEqual({ rows: [], total: 8 });
  });

  it("filters and searches the latest version before the page is cut", async () => {
    const wren = await listQuestionsPage(testDb.db, {
      search: "wren",
      type: "number",
      limit: 2,
      offset: 0,
    });
    expect(wren.total).toBe(4);
    expect(wren.rows.map((row) => [row.questionId, row.type, row.label])).toEqual([
      ["q_lp_02", "number", { en: "Wren" }],
      ["q_lp_04", "number", { en: "Wren" }],
    ]);
    const published = await listQuestionsPage(testDb.db, {
      ...QUESTIONS,
      status: "published",
      limit: 50,
      offset: 0,
    });
    expect(published.rows.map((row) => row.questionId)).toEqual(["q_lp_01", "q_lp_02"]);
  });

  it("holds the workspace boundary, and an empty grant list reads nothing", async () => {
    const own = await listQuestionsPage(testDb.db, {
      ...QUESTIONS,
      workspaceIds: [OTHER_WORKSPACE],
      limit: 50,
      offset: 0,
    });
    expect(own.rows.map((row) => row.questionId)).toEqual(["q_lp_other"]);
    expect(
      await listQuestionsPage(testDb.db, { ...QUESTIONS, workspaceIds: [], limit: 50, offset: 0 }),
    ).toEqual({ rows: [], total: 0 });
  });
});
