import { FormId, QuestionId, type FormDefinition } from "@roonga/qcms-core";
import {
  SEED_WORKSPACE_ID,
  createForm,
  createQuestion,
  createQuestionVersion,
  upsertDraft,
} from "@roonga/qcms-db";
import { CONTAINER_BOOT_TIMEOUT_MS, startTestDb, type TestDb } from "@roonga/qcms-db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { makeDeps, seedAdminSession, validEnv } from "../../../test-support.js";
import { readPorts } from "./reads.js";
import type { ScreenBuildInput } from "./support.js";

let testDb: TestDb;
let input: ScreenBuildInput;

beforeAll(async () => {
  testDb = await startTestDb();
  const deps = makeDeps({ db: testDb.db, env: validEnv() });
  const { userId } = await seedAdminSession(testDb.db);
  input = {
    deps,
    principal: { userId, claim: false },
    environment: deps.databases.defaultEnvironment,
    params: {},
    conversationId: "cnv_reads_paging",
    visitId: "vis_reads_paging",
  };
  for (let n = 1; n <= 5; n += 1) {
    const id = String(n).padStart(2, "0");
    const formId = FormId.parse(`frm_rpg_${id}`);
    await createForm(testDb.db, {
      formId,
      slug: `rpg-${id}`,
      workspaceId: SEED_WORKSPACE_ID,
      defaultLocale: "en",
    });
    await upsertDraft(testDb.db, {
      formId,
      definition: { title: { en: `Rpg form ${id}` } } as unknown as FormDefinition,
      appearance: null,
    });
    const questionId = QuestionId.parse(`q_rpg_${id}`);
    await createQuestion(testDb.db, {
      questionId,
      slug: `rpg-q-${id}`,
      workspaceId: SEED_WORKSPACE_ID,
    });
    await createQuestionVersion(testDb.db, {
      questionId,
      definition: { questionId, type: "shortText", label: { en: "Rpg" } } as never,
    });
  }
}, CONTAINER_BOOT_TIMEOUT_MS);

afterAll(async () => {
  await testDb?.teardown();
}, CONTAINER_BOOT_TIMEOUT_MS);

describe("the assistant's list reads take a page", () => {
  it("search_forms reads the page it asks for and counts every match", async () => {
    const searchForms = readPorts(input).searchForms;
    if (searchForms === undefined) throw new Error("search_forms has no port");

    const second = await searchForms({ query: "rpg-", limit: 2, page: 2 });
    expect(second.matched).toBe(5);
    expect(second.page).toBe(2);
    expect(second.forms.map((form) => form.slug)).toEqual(["rpg-03", "rpg-04"]);
    expect((await searchForms({ query: "rpg-", limit: 2, page: 4 })).forms).toEqual([]);
  });

  it("list_questions reads the page it asks for and counts every match", async () => {
    const listQuestions = readPorts(input).listQuestions;
    if (listQuestions === undefined) throw new Error("list_questions has no port");

    const third = await listQuestions({ query: "q_rpg_", limit: 2, page: 3 });
    expect(third.matched).toBe(5);
    expect(third.questions.map((question) => question.questionId)).toEqual(["q_rpg_05"]);
  });
});
