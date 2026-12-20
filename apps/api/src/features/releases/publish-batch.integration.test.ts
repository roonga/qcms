import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { FormId, QuestionId, deriveAppearance, parseQuestionDefinition } from "@roonga/qcms-core";
import type { Appearance, FormDefinition } from "@roonga/qcms-core";
import type { CompiledForm } from "@roonga/qcms-a2ui-compiler";
import {
  SEED_WORKSPACE_ID,
  addAccessGroupHolder,
  authOrganization,
  createAccessGroup,
  createForm,
  createQuestion,
  createQuestionVersion,
  deleteAccessGroup,
  ensureWorkspaceMember,
  getDraft,
  getFormVersion,
  insertFormRelease,
  insertFormVersion,
  listAccessAudit,
  listFormReleases,
  listDisplayNames,
  listFormVersions,
  publishQuestionVersion,
  purgeExpiredReleaseBatches,
  schema,
  setMemberRole,
  setRequireSecondApprover,
  findUsersByIds,
} from "@roonga/qcms-db";
import type { Executor } from "@roonga/qcms-db";
import {
  CONTAINER_BOOT_TIMEOUT_MS,
  searchPathOptions,
  startTestDb,
  type TestDb,
} from "@roonga/qcms-db/testing";

import { createApp } from "../../app.js";
import type { Deps } from "../../deps.js";
import type { Databases } from "../../environments.js";
import { ADMIN_SESSION_HEADER, registerAdminAuth } from "../../middleware/admin-auth.js";
import { registerRequestEnvironment } from "../../middleware/request-environment.js";
import { internalTokenFor, makeDeps, seedAdminSession, validEnv } from "../../test-support.js";
import { argumentsDigest, signProposalToken } from "../agent/proposal-token.js";
import { registerAgentProvenance } from "../agent/provenance-mount.js";
import { PROPOSAL_HEADER, PROPOSAL_STEP_HEADER } from "../agent/provenance.js";
import { registerGrantCheck } from "../membership/middleware.js";
import { registerForms } from "../forms/route.js";
import { registerWorkspaces } from "../workspaces/route.js";
import { registerReleases } from "./route.js";

const { Pool } = pg;

const LIVE_SET = ["test", "prod"] as const;
const MOUNTED = { public: false, internal: false, admin: true } as const;

const OTHER_WORKSPACE = "org_batch_other";

let testDb: TestDb;
const executors = new Map<string, Executor>();
let control: Executor;
let app: ReturnType<typeof createApp>;
let internalToken: string;

interface Persona {
  readonly token: string;
  readonly userId: string;
}

let testAuthor: Persona;
let prodPublisher: Persona;
let secondProdPublisher: Persona;
let prodAuthor: Persona;
let claim: Persona;
let otherWorkspaceEditor: Persona;
let revocable: Persona;
let revocableGroupId: string;
let oneGroupAuthor: Persona;
let testPublisherOnly: Persona;
let prodOnlyAuthor: Persona;
let prodOnlyApp: ReturnType<typeof createApp>;
let batchDeps: Deps;

function databases(names: readonly string[] = LIVE_SET): Databases {
  return {
    control,
    names: [...names],
    defaultEnvironment: "prod",
    for: (environment: string) => {
      const found = executors.get(environment);
      if (found === undefined) throw new Error(`no pool for environment ${environment}`);
      return found;
    },
    forRequest: (environment?: string) => {
      const chosen = environment ?? "prod";
      return { environment: chosen, exec: executors.get(chosen)! };
    },
  };
}

interface GrantSpec {
  readonly roles: readonly string[];
  readonly environments: readonly string[];
  readonly workspaceId?: string;
}

async function persona(
  label: string,
  grants: readonly GrantSpec[],
  options: { readonly claim?: boolean } = {},
): Promise<Persona & { readonly groupIds: readonly string[] }> {
  const seeded = await seedAdminSession(control, {
    label,
    grants: [],
    owner: false,
    siteAdministrator: options.claim ?? false,
  });
  const groupIds: string[] = [];
  let index = 0;
  for (const grant of grants) {
    const workspaceId = grant.workspaceId ?? SEED_WORKSPACE_ID;
    await ensureWorkspaceMember(control, workspaceId, seeded.userId);
    const group = await createAccessGroup(control, {
      workspaceId,
      name: `${label} ${String(++index)}`,
      roles: [...grant.roles],
      environments: [...grant.environments],
    });
    await addAccessGroupHolder(control, group.teamId, seeded.userId);
    groupIds.push(group.teamId);
  }
  return { ...seeded, groupIds };
}

const emptyCompiled = {} as unknown as CompiledForm;
const emptyDef = {} as unknown as FormDefinition;

let questionSeeded = false;
const QUESTION_ID = "q_batch_field";

async function seedQuestion(): Promise<void> {
  if (questionSeeded) return;
  const questionId = QuestionId.parse(QUESTION_ID);
  const parsed = parseQuestionDefinition({
    questionId: QUESTION_ID,
    type: "shortText",
    label: { en: "Field" },
  });
  if (!parsed.ok) throw new Error("fixture question did not parse");
  await createQuestion(control, {
    workspaceId: SEED_WORKSPACE_ID,
    questionId,
    slug: "q-batch-field",
  });
  await createQuestionVersion(control, { questionId, definition: parsed.value });
  await publishQuestionVersion(control, { questionId, version: 1 });
  questionSeeded = true;
}

function draftDefinition(formId: string): Record<string, unknown> {
  return {
    formId,
    defaultLocale: "en",
    title: { en: "A form" },
    steps: [
      { stepId: "stp_one", title: { en: "One" }, items: [{ questionId: QUESTION_ID, version: 1 }] },
    ],
    rules: [],
  };
}

let forms = 0;

async function seedForm(
  versions: number,
  options: { readonly workspaceId?: string; readonly publishedBy?: string } = {},
): Promise<FormId> {
  forms += 1;
  const formId = FormId.parse(`frm_batch${String(forms)}`);
  await createForm(control, {
    formId,
    slug: `batch-${String(forms)}`,
    workspaceId: options.workspaceId ?? SEED_WORKSPACE_ID,
    defaultLocale: "en",
  });
  for (let i = 0; i < versions; i += 1) {
    await insertFormVersion(control, {
      formId,
      definition: emptyDef,
      appearance: null,
      compiled: emptyCompiled,
      compilerVersion: "1.0.0",
      a2uiSpecVersion: "1.0.0",
      semanticsVersion: "1.0.0",
      publishedBy: options.publishedBy ?? "au_someone_else",
    });
  }
  return formId;
}

function headers(token: string): Record<string, string> {
  return {
    "content-type": "application/json",
    "x-qcms-internal-token": internalToken,
    [ADMIN_SESSION_HEADER]: token,
  };
}

async function call(
  token: string,
  method: "GET" | "POST" | "PUT",
  path: string,
  body?: unknown,
  on: ReturnType<typeof createApp> = app,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await on.request(`/admin${path}`, {
    method,
    headers: headers(token),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  return {
    status: res.status,
    body: text === "" ? {} : (JSON.parse(text) as Record<string, unknown>),
  };
}

function codeOf(body: Record<string, unknown>): string {
  return (body as { error?: { code?: string } }).error?.code ?? "";
}

async function saveDraft(token: string, formId: FormId): Promise<number> {
  await seedQuestion();
  const saved = await call(token, "PUT", `/forms/${formId}/draft`, {
    definition: draftDefinition(formId),
  });
  expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  return (await getDraft(control, formId))!.revision;
}

function appearanceFor(primary: string): Appearance {
  const derived = deriveAppearance({ primary });
  return {
    palettes: derived.palettes,
    logo: null,
    face: derived.face,
    corners: "subtle",
    density: "comfortable",
    textSize: 16,
    progress: "top-indicator",
    pageTint: derived.pageTint,
  };
}

/** The same questions, a different look: the appearance-only change of criterion 117. */
async function saveAppearance(
  token: string,
  formId: FormId,
  appearance: Appearance,
): Promise<number> {
  const saved = await call(token, "PUT", `/forms/${formId}/draft`, {
    definition: draftDefinition(formId),
    appearance,
  });
  expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  return (await getDraft(control, formId))!.revision;
}

async function releasedEvents(environment: string, formId: FormId): Promise<number> {
  const res = await testDb.client.query<{ n: string }>(
    `select count(*) as n from data_${environment}.outbox
      where event_type = 'form.released' and payload->>'formId' = $1`,
    [formId],
  );
  return Number(res.rows[0]?.n ?? "-1");
}

/**
 * Reset the installation to "no revision configured", which is the derived default. The
 * tables are append-only at the database, so the owner has to turn the guard off to clear
 * them; that no application role can do this is the property the guard exists for.
 */
async function clearWorkflow(): Promise<void> {
  for (const table of ["release_workflow_rules", "release_workflow_revisions"]) {
    await testDb.client.query(`alter table control.${table} disable trigger all`);
    await testDb.client.query(`delete from control.${table}`);
    await testDb.client.query(`alter table control.${table} enable trigger all`);
  }
}

const KEYS = (() => {
  let minted = 0;
  return (): string => {
    minted += 1;
    return `00000000-0000-4000-8000-${String(minted).padStart(12, "0")}`;
  };
})();

beforeAll(async () => {
  testDb = await startTestDb();
  for (const environment of LIVE_SET) {
    const pool = testDb.register(
      new Pool({ connectionString: testDb.connectionUri, options: searchPathOptions(environment) }),
      `${environment} pool`,
    );
    executors.set(environment, drizzle(pool, { schema }));
  }
  control = executors.get("test")!;

  await control
    .insert(authOrganization)
    .values({ id: OTHER_WORKSPACE, name: "batch-other", slug: "batch-other" })
    .onConflictDoNothing({ target: authOrganization.id });

  testAuthor = await persona("bEditor", [
    { roles: ["forms.editor"], environments: [] },
    { roles: ["forms.publisher"], environments: ["test"] },
  ]);
  prodPublisher = await persona("bApprover", [
    { roles: ["forms.publisher"], environments: ["prod"] },
  ]);
  secondProdPublisher = await persona("bSecond", [
    { roles: ["forms.publisher"], environments: ["prod"] },
  ]);
  prodAuthor = await persona("bPublisher", [
    { roles: ["forms.editor"], environments: [] },
    { roles: ["forms.publisher"], environments: [...LIVE_SET] },
  ]);
  claim = await seedAdminSession(control, {
    label: "bClaim",
    membership: false,
    siteAdministrator: true,
  });
  otherWorkspaceEditor = await persona("bOther", [
    { roles: ["forms.editor"], environments: [], workspaceId: OTHER_WORKSPACE },
    { roles: ["forms.publisher"], environments: [...LIVE_SET], workspaceId: OTHER_WORKSPACE },
  ]);
  const revoking = await persona("bRevocable", [
    { roles: ["forms.publisher"], environments: ["prod"] },
  ]);
  revocable = revoking;
  revocableGroupId = revoking.groupIds[0]!;

  oneGroupAuthor = await persona("bOneGroup", [
    { roles: ["forms.editor", "forms.publisher"], environments: ["test"] },
  ]);
  testPublisherOnly = await persona("bTestPublisher", [
    { roles: ["forms.publisher"], environments: ["test"] },
  ]);
  prodOnlyAuthor = await persona("bProdOnly", [
    { roles: ["forms.editor"], environments: [] },
    { roles: ["forms.publisher"], environments: ["prod"] },
  ]);

  const groups = {
    admin: [
      registerAdminAuth,
      registerRequestEnvironment,
      registerGrantCheck,
      registerAgentProvenance,
      registerForms,
      registerReleases,
      registerWorkspaces,
    ],
  };
  batchDeps = makeDeps({
    databases: databases(),
    env: validEnv({ QCMS_FLAG_AGENT_AUTHORING: "fake" }),
  });
  internalToken = internalTokenFor(batchDeps.config);
  app = createApp(batchDeps, MOUNTED, { groups });
  // A site whose only environment is prod: the same database, with this process serving
  // prod alone, which is what the floor reads.
  prodOnlyApp = createApp(
    makeDeps({ databases: databases(["prod"]), config: batchDeps.config }),
    MOUNTED,
    { groups },
  );
}, CONTAINER_BOOT_TIMEOUT_MS);

afterAll(async () => {
  await testDb?.teardown();
}, CONTAINER_BOOT_TIMEOUT_MS);

describe("the release-workflow configuration", () => {
  it("reports the derived default with no revision written, and no role sees it change", async () => {
    await clearWorkflow();
    const read = await call(testAuthor.token, "GET", "/release-workflow");
    expect(read.status).toBe(200);
    expect(read.body.revision).toBeNull();
    expect(read.body.source).toBe("default");
    const byName = new Map(
      (read.body.environments as { name: string }[]).map((row) => [row.name, row]),
    );
    expect(byName.get("prod")).toMatchObject({
      protected: true,
      requiresPriorReleaseIn: ["test"],
      allowsDraftPublish: false,
      allowsInBatch: true,
    });
    expect(byName.get("test")).toMatchObject({
      protected: false,
      requiresPriorReleaseIn: [],
      allowsDraftPublish: true,
    });
  });

  it("refuses the write to every grant and admits the installation claim alone", async () => {
    await clearWorkflow();
    for (const who of [testAuthor, prodPublisher, prodAuthor, otherWorkspaceEditor]) {
      const refused = await call(who.token, "PUT", "/release-workflow", {
        expectedRevision: null,
        rules: [],
      });
      expect(refused.status).toBe(403);
    }
    const written = await call(claim.token, "PUT", "/release-workflow", {
      expectedRevision: null,
      rules: [
        {
          environment: "prod",
          requiresPriorReleaseIn: ["test"],
          allowsDraftPublish: true,
          allowsInBatch: true,
        },
      ],
      note: "allow a combined publish into production",
    });
    expect(written.status).toBe(200);
    expect(written.body.revision).toBe(1);
    expect(written.body.source).toBe("configured");
    await clearWorkflow();
  });

  it("refuses the read to a caller holding no authoring role", async () => {
    const nobody = await seedAdminSession(control, {
      label: "bNobody",
      grants: [],
      owner: false,
    });
    expect((await call(nobody.token, "GET", "/release-workflow")).status).toBe(403);
  });

  it("refuses an unserved name, a self-reference, a duplicate and a cycle", async () => {
    await clearWorkflow();
    const cases: { rules: unknown[]; environment: string }[] = [
      {
        rules: [
          {
            environment: "staging",
            requiresPriorReleaseIn: [],
            allowsDraftPublish: true,
            allowsInBatch: true,
          },
        ],
        environment: "staging",
      },
      {
        rules: [
          {
            environment: "prod",
            requiresPriorReleaseIn: ["prod"],
            allowsDraftPublish: false,
            allowsInBatch: true,
          },
        ],
        environment: "prod",
      },
      {
        rules: [
          {
            environment: "test",
            requiresPriorReleaseIn: [],
            allowsDraftPublish: true,
            allowsInBatch: true,
          },
          {
            environment: "test",
            requiresPriorReleaseIn: [],
            allowsDraftPublish: true,
            allowsInBatch: true,
          },
        ],
        environment: "test",
      },
      {
        rules: [
          {
            environment: "test",
            requiresPriorReleaseIn: ["prod"],
            allowsDraftPublish: true,
            allowsInBatch: true,
          },
          {
            environment: "prod",
            requiresPriorReleaseIn: ["test"],
            allowsDraftPublish: false,
            allowsInBatch: true,
          },
        ],
        environment: "test",
      },
    ];
    for (const one of cases) {
      const refused = await call(claim.token, "PUT", "/release-workflow", {
        expectedRevision: null,
        rules: one.rules,
      });
      expect(codeOf(refused.body)).toBe("WORKFLOW_RULE_INVALID");
      expect(
        (refused.body as { error: { details: { environment: string } } }).error.details.environment,
      ).toBe(one.environment);
    }
    const read = await call(testAuthor.token, "GET", "/release-workflow");
    expect(read.body.revision).toBeNull();
  });

  it("refuses a stale expectation rather than overwriting another account's revision", async () => {
    await clearWorkflow();
    const first = await call(claim.token, "PUT", "/release-workflow", {
      expectedRevision: null,
      rules: [],
    });
    expect(first.status).toBe(200);
    const stale = await call(claim.token, "PUT", "/release-workflow", {
      expectedRevision: null,
      rules: [],
    });
    expect(stale.status).toBe(409);
    expect(codeOf(stale.body)).toBe("WORKFLOW_REVISION_STALE");
    await clearWorkflow();
  });

  it("answers the loser of a concurrent write with the same 409, never a 500", async () => {
    await clearWorkflow();
    const write = async (): Promise<{ status: number; body: Record<string, unknown> }> =>
      call(claim.token, "PUT", "/release-workflow", { expectedRevision: null, rules: [] });
    // Both read "no revision" before either inserts, so one of them meets the primary key
    // rather than the stale read. The answer has to be the same either way.
    const [first, second] = await Promise.all([write(), write()]);
    const statuses = [first.status, second.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);
    const loser = first.status === 409 ? first : second;
    expect(codeOf(loser.body)).toBe("WORKFLOW_REVISION_STALE");

    const read = await call(testAuthor.token, "GET", "/release-workflow");
    expect(read.body.revision).toBe(1);
    await clearWorkflow();
  });

  it("writes one access-audit setting row per active workspace, naming no content", async () => {
    await clearWorkflow();
    const before = await listAccessAudit(control, SEED_WORKSPACE_ID, { kind: "setting" });
    const written = await call(claim.token, "PUT", "/release-workflow", {
      expectedRevision: null,
      rules: [
        {
          environment: "prod",
          requiresPriorReleaseIn: ["test"],
          allowsDraftPublish: false,
          allowsInBatch: false,
        },
      ],
    });
    expect(written.status).toBe(200);
    const after = await listAccessAudit(control, SEED_WORKSPACE_ID, { kind: "setting" });
    const added = after.rows.filter((row) => !before.rows.some((old) => old.id === row.id));
    expect(added).toHaveLength(1);
    expect(added[0]?.detail).toContain("setting=releaseWorkflow");
    expect(added[0]?.detail).toContain("prod:after=test");
    expect(added[0]?.environment).toBeNull();
    expect(added[0]?.formId).toBeNull();
    const other = await listAccessAudit(control, OTHER_WORKSPACE, { kind: "setting" });
    expect(other.rows.length).toBeGreaterThan(0);
    await clearWorkflow();
  });

  it("records the rules as enforced, so a revision leaving prod open still audits the floor", async () => {
    await clearWorkflow();
    const before = await listAccessAudit(control, SEED_WORKSPACE_ID, { kind: "setting" });
    const written = await call(claim.token, "PUT", "/release-workflow", {
      expectedRevision: null,
      rules: [
        {
          environment: "prod",
          requiresPriorReleaseIn: [],
          allowsDraftPublish: true,
          allowsInBatch: true,
        },
      ],
    });
    expect(written.status).toBe(200);
    const after = await listAccessAudit(control, SEED_WORKSPACE_ID, { kind: "setting" });
    const added = after.rows.filter((row) => !before.rows.some((old) => old.id === row.id));
    expect(added).toHaveLength(1);
    expect(added[0]?.detail).toContain("prod:after=test");
    expect(added[0]?.detail).toContain("draft=false");
    await clearWorkflow();
  });

  it("is append-only at the database, so a rule change cannot rewrite history", async () => {
    await clearWorkflow();
    expect(
      (
        await call(claim.token, "PUT", "/release-workflow", {
          expectedRevision: null,
          rules: [],
        })
      ).status,
    ).toBe(200);
    await expect(
      testDb.client.query(`update control.release_workflow_revisions set note = 'edited'`),
    ).rejects.toThrow(/append-only/);
    await expect(
      testDb.client.query(`delete from control.release_workflow_revisions`),
    ).rejects.toThrow(/append-only/);
    await clearWorkflow();
  });
});

describe("every destination is authorised on its own", () => {
  it("refuses a publisher scoped to test the production half of a crafted batch", async () => {
    const formId = await seedForm(1);
    await insertFormRelease(control, {
      formId,
      environment: "test",
      version: 1,
      releasedBy: "au_seed",
    });
    const refused = await call(testAuthor.token, "POST", `/forms/${formId}/release-batch`, {
      idempotencyKey: KEYS(),
      expectedWorkflowRevision: null,
      source: { kind: "version", version: 1 },
      targets: [
        { environment: "test", expectedSequence: 1 },
        { environment: "prod", expectedSequence: null },
      ],
    });
    expect(refused.status).toBe(403);
    expect(refused.body).not.toHaveProperty("releases");
    // Not even the first destination: the refusal lands before the transaction opens.
    expect((await listFormReleases(control, formId, "test")).length).toBe(1);
    expect(await releasedEvents("prod", formId)).toBe(0);
  });

  it("refuses the same account a direct production release and a single-target batch", async () => {
    const formId = await seedForm(1);
    await insertFormRelease(control, {
      formId,
      environment: "test",
      version: 1,
      releasedBy: "au_seed",
    });
    const direct = await call(testAuthor.token, "POST", `/forms/${formId}/releases`, {
      environment: "prod",
      version: 1,
    });
    expect(direct.status).toBe(403);
    const batch = await call(testAuthor.token, "POST", `/forms/${formId}/release-batch`, {
      idempotencyKey: KEYS(),
      expectedWorkflowRevision: null,
      source: { kind: "version", version: 1 },
      targets: [{ environment: "prod", expectedSequence: null }],
    });
    expect(batch.status).toBe(403);
    expect(await listFormReleases(control, formId, "prod")).toEqual([]);
  });

  it("refuses a publisher without Edit forms the publish half, draft and all", async () => {
    const formId = await seedForm(0);
    const revision = await saveDraft(testAuthor.token, formId);
    for (const environment of ["prod", "test"]) {
      const refused = await call(prodPublisher.token, "POST", `/forms/${formId}/publish-batch`, {
        idempotencyKey: KEYS(),
        expectedWorkflowRevision: null,
        source: { kind: "draft", draftRevision: revision },
        targets: [{ environment, expectedSequence: null }],
      });
      expect(refused.status).toBe(403);
    }
    // Nor the version-without-releasing case, which is `form: publish` by itself.
    const alone = await call(prodPublisher.token, "POST", `/forms/${formId}/publish-batch`, {
      idempotencyKey: KEYS(),
      expectedWorkflowRevision: null,
      source: { kind: "draft", draftRevision: revision },
      targets: [],
    });
    expect(alone.status).toBe(403);
    expect(await listFormVersions(control, formId)).toEqual([]);
    expect(await getDraft(control, formId)).toBeDefined();
  });

  it("publishes a version without releasing it when no destination is named", async () => {
    const formId = await seedForm(0);
    const revision = await saveDraft(testAuthor.token, formId);
    const done = await call(testAuthor.token, "POST", `/forms/${formId}/publish-batch`, {
      idempotencyKey: KEYS(),
      expectedWorkflowRevision: null,
      source: { kind: "draft", draftRevision: revision },
      targets: [],
    });
    expect(done.status).toBe(200);
    expect(done.body.version).toBe(1);
    expect(done.body.releases).toEqual([]);
    expect(await listFormVersions(control, formId)).toHaveLength(1);
    expect(await listFormReleases(control, formId)).toEqual([]);
    expect(await releasedEvents("test", formId)).toBe(0);
  });

  it("refuses an empty destination list on a batch whose only cell is environment-scoped", async () => {
    const formId = await seedForm(1);
    const refused = await call(prodPublisher.token, "POST", `/forms/${formId}/release-batch`, {
      idempotencyKey: KEYS(),
      expectedWorkflowRevision: null,
      source: { kind: "version", version: 1 },
      targets: [],
    });
    expect(refused.status).toBe(400);
  });

  it("refuses a grant held in another workspace, whatever its environment scope", async () => {
    const formId = await seedForm(1);
    const refused = await call(
      otherWorkspaceEditor.token,
      "POST",
      `/forms/${formId}/release-batch`,
      {
        idempotencyKey: KEYS(),
        expectedWorkflowRevision: null,
        source: { kind: "version", version: 1 },
        targets: [{ environment: "test", expectedSequence: null }],
      },
    );
    expect(refused.status).toBe(403);
    expect(await listFormReleases(control, formId)).toEqual([]);
  });

  it("refuses a confirmation whose grant was revoked after the review", async () => {
    const formId = await seedForm(1);
    await insertFormRelease(control, {
      formId,
      environment: "test",
      version: 1,
      releasedBy: "au_seed",
    });
    const review = await call(revocable.token, "POST", `/forms/${formId}/release-review`, {
      source: { kind: "version", version: 1 },
    });
    expect(review.status).toBe(200);
    await deleteAccessGroup(control, revocableGroupId);
    const refused = await call(revocable.token, "POST", `/forms/${formId}/release-batch`, {
      idempotencyKey: KEYS(),
      expectedWorkflowRevision: null,
      source: { kind: "version", version: 1 },
      targets: [{ environment: "prod", expectedSequence: null }],
    });
    expect(refused.status).toBe(403);
    expect(await listFormReleases(control, formId, "prod")).toEqual([]);
    expect(await releasedEvents("prod", formId)).toBe(0);
  });
});

describe("the second-person rule holds through the batch", () => {
  it("refuses the publishing account and records the second one otherwise", async () => {
    await setRequireSecondApprover(control, SEED_WORKSPACE_ID, true);
    try {
      const formId = await seedForm(1, { publishedBy: prodPublisher.userId });
      await insertFormRelease(control, {
        formId,
        environment: "test",
        version: 1,
        releasedBy: "au_seed",
      });
      const self = await call(prodPublisher.token, "POST", `/forms/${formId}/release-batch`, {
        idempotencyKey: KEYS(),
        expectedWorkflowRevision: null,
        source: { kind: "version", version: 1 },
        targets: [{ environment: "prod", expectedSequence: null }],
      });
      expect(self.status).toBe(403);
      expect(codeOf(self.body)).toBe("APPROVER_IS_AUTHOR");
      expect(await listFormReleases(control, formId, "prod")).toEqual([]);

      const second = await call(
        secondProdPublisher.token,
        "POST",
        `/forms/${formId}/release-batch`,
        {
          idempotencyKey: KEYS(),
          expectedWorkflowRevision: null,
          source: { kind: "version", version: 1 },
          targets: [{ environment: "prod", expectedSequence: null }],
        },
      );
      expect(second.status).toBe(200);
      expect((second.body.releases as { approvedBy: string }[])[0]?.approvedBy).toBe(
        secondProdPublisher.userId,
      );
    } finally {
      await setRequireSecondApprover(control, SEED_WORKSPACE_ID, false);
    }
  });

  it("reports that refusal in the review, before anything is confirmed", async () => {
    await clearWorkflow();
    await setRequireSecondApprover(control, SEED_WORKSPACE_ID, true);
    try {
      const formId = await seedForm(0);
      await saveDraft(prodAuthor.token, formId);
      const review = await call(prodAuthor.token, "POST", `/forms/${formId}/release-review`, {
        source: { kind: "draft" },
      });
      expect(review.status).toBe(200);
      const targets = review.body.targets as {
        environment: string;
        blockers: { code: string }[];
        twoPerson: { refusedAsAuthor: boolean };
      }[];
      const prod = targets.find((target) => target.environment === "prod");
      // The publisher of a draft frozen in the confirmation is the confirming account, so
      // the rule refuses the destination whatever the workflow allows. The wizard disables
      // it with this reason rather than letting the operator meet a 403.
      expect(prod?.twoPerson.refusedAsAuthor).toBe(true);
      expect(prod?.blockers.map((blocker) => blocker.code)).toContain("APPROVER_IS_AUTHOR");
    } finally {
      await setRequireSecondApprover(control, SEED_WORKSPACE_ID, false);
      await clearWorkflow();
    }
  });
});

describe("one confirmation is one transaction", () => {
  it("freezes one snapshot, and writes nothing when prod is named beside test", async () => {
    const formId = await seedForm(0);
    const revision = await saveDraft(prodAuthor.token, formId);
    const refused = await call(prodAuthor.token, "POST", `/forms/${formId}/publish-batch`, {
      idempotencyKey: KEYS(),
      expectedWorkflowRevision: null,
      source: { kind: "draft", draftRevision: revision },
      targets: [
        { environment: "test", expectedSequence: null },
        { environment: "prod", expectedSequence: null },
      ],
    });
    expect(refused.status).toBe(409);
    expect(codeOf(refused.body)).toBe("TEST_RELEASE_REQUIRED");
    expect(await listFormVersions(control, formId)).toEqual([]);
    expect(await releasedEvents("test", formId)).toBe(0);

    const done = await call(prodAuthor.token, "POST", `/forms/${formId}/publish-batch`, {
      idempotencyKey: KEYS(),
      expectedWorkflowRevision: null,
      source: { kind: "draft", draftRevision: revision },
      targets: [{ environment: "test", expectedSequence: null }],
    });
    expect(done.status).toBe(200);
    expect(await listFormVersions(control, formId)).toHaveLength(1);
    expect(done.body.version).toBe(1);
    expect(done.body.froze).toBe(true);
    expect(await getDraft(control, formId)).toBeUndefined();
    expect(await releasedEvents("test", formId)).toBe(1);
    expect(await releasedEvents("prod", formId)).toBe(0);
  });

  it("writes nothing when a destination the workflow keeps out of a batch is named", async () => {
    await clearWorkflow();
    expect(
      (
        await call(claim.token, "PUT", "/release-workflow", {
          expectedRevision: null,
          rules: [
            {
              environment: "prod",
              requiresPriorReleaseIn: [],
              allowsDraftPublish: true,
              allowsInBatch: false,
            },
          ],
        })
      ).status,
    ).toBe(200);
    try {
      const formId = await seedForm(1);
      const refused = await call(prodAuthor.token, "POST", `/forms/${formId}/release-batch`, {
        idempotencyKey: KEYS(),
        expectedWorkflowRevision: 1,
        source: { kind: "version", version: 1 },
        targets: [
          { environment: "test", expectedSequence: null },
          { environment: "prod", expectedSequence: null },
        ],
      });
      expect(refused.status).toBe(409);
      expect(codeOf(refused.body)).toBe("BATCH_NOT_ALLOWED");
      expect(await listFormReleases(control, formId)).toEqual([]);
      expect(await releasedEvents("test", formId)).toBe(0);
    } finally {
      await clearWorkflow();
    }
  });

  it("refuses a workflow revision written between the review and the confirmation", async () => {
    await clearWorkflow();
    const formId = await seedForm(1);
    const refusedAfter = async (): Promise<{ status: number; body: Record<string, unknown> }> =>
      call(testAuthor.token, "POST", `/forms/${formId}/release-batch`, {
        idempotencyKey: KEYS(),
        expectedWorkflowRevision: null,
        source: { kind: "version", version: 1 },
        targets: [{ environment: "test", expectedSequence: null }],
      });
    expect(
      (
        await call(claim.token, "PUT", "/release-workflow", {
          expectedRevision: null,
          rules: [],
        })
      ).status,
    ).toBe(200);
    try {
      const refused = await refusedAfter();
      expect(refused.status).toBe(409);
      expect(codeOf(refused.body)).toBe("STALE_REVIEW");
      expect((refused.body as { error: { details: { field: string } } }).error.details.field).toBe(
        "workflowRevision",
      );
      expect(await listFormReleases(control, formId)).toEqual([]);
    } finally {
      await clearWorkflow();
    }
  });

  it("refuses a draft saved between the review and the confirmation", async () => {
    const formId = await seedForm(0);
    const revision = await saveDraft(testAuthor.token, formId);
    await saveDraft(testAuthor.token, formId);
    const refused = await call(testAuthor.token, "POST", `/forms/${formId}/publish-batch`, {
      idempotencyKey: KEYS(),
      expectedWorkflowRevision: null,
      source: { kind: "draft", draftRevision: revision },
      targets: [{ environment: "test", expectedSequence: null }],
    });
    expect(refused.status).toBe(409);
    expect(codeOf(refused.body)).toBe("STALE_REVIEW");
    expect(await listFormVersions(control, formId)).toEqual([]);
    expect(await getDraft(control, formId)).toBeDefined();
  });

  it("refuses a destination whose closed state changed, which the sequence carries", async () => {
    const formId = await seedForm(2);
    await insertFormRelease(control, {
      formId,
      environment: "test",
      version: 1,
      releasedBy: "au_seed",
    });
    const review = await call(testAuthor.token, "POST", `/forms/${formId}/release-review`, {
      source: { kind: "version", version: 2 },
    });
    const target = (review.body.targets as { environment: string; currentSequence: number }[]).find(
      (one) => one.environment === "test",
    );
    expect(target?.currentSequence).toBe(1);
    // A close appends a row, so the sequence the review reported is no longer the newest.
    expect(
      (
        await call(testAuthor.token, "POST", `/forms/${formId}/close`, {
          environment: "test",
        })
      ).status,
    ).toBe(200);
    const refused = await call(testAuthor.token, "POST", `/forms/${formId}/release-batch`, {
      idempotencyKey: KEYS(),
      expectedWorkflowRevision: null,
      source: { kind: "version", version: 2 },
      targets: [{ environment: "test", expectedSequence: 1 }],
    });
    expect(refused.status).toBe(409);
    expect(codeOf(refused.body)).toBe("STALE_REVIEW");
    expect(
      (refused.body as { error: { details: { environment: string } } }).error.details.environment,
    ).toBe("test");
    expect((await listFormReleases(control, formId, "test")).length).toBe(2);

    // And the same confirmation carrying the new sequence succeeds without reopening it.
    const done = await call(testAuthor.token, "POST", `/forms/${formId}/release-batch`, {
      idempotencyKey: KEYS(),
      expectedWorkflowRevision: null,
      source: { kind: "version", version: 2 },
      targets: [{ environment: "test", expectedSequence: 2 }],
    });
    expect(done.status).toBe(200);
    expect((done.body.releases as { closed: boolean }[])[0]?.closed).toBe(true);
  });

  it("refuses a production candidate with no prior release, writing nothing", async () => {
    const formId = await seedForm(1);
    const refused = await call(prodPublisher.token, "POST", `/forms/${formId}/release-batch`, {
      idempotencyKey: KEYS(),
      expectedWorkflowRevision: null,
      source: { kind: "version", version: 1 },
      targets: [{ environment: "prod", expectedSequence: null }],
    });
    expect(refused.status).toBe(409);
    expect(codeOf(refused.body)).toBe("TEST_RELEASE_REQUIRED");
    expect(await listFormReleases(control, formId)).toEqual([]);
  });

  it("names the configured code once a revision is written", async () => {
    await clearWorkflow();
    expect(
      (
        await call(claim.token, "PUT", "/release-workflow", {
          expectedRevision: null,
          rules: [
            {
              environment: "prod",
              requiresPriorReleaseIn: ["test"],
              allowsDraftPublish: false,
              allowsInBatch: true,
            },
          ],
        })
      ).status,
    ).toBe(200);
    try {
      const formId = await seedForm(1);
      const refused = await call(prodPublisher.token, "POST", `/forms/${formId}/release-batch`, {
        idempotencyKey: KEYS(),
        expectedWorkflowRevision: 1,
        source: { kind: "version", version: 1 },
        targets: [{ environment: "prod", expectedSequence: null }],
      });
      expect(codeOf(refused.body)).toBe("PRIOR_RELEASE_REQUIRED");
      const review = await call(prodPublisher.token, "POST", `/forms/${formId}/release-review`, {
        source: { kind: "version", version: 1 },
      });
      expect(review.body.workflowSource).toBe("configured");
      expect(review.body.workflowRevision).toBe(1);
      expect(
        (review.body.targets as { blockers: { code: string }[] }[])[0]?.blockers.map(
          (blocker) => blocker.code,
        ),
      ).toEqual(["PRIOR_RELEASE_REQUIRED"]);
    } finally {
      await clearWorkflow();
    }
  });

  it("applies the same draft rule to the older publish-and-release route", async () => {
    await clearWorkflow();
    // `test` refuses a combined publish. The older single-destination route must not be a
    // way round that.
    expect(
      (
        await call(claim.token, "PUT", "/release-workflow", {
          expectedRevision: null,
          rules: [
            {
              environment: "test",
              requiresPriorReleaseIn: [],
              allowsDraftPublish: false,
              allowsInBatch: true,
            },
          ],
        })
      ).status,
    ).toBe(200);
    try {
      const formId = await seedForm(0);
      await saveDraft(testAuthor.token, formId);
      const refused = await call(testAuthor.token, "POST", `/forms/${formId}/publish-and-release`, {
        environment: "test",
      });
      expect(refused.status).toBe(409);
      expect(codeOf(refused.body)).toBe("DRAFT_PUBLISH_NOT_ALLOWED");
      expect(await listFormVersions(control, formId)).toEqual([]);
      expect(await listFormReleases(control, formId)).toEqual([]);
      expect(await getDraft(control, formId)).toBeDefined();
      expect(await releasedEvents("test", formId)).toBe(0);

      const batch = await call(testAuthor.token, "POST", `/forms/${formId}/publish-batch`, {
        idempotencyKey: KEYS(),
        expectedWorkflowRevision: 1,
        source: { kind: "draft", draftRevision: (await getDraft(control, formId))!.revision },
        targets: [{ environment: "test", expectedSequence: null }],
      });
      expect(codeOf(batch.body)).toBe("DRAFT_PUBLISH_NOT_ALLOWED");
      expect(await listFormVersions(control, formId)).toEqual([]);
    } finally {
      await clearWorkflow();
    }
  });

  it("still allows publish-and-release where the configured rule asks for nothing", async () => {
    await clearWorkflow();
    expect(
      (
        await call(claim.token, "PUT", "/release-workflow", {
          expectedRevision: null,
          rules: [
            {
              environment: "test",
              requiresPriorReleaseIn: [],
              allowsDraftPublish: true,
              allowsInBatch: true,
            },
          ],
        })
      ).status,
    ).toBe(200);
    try {
      const formId = await seedForm(0);
      await saveDraft(testAuthor.token, formId);
      const done = await call(testAuthor.token, "POST", `/forms/${formId}/publish-and-release`, {
        environment: "test",
      });
      expect(done.status).toBe(200);
      expect(await listFormVersions(control, formId)).toHaveLength(1);
      expect((await listFormReleases(control, formId, "test")).length).toBe(1);
    } finally {
      await clearWorkflow();
    }
  });

  it("rolls the whole act back when the outbox write fails", async () => {
    const formId = await seedForm(0);
    const revision = await saveDraft(testAuthor.token, formId);
    await testDb.client.query(
      `create function data_test.refuse_outbox() returns trigger as $$
        begin raise exception 'outbox refused'; end; $$ language plpgsql`,
    );
    await testDb.client.query(
      `create trigger refuse_outbox before insert on data_test.outbox
         for each row execute function data_test.refuse_outbox()`,
    );
    try {
      const failed = await call(testAuthor.token, "POST", `/forms/${formId}/publish-batch`, {
        idempotencyKey: KEYS(),
        expectedWorkflowRevision: null,
        source: { kind: "draft", draftRevision: revision },
        targets: [{ environment: "test", expectedSequence: null }],
      });
      expect(failed.status).toBe(500);
      // No snapshot, no release row, no consumed draft: the version and the event commit
      // or roll back together.
      expect(await listFormVersions(control, formId)).toEqual([]);
      expect(await listFormReleases(control, formId)).toEqual([]);
      expect(await getDraft(control, formId)).toBeDefined();
    } finally {
      await testDb.client.query(`drop trigger refuse_outbox on data_test.outbox`);
      await testDb.client.query(`drop function data_test.refuse_outbox()`);
    }
  });

  it("refuses the same version already released there, and a destination named twice", async () => {
    const formId = await seedForm(1);
    await insertFormRelease(control, {
      formId,
      environment: "test",
      version: 1,
      releasedBy: "au_seed",
    });
    const already = await call(testAuthor.token, "POST", `/forms/${formId}/release-batch`, {
      idempotencyKey: KEYS(),
      expectedWorkflowRevision: null,
      source: { kind: "version", version: 1 },
      targets: [{ environment: "test", expectedSequence: 1 }],
    });
    expect(codeOf(already.body)).toBe("ALREADY_RELEASED");
    const twice = await call(testAuthor.token, "POST", `/forms/${formId}/release-batch`, {
      idempotencyKey: KEYS(),
      expectedWorkflowRevision: null,
      source: { kind: "version", version: 1 },
      targets: [
        { environment: "test", expectedSequence: 1 },
        { environment: "test", expectedSequence: 1 },
      ],
    });
    expect(codeOf(twice.body)).toBe("DUPLICATE_TARGET");
  });
});

/** Every prod rule a revision could hold here, the ones that try to lift the floor included. */
const PROD_RULES = [[], ["test"]].flatMap((requiresPriorReleaseIn) =>
  [true, false].flatMap((allowsDraftPublish) =>
    [true, false].map((allowsInBatch) => ({
      environment: "prod",
      requiresPriorReleaseIn,
      allowsDraftPublish,
      allowsInBatch,
    })),
  ),
);

const CONFIGURATIONS: (readonly unknown[] | undefined)[] = [
  undefined,
  [],
  ...PROD_RULES.map((rule) => [rule]),
];

async function configure(rules: readonly unknown[] | undefined): Promise<number | null> {
  await clearWorkflow();
  if (rules === undefined) return null;
  const written = await call(claim.token, "PUT", "/release-workflow", {
    expectedRevision: null,
    rules,
  });
  expect(written.status, JSON.stringify(written.body)).toBe(200);
  return 1;
}

describe("the single Publish step", () => {
  it("publishes a draft to test for Edit forms and Publish forms there, through one group or two (criterion 5)", async () => {
    for (const who of [testAuthor, oneGroupAuthor]) {
      const formId = await seedForm(0);
      const revision = await saveDraft(who.token, formId);
      const done = await call(who.token, "POST", `/forms/${formId}/publish-batch`, {
        idempotencyKey: KEYS(),
        expectedWorkflowRevision: null,
        source: { kind: "draft", draftRevision: revision },
        targets: [{ environment: "test", expectedSequence: null }],
      });
      expect(done.status, JSON.stringify(done.body)).toBe(200);
      expect(done.body.froze).toBe(true);
      expect((await listFormReleases(control, formId, "test"))[0]?.version).toBe(1);
    }
  });

  it("refuses a Publish-only holder a draft, freezing nothing", async () => {
    const formId = await seedForm(0);
    const revision = await saveDraft(testAuthor.token, formId);
    const refused = await call(testPublisherOnly.token, "POST", `/forms/${formId}/publish-batch`, {
      idempotencyKey: KEYS(),
      expectedWorkflowRevision: null,
      source: { kind: "draft", draftRevision: revision },
      targets: [{ environment: "test", expectedSequence: null }],
    });
    expect(refused.status).toBe(403);
    expect(await listFormVersions(control, formId)).toEqual([]);
    expect(await getDraft(control, formId)).toBeDefined();
  });

  it("refuses a draft straight to prod under every workflow configuration (criterion 7)", async () => {
    for (const rules of CONFIGURATIONS) {
      const label = JSON.stringify(rules);
      const expectedWorkflowRevision = await configure(rules);
      try {
        const read = await call(testAuthor.token, "GET", "/release-workflow");
        const prodRule = (read.body.environments as { name: string }[]).find(
          (row) => row.name === "prod",
        );
        expect(prodRule, label).toMatchObject({ allowsDraftPublish: false });

        const formId = await seedForm(0);
        const revision = await saveDraft(prodAuthor.token, formId);
        const review = await call(prodAuthor.token, "POST", `/forms/${formId}/release-review`, {
          source: { kind: "draft" },
        });
        expect(review.body.productionFloor, label).toBe(true);
        const prod = (review.body.targets as { environment: string; blockers: unknown[] }[]).find(
          (target) => target.environment === "prod",
        );
        expect(prod?.blockers.length, label).toBeGreaterThan(0);

        const batch = await call(prodAuthor.token, "POST", `/forms/${formId}/publish-batch`, {
          idempotencyKey: KEYS(),
          expectedWorkflowRevision,
          source: { kind: "draft", draftRevision: revision },
          targets: [{ environment: "prod", expectedSequence: null }],
        });
        expect(batch.status, label).toBe(409);
        const single = await call(
          prodAuthor.token,
          "POST",
          `/forms/${formId}/publish-and-release`,
          { environment: "prod" },
        );
        expect(single.status, label).toBe(409);

        expect(await listFormVersions(control, formId), label).toEqual([]);
        expect(await listFormReleases(control, formId), label).toEqual([]);
        expect(await getDraft(control, formId), label).toBeDefined();
        expect(await releasedEvents("prod", formId), label).toBe(0);
      } finally {
        await clearWorkflow();
      }
    }
  }, 60_000);

  it("refuses prod a version live nowhere under every configuration, and takes one live in test", async () => {
    for (const rules of CONFIGURATIONS) {
      const label = JSON.stringify(rules);
      const expectedWorkflowRevision = await configure(rules);
      try {
        const formId = await seedForm(1);
        const release = {
          expectedWorkflowRevision,
          source: { kind: "version", version: 1 },
          targets: [{ environment: "prod", expectedSequence: null }],
        };
        const refused = await call(prodPublisher.token, "POST", `/forms/${formId}/release-batch`, {
          idempotencyKey: KEYS(),
          ...release,
        });
        expect(refused.status, label).toBe(409);
        expect(await listFormReleases(control, formId), label).toEqual([]);

        await insertFormRelease(control, {
          formId,
          environment: "test",
          version: 1,
          releasedBy: "au_seed",
        });
        const done = await call(prodPublisher.token, "POST", `/forms/${formId}/release-batch`, {
          idempotencyKey: KEYS(),
          ...release,
        });
        expect(done.status, label).toBe(200);
        expect(done.body.froze, label).toBe(false);
      } finally {
        await clearWorkflow();
      }
    }
  }, 60_000);

  it("refuses a rule that would leave test reachable only through prod", async () => {
    await clearWorkflow();
    const refused = await call(claim.token, "PUT", "/release-workflow", {
      expectedRevision: null,
      rules: [
        {
          environment: "test",
          requiresPriorReleaseIn: ["prod"],
          allowsDraftPublish: true,
          allowsInBatch: true,
        },
      ],
    });
    expect(codeOf(refused.body)).toBe("WORKFLOW_RULE_INVALID");
    expect((await call(testAuthor.token, "GET", "/release-workflow")).body.revision).toBeNull();
  });

  it("publishes an earlier version again as a rollback, freezing nothing (criterion 18)", async () => {
    const cases = [
      { who: testPublisherOnly, environment: "test" },
      { who: prodPublisher, environment: "prod" },
    ];
    for (const { who, environment } of cases) {
      const formId = await seedForm(2);
      for (const version of [1, 2]) {
        if (environment === "prod") {
          await insertFormRelease(control, {
            formId,
            environment: "test",
            version,
            releasedBy: "au_seed",
          });
        }
        await insertFormRelease(control, { formId, environment, version, releasedBy: "au_seed" });
      }
      const current = (await listFormReleases(control, formId, environment))[0]!;
      const done = await call(who.token, "POST", `/forms/${formId}/release-batch`, {
        idempotencyKey: KEYS(),
        expectedWorkflowRevision: null,
        source: { kind: "version", version: 1 },
        targets: [{ environment, expectedSequence: current.sequence }],
      });
      expect(done.status, JSON.stringify(done.body)).toBe(200);
      expect(done.body.froze).toBe(false);
      expect((done.body.releases as { rollback: boolean }[])[0]?.rollback).toBe(true);
      expect(await listFormVersions(control, formId)).toHaveLength(2);
      expect((await listFormReleases(control, formId, environment))[0]?.version).toBe(1);
    }
  });

  it("names only environments serving the version as sources, and refuses any other", async () => {
    const formId = await seedForm(2);
    await insertFormRelease(control, {
      formId,
      environment: "test",
      version: 1,
      releasedBy: "au_seed",
    });
    await insertFormRelease(control, {
      formId,
      environment: "test",
      version: 2,
      releasedBy: "au_seed",
    });

    const reviewOf = async (version: number) =>
      (
        (
          await call(prodPublisher.token, "POST", `/forms/${formId}/release-review`, {
            source: { kind: "version", version },
          })
        ).body as { targets: { environment: string; promotableFrom: string[] }[] }
      ).targets.find((target) => target.environment === "prod");
    expect((await reviewOf(1))?.promotableFrom).toEqual([]);
    expect((await reviewOf(2))?.promotableFrom).toEqual(["test"]);

    const stale = await call(prodPublisher.token, "POST", `/forms/${formId}/release-batch`, {
      idempotencyKey: KEYS(),
      expectedWorkflowRevision: null,
      source: { kind: "version", version: 1 },
      targets: [{ environment: "prod", expectedSequence: null, fromEnvironment: "test" }],
    });
    expect(stale.status).toBe(409);
    expect(codeOf(stale.body)).toBe("SOURCE_NOT_SERVING");
    expect(await listFormReleases(control, formId, "prod")).toEqual([]);

    const promoted = await call(prodPublisher.token, "POST", `/forms/${formId}/release-batch`, {
      idempotencyKey: KEYS(),
      expectedWorkflowRevision: null,
      source: { kind: "version", version: 2 },
      targets: [{ environment: "prod", expectedSequence: null, fromEnvironment: "test" }],
    });
    expect(promoted.status, JSON.stringify(promoted.body)).toBe(200);
    expect((await listFormReleases(control, formId, "prod"))[0]?.fromEnvironment).toBe("test");
  });

  it("refuses a source for a draft frozen in the same confirmation, freezing nothing", async () => {
    const formId = await seedForm(0);
    const draftRevision = await saveDraft(testAuthor.token, formId);
    const refused = await call(testAuthor.token, "POST", `/forms/${formId}/publish-batch`, {
      idempotencyKey: KEYS(),
      expectedWorkflowRevision: null,
      source: { kind: "draft", draftRevision },
      targets: [{ environment: "test", expectedSequence: null, fromEnvironment: "prod" }],
    });
    expect(refused.status).toBe(409);
    expect(codeOf(refused.body)).toBe("SOURCE_NOT_SERVING");
    expect(await listFormVersions(control, formId)).toHaveLength(0);
  });
});

describe("a site whose only environment is prod", () => {
  it("publishes a draft to prod at once with second approval off (criterion 8)", async () => {
    await clearWorkflow();
    const formId = await seedForm(0);
    const revision = await saveDraft(prodOnlyAuthor.token, formId);
    const review = await call(
      prodOnlyAuthor.token,
      "POST",
      `/forms/${formId}/release-review`,
      { source: { kind: "draft" } },
      prodOnlyApp,
    );
    expect(review.status).toBe(200);
    // The screens tell the two deployments apart by this flag, not by the target list.
    expect(review.body.productionFloor).toBe(false);
    expect(review.body.targets).toEqual([
      expect.objectContaining({ environment: "prod", blockers: [] }),
    ]);
    const done = await call(
      prodOnlyAuthor.token,
      "POST",
      `/forms/${formId}/publish-batch`,
      {
        idempotencyKey: KEYS(),
        expectedWorkflowRevision: null,
        source: { kind: "draft", draftRevision: revision },
        targets: [{ environment: "prod", expectedSequence: null }],
      },
      prodOnlyApp,
    );
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(done.body.froze).toBe(true);
    expect((await listFormReleases(control, formId, "prod"))[0]?.version).toBe(1);
    expect(await releasedEvents("prod", formId)).toBe(1);

    await saveDraft(prodOnlyAuthor.token, formId);
    const single = await call(
      prodOnlyAuthor.token,
      "POST",
      `/forms/${formId}/publish-and-release`,
      { environment: "prod" },
      prodOnlyApp,
    );
    expect(single.status, JSON.stringify(single.body)).toBe(200);
    expect((await listFormReleases(control, formId, "prod"))[0]?.version).toBe(2);
  });

  it("still refuses a Publish-only holder a draft", async () => {
    const formId = await seedForm(0);
    const revision = await saveDraft(prodOnlyAuthor.token, formId);
    const refused = await call(
      prodPublisher.token,
      "POST",
      `/forms/${formId}/publish-batch`,
      {
        idempotencyKey: KEYS(),
        expectedWorkflowRevision: null,
        source: { kind: "draft", draftRevision: revision },
        targets: [{ environment: "prod", expectedSequence: null }],
      },
      prodOnlyApp,
    );
    expect(refused.status).toBe(403);
    expect(await listFormVersions(control, formId)).toEqual([]);
  });
});

describe("a held draft publish on a site whose only environment is prod (criteria 31, 116)", () => {
  async function requestPublish(
    token: string,
    formId: FormId,
    revision: number,
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    return call(
      token,
      "POST",
      `/forms/${formId}/publish-batch`,
      {
        idempotencyKey: KEYS(),
        expectedWorkflowRevision: null,
        source: { kind: "draft", draftRevision: revision },
        targets: [{ environment: "prod", expectedSequence: null }],
      },
      prodOnlyApp,
    );
  }

  function requestIdOf(body: Record<string, unknown>): string {
    return (body as { request: { requestId: string } }).request.requestId;
  }

  async function decide(
    token: string,
    formId: FormId,
    requestId: string,
    act: "approve" | "reject",
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    return call(
      token,
      "POST",
      `/forms/${formId}/publish-requests/${requestId}/${act}?environment=prod`,
      undefined,
      prodOnlyApp,
    );
  }

  async function withRuleOn(run: () => Promise<void>): Promise<void> {
    await clearWorkflow();
    await setRequireSecondApprover(control, SEED_WORKSPACE_ID, true);
    try {
      await run();
    } finally {
      await setRequireSecondApprover(control, SEED_WORKSPACE_ID, false);
    }
  }

  it("names the requester and the decider to them and to Publish forms holders for prod only", async () => {
    await withRuleOn(async () => {
      const formId = await seedForm(0);
      const held = await requestPublish(
        prodOnlyAuthor.token,
        formId,
        await saveDraft(prodOnlyAuthor.token, formId),
      );
      expect(held.status, JSON.stringify(held.body)).toBe(202);
      const viewer = await persona("bNamesViewer", [{ roles: ["forms.viewer"], environments: [] }]);
      const names = await listDisplayNames(control, [prodOnlyAuthor.userId]);
      const authorName = names.get(prodOnlyAuthor.userId);
      expect(authorName).toBeDefined();

      const read = async (token: string) => {
        const listed = await call(
          token,
          "GET",
          `/forms/${formId}/publish-requests`,
          undefined,
          prodOnlyApp,
        );
        expect(listed.status, JSON.stringify(listed.body)).toBe(200);
        return (listed.body.requests as Record<string, unknown>[])[0];
      };
      expect(await read(prodOnlyAuthor.token)).toMatchObject({ requestedByName: authorName });
      expect(await read(prodPublisher.token)).toMatchObject({ requestedByName: authorName });
      const hidden = await read(viewer.token);
      expect(hidden).toMatchObject({ requestedByName: null, decidedByName: null });
      expect(JSON.stringify(hidden)).not.toContain("@");

      const rejected = await decide(prodPublisher.token, formId, requestIdOf(held.body), "reject");
      expect(rejected.status, JSON.stringify(rejected.body)).toBe(200);
      const approverName = (await listDisplayNames(control, [prodPublisher.userId])).get(
        prodPublisher.userId,
      );
      expect(await read(prodOnlyAuthor.token)).toMatchObject({
        requestedByName: authorName,
        decidedByName: approverName,
      });
      expect(await read(viewer.token)).toMatchObject({ decidedByName: null });
    });
  });

  it("freezes nothing until another Publish forms holder for prod approves, then records both", async () => {
    await withRuleOn(async () => {
      const formId = await seedForm(0);
      const revision = await saveDraft(prodOnlyAuthor.token, formId);
      const review = await call(
        prodOnlyAuthor.token,
        "POST",
        `/forms/${formId}/release-review`,
        { source: { kind: "draft" } },
        prodOnlyApp,
      );
      const target = (
        review.body.targets as {
          blockers: { code: string }[];
          twoPerson: { heldForApproval: boolean };
        }[]
      )[0];
      expect(target?.blockers).toEqual([]);
      expect(target?.twoPerson.heldForApproval).toBe(true);

      const held = await requestPublish(prodOnlyAuthor.token, formId, revision);
      expect(held.status, JSON.stringify(held.body)).toBe(202);
      expect(held.body.request).toMatchObject({
        kind: "draft-publish",
        scope: "workspace",
        target: formId,
        status: "pending",
        requestedBy: prodOnlyAuthor.userId,
        payload: { revision },
      });
      expect(await listFormVersions(control, formId)).toEqual([]);
      expect(await releasedEvents("prod", formId)).toBe(0);
      expect(await getDraft(control, formId)).toBeDefined();
      const requestId = requestIdOf(held.body);

      // The approver is shown the draft the request bound.
      const listed = await call(
        prodPublisher.token,
        "GET",
        `/forms/${formId}/publish-requests`,
        undefined,
        prodOnlyApp,
      );
      expect(listed.status, JSON.stringify(listed.body)).toBe(200);
      expect(listed.body.draft).toMatchObject({ revision, definition: { formId } });
      expect((listed.body.requests as { draftUnchanged: boolean }[])[0]?.draftUnchanged).toBe(true);

      const own = await decide(prodOnlyAuthor.token, formId, requestId, "approve");
      expect(own.status).toBe(409);
      expect(codeOf(own.body)).toBe("OWN_REQUEST");
      const nonHolder = await decide(testPublisherOnly.token, formId, requestId, "approve");
      expect(nonHolder.status).toBe(403);
      expect(await listFormVersions(control, formId)).toEqual([]);

      const approved = await decide(prodPublisher.token, formId, requestId, "approve");
      expect(approved.status, JSON.stringify(approved.body)).toBe(200);
      expect(approved.body.request).toMatchObject({
        status: "approved",
        decidedBy: prodPublisher.userId,
      });
      const versions = await listFormVersions(control, formId);
      expect(versions.map((row) => [row.version, row.publishedBy])).toEqual([
        [1, prodOnlyAuthor.userId],
      ]);
      const [release] = await listFormReleases(control, formId, "prod");
      expect(release).toMatchObject({ version: 1, approvedBy: prodPublisher.userId });
      expect(await releasedEvents("prod", formId)).toBe(1);
      expect(await getDraft(control, formId)).toBeUndefined();

      const again = await decide(secondProdPublisher.token, formId, requestId, "approve");
      expect(codeOf(again.body)).toBe("REQUEST_NOT_PENDING");

      // The requester froze version 1, so the rule refuses them publishing it to prod again.
      const second = await requestPublish(
        prodOnlyAuthor.token,
        formId,
        await saveDraft(prodOnlyAuthor.token, formId),
      );
      expect(second.status, JSON.stringify(second.body)).toBe(202);
      expect(
        (await decide(secondProdPublisher.token, formId, requestIdOf(second.body), "approve"))
          .status,
      ).toBe(200);
      const rollback = await call(
        prodOnlyAuthor.token,
        "POST",
        `/forms/${formId}/releases`,
        { environment: "prod", version: 1 },
        prodOnlyApp,
      );
      expect(rollback.status).toBe(403);
      expect(codeOf(rollback.body)).toBe("APPROVER_IS_AUTHOR");

      const kinds = (
        await listAccessAudit(control, SEED_WORKSPACE_ID, { kind: "approval", limit: 500 })
      ).rows
        .filter((row) => row.formId === formId)
        .map((row) => /act=(\w+)/u.exec(row.detail ?? "")?.[1]);
      kinds.sort();
      expect(kinds).toEqual(["approve", "approve", "request", "request"]);
    });
  });

  it("holds the combined publish-and-release route the same way", async () => {
    await withRuleOn(async () => {
      const formId = await seedForm(0);
      await saveDraft(prodOnlyAuthor.token, formId);
      const held = await call(
        prodOnlyAuthor.token,
        "POST",
        `/forms/${formId}/publish-and-release`,
        { environment: "prod" },
        prodOnlyApp,
      );
      expect(held.status, JSON.stringify(held.body)).toBe(202);
      expect(held.body.request).toMatchObject({ kind: "draft-publish", status: "pending" });
      expect(await listFormVersions(control, formId)).toEqual([]);
    });
  });

  it("refuses the approval after an appearance-only change (criterion 117)", async () => {
    await withRuleOn(async () => {
      const formId = await seedForm(0);
      const held = await requestPublish(
        prodOnlyAuthor.token,
        formId,
        await saveDraft(prodOnlyAuthor.token, formId),
      );
      expect(held.status, JSON.stringify(held.body)).toBe(202);

      // Nothing but the look changes, and the request is bound to the draft it froze.
      const look = appearanceFor("#1d4ed8");
      const changed = await saveAppearance(prodOnlyAuthor.token, formId, look);

      const refused = await decide(prodPublisher.token, formId, requestIdOf(held.body), "approve");
      expect(refused.status, JSON.stringify(refused.body)).toBe(409);
      expect(codeOf(refused.body)).toBe("DRAFT_CHANGED_SINCE_REQUEST");
      expect((refused.body as { error: { message: string } }).error.message).toBe(
        "This draft has changed since publishing was requested. Request publishing again.",
      );
      expect(await listFormVersions(control, formId)).toEqual([]);

      const listed = await call(
        prodPublisher.token,
        "GET",
        `/forms/${formId}/publish-requests`,
        undefined,
        prodOnlyApp,
      );
      expect((listed.body.requests as Record<string, unknown>[])[0]).toMatchObject({
        status: "lapsed",
      });

      // A new request on the changed draft is taken, and freezes the look with it.
      const renewed = await requestPublish(prodOnlyAuthor.token, formId, changed);
      expect(renewed.status, JSON.stringify(renewed.body)).toBe(202);
      const approved = await decide(
        prodPublisher.token,
        formId,
        requestIdOf(renewed.body),
        "approve",
      );
      expect(approved.status, JSON.stringify(approved.body)).toBe(200);
      expect((await getFormVersion(control, formId, 1))?.appearance).toStrictEqual(look);
    });
  });

  it("refuses the approval after a question change, ends the request, and takes a new one", async () => {
    await withRuleOn(async () => {
      const formId = await seedForm(0);
      const held = await requestPublish(
        prodOnlyAuthor.token,
        formId,
        await saveDraft(prodOnlyAuthor.token, formId),
      );
      expect(held.status).toBe(202);
      await saveDraft(prodOnlyAuthor.token, formId);

      const refused = await decide(prodPublisher.token, formId, requestIdOf(held.body), "approve");
      expect(refused.status).toBe(409);
      expect(codeOf(refused.body)).toBe("DRAFT_CHANGED_SINCE_REQUEST");
      expect((refused.body as { error: { message: string } }).error.message).toBe(
        "This draft has changed since publishing was requested. Request publishing again.",
      );
      expect(await listFormVersions(control, formId)).toEqual([]);

      const listed = await call(
        prodPublisher.token,
        "GET",
        `/forms/${formId}/publish-requests`,
        undefined,
        prodOnlyApp,
      );
      expect((listed.body.requests as Record<string, unknown>[])[0]).toMatchObject({
        status: "lapsed",
        decidedBy: prodPublisher.userId,
      });
      expect(listed.body.draft).toBeNull();

      // The approver who tried did not reject it, so the ending act is `lapsed`.
      const ending = (
        await listAccessAudit(control, SEED_WORKSPACE_ID, { kind: "approval", limit: 500 })
      ).rows.filter((row) => row.formId === formId);
      const acts = ending.map((row) => /act=(\w+)/u.exec(row.detail ?? "")?.[1]);
      expect(acts).toContain("lapsed");
      expect(acts).not.toContain("reject");
      expect(ending.find((row) => row.detail?.includes("act=lapsed") === true)?.actor).toBe(
        prodPublisher.userId,
      );

      const renewed = await requestPublish(
        prodOnlyAuthor.token,
        formId,
        (await getDraft(control, formId))!.revision,
      );
      expect(renewed.status, JSON.stringify(renewed.body)).toBe(202);
    });
  });

  it("ends the request once the form has moved to another workspace, freezing nothing (criterion 48)", async () => {
    const mover = await persona("bMover", [
      { roles: ["forms.editor"], environments: [] },
      { roles: ["forms.editor"], environments: [], workspaceId: OTHER_WORKSPACE },
    ]);
    await setMemberRole(control, SEED_WORKSPACE_ID, mover.userId, "forms.owner");
    await withRuleOn(async () => {
      const formId = await seedForm(0);
      const held = await requestPublish(
        prodOnlyAuthor.token,
        formId,
        await saveDraft(prodOnlyAuthor.token, formId),
      );
      expect(held.status, JSON.stringify(held.body)).toBe(202);
      const requestId = requestIdOf(held.body);

      // With the rule off the move applies at once rather than being held itself.
      await setRequireSecondApprover(control, SEED_WORKSPACE_ID, false);
      const moved = await call(
        mover.token,
        "POST",
        `/forms/${formId}/workspace`,
        { workspaceId: OTHER_WORKSPACE },
        prodOnlyApp,
      );
      expect(moved.status, JSON.stringify(moved.body)).toBe(200);

      const refused = await decide(otherWorkspaceEditor.token, formId, requestId, "approve");
      expect(refused.status, JSON.stringify(refused.body)).toBe(409);
      expect(codeOf(refused.body)).toBe("PUBLISH_FORM_LEFT_WORKSPACE");
      expect(await listFormVersions(control, formId)).toEqual([]);
      expect(await listFormReleases(control, formId, "prod")).toEqual([]);
      expect(await releasedEvents("prod", formId)).toBe(0);
      expect(await getDraft(control, formId)).toBeDefined();

      const listed = await call(
        otherWorkspaceEditor.token,
        "GET",
        `/forms/${formId}/publish-requests`,
        undefined,
        prodOnlyApp,
      );
      expect((listed.body.requests as Record<string, unknown>[])[0]).toMatchObject({
        requestId,
        status: "lapsed",
        decidedBy: otherWorkspaceEditor.userId,
      });
      const lapsed = (
        await listAccessAudit(control, SEED_WORKSPACE_ID, { kind: "approval", limit: 500 })
      ).rows.filter((row) => row.formId === formId && row.detail?.includes("act=lapsed") === true);
      expect(lapsed.map((row) => row.actor)).toEqual([otherWorkspaceEditor.userId]);
    });
  });

  it("leaves the request pending for a caller who may not approve it", async () => {
    await withRuleOn(async () => {
      const formId = await seedForm(0);
      const held = await requestPublish(
        prodOnlyAuthor.token,
        formId,
        await saveDraft(prodOnlyAuthor.token, formId),
      );
      expect(held.status, JSON.stringify(held.body)).toBe(202);
      const requestId = requestIdOf(held.body);
      await saveDraft(prodOnlyAuthor.token, formId);

      expect((await decide(testPublisherOnly.token, formId, requestId, "approve")).status).toBe(
        403,
      );
      const own = await decide(prodOnlyAuthor.token, formId, requestId, "approve");
      expect(own.status).toBe(409);
      expect(codeOf(own.body)).toBe("OWN_REQUEST");

      const listed = await call(
        prodPublisher.token,
        "GET",
        `/forms/${formId}/publish-requests`,
        undefined,
        prodOnlyApp,
      );
      expect((listed.body.requests as Record<string, unknown>[])[0]).toMatchObject({
        status: "pending",
        decidedBy: null,
      });
      const acts = (
        await listAccessAudit(control, SEED_WORKSPACE_ID, { kind: "approval", limit: 500 })
      ).rows
        .filter((row) => row.formId === formId)
        .map((row) => /act=(\w+)/u.exec(row.detail ?? "")?.[1]);
      expect(acts).toEqual(["request"]);
    });
  });

  it("binds the whole draft row, so a change to appearance alone refuses the approval", async () => {
    await withRuleOn(async () => {
      const formId = await seedForm(0);
      const held = await requestPublish(
        prodOnlyAuthor.token,
        formId,
        await saveDraft(prodOnlyAuthor.token, formId),
      );
      expect(held.status).toBe(202);
      // Written below the save path, revision untouched, so only the content hash can catch it.
      await testDb.client.query(
        `update control.form_drafts set appearance = '{"corners":"square"}'::jsonb where form_id = $1`,
        [formId],
      );
      const refused = await decide(prodPublisher.token, formId, requestIdOf(held.body), "approve");
      expect(codeOf(refused.body)).toBe("DRAFT_CHANGED_SINCE_REQUEST");
      expect(await listFormVersions(control, formId)).toEqual([]);
    });
  });

  it("refuses the approval once the requester lost Publish forms for prod", async () => {
    await withRuleOn(async () => {
      const losing = await persona("bLosing", [
        { roles: ["forms.editor"], environments: [] },
        { roles: ["forms.publisher"], environments: ["prod"] },
      ]);
      const formId = await seedForm(0);
      const held = await requestPublish(
        losing.token,
        formId,
        await saveDraft(losing.token, formId),
      );
      expect(held.status, JSON.stringify(held.body)).toBe(202);
      await deleteAccessGroup(control, losing.groupIds[1]!);

      const refused = await decide(prodPublisher.token, formId, requestIdOf(held.body), "approve");
      expect(refused.status).toBe(409);
      expect(codeOf(refused.body)).toBe("REQUESTER_CANNOT_PUBLISH");
      expect(await listFormVersions(control, formId)).toEqual([]);
    });
  });

  it("refuses the approval once the requester lost Edit forms", async () => {
    await withRuleOn(async () => {
      const losing = await persona("bLosingEditor", [
        { roles: ["forms.editor"], environments: [] },
        { roles: ["forms.publisher"], environments: ["prod"] },
      ]);
      const formId = await seedForm(0);
      const held = await requestPublish(
        losing.token,
        formId,
        await saveDraft(losing.token, formId),
      );
      expect(held.status, JSON.stringify(held.body)).toBe(202);
      await deleteAccessGroup(control, losing.groupIds[0]!);

      const refused = await decide(prodPublisher.token, formId, requestIdOf(held.body), "approve");
      expect(refused.status).toBe(409);
      expect(codeOf(refused.body)).toBe("REQUESTER_CANNOT_PUBLISH");
      expect(await listFormVersions(control, formId)).toEqual([]);
    });
  });

  it("records the assistant step that confirmed the hold", async () => {
    await withRuleOn(async () => {
      const formId = await seedForm(0);
      const revision = await saveDraft(prodOnlyAuthor.token, formId);
      const proposalId = "prp_batch_held";
      const token = await signProposalToken(batchDeps.config.keys.app, {
        sub: prodOnlyAuthor.userId,
        pid: proposalId,
        steps: [
          {
            kind: "form.publish",
            argsDigest: await argumentsDigest({ formId, environment: "prod" }),
            environment: "prod",
          },
        ],
        formId,
        issuedAt: batchDeps.clock.now(),
      });
      const held = await prodOnlyApp.request(`/admin/forms/${formId}/publish-batch`, {
        method: "POST",
        headers: {
          ...headers(prodOnlyAuthor.token),
          [PROPOSAL_HEADER]: token,
          [PROPOSAL_STEP_HEADER]: "0",
        },
        body: JSON.stringify({
          idempotencyKey: KEYS(),
          expectedWorkflowRevision: null,
          source: { kind: "draft", draftRevision: revision },
          targets: [{ environment: "prod", expectedSequence: null }],
        }),
      });
      const body = (await held.json()) as Record<string, unknown>;
      expect(held.status, JSON.stringify(body)).toBe(202);
      const rows = await testDb.client.query<{ kind: string; detail: string | null }>(
        `select kind, detail from control.agent_actions where proposal_id = $1`,
        [proposalId],
      );
      expect(rows.rows).toEqual([{ kind: "form.publish", detail: requestIdOf(body) }]);
      expect(await listFormVersions(control, formId)).toEqual([]);
    });
  });

  it("refuses a disabled holder's approval, and rejects with nothing frozen", async () => {
    await withRuleOn(async () => {
      const disabled = await persona("bDisabledApprover", [
        { roles: ["forms.publisher"], environments: ["prod"] },
      ]);
      const formId = await seedForm(0);
      const held = await requestPublish(
        prodOnlyAuthor.token,
        formId,
        await saveDraft(prodOnlyAuthor.token, formId),
      );
      const requestId = requestIdOf(held.body);
      await testDb.client.query(`update control."user" set "disabledAt" = now() where id = $1`, [
        disabled.userId,
      ]);
      const refused = await decide(disabled.token, formId, requestId, "approve");
      expect([401, 403]).toContain(refused.status);

      const rejected = await decide(prodPublisher.token, formId, requestId, "reject");
      expect(rejected.status, JSON.stringify(rejected.body)).toBe(200);
      expect(rejected.body.request).toMatchObject({ status: "rejected" });
      expect(await listFormVersions(control, formId)).toEqual([]);
      expect(codeOf((await decide(prodPublisher.token, formId, requestId, "approve")).body)).toBe(
        "REQUEST_NOT_PENDING",
      );
    });
  });

  it("refuses an approval after 7 days", async () => {
    await withRuleOn(async () => {
      const formId = await seedForm(0);
      const held = await requestPublish(
        prodOnlyAuthor.token,
        formId,
        await saveDraft(prodOnlyAuthor.token, formId),
      );
      const requestId = requestIdOf(held.body);
      await testDb.client.query(
        `update control.approval_requests
            set requested_at = requested_at - interval '8 days',
                expires_at = expires_at - interval '8 days'
          where request_id = $1`,
        [requestId],
      );
      const refused = await decide(prodPublisher.token, formId, requestId, "approve");
      expect(codeOf(refused.body)).toBe("REQUEST_EXPIRED");
      expect(await listFormVersions(control, formId)).toEqual([]);
    });
  });

  it("does not hold a draft publish on a site with a non-prod environment", async () => {
    await withRuleOn(async () => {
      const formId = await seedForm(0);
      const revision = await saveDraft(prodAuthor.token, formId);
      const refused = await call(prodAuthor.token, "POST", `/forms/${formId}/publish-batch`, {
        idempotencyKey: KEYS(),
        expectedWorkflowRevision: null,
        source: { kind: "draft", draftRevision: revision },
        targets: [{ environment: "prod", expectedSequence: null }],
      });
      expect(refused.status).not.toBe(202);
      expect(await listFormVersions(control, formId)).toEqual([]);
    });
  });
});

describe("idempotency and result lookup", () => {
  it("replays the stored result rather than creating a second version or event", async () => {
    const formId = await seedForm(0);
    const revision = await saveDraft(testAuthor.token, formId);
    const key = KEYS();
    const body = {
      idempotencyKey: key,
      expectedWorkflowRevision: null,
      source: { kind: "draft", draftRevision: revision },
      targets: [{ environment: "test", expectedSequence: null }],
    };
    const first = await call(testAuthor.token, "POST", `/forms/${formId}/publish-batch`, body);
    expect(first.status).toBe(200);
    expect(first.body.replayed).toBe(false);
    const again = await call(testAuthor.token, "POST", `/forms/${formId}/publish-batch`, body);
    expect(again.status).toBe(200);
    expect(again.body.replayed).toBe(true);
    expect(again.body.version).toBe(first.body.version);
    expect(again.body.releases).toEqual(first.body.releases);
    expect(await listFormVersions(control, formId)).toHaveLength(1);
    expect(await releasedEvents("test", formId)).toBe(1);
    expect((await listFormReleases(control, formId, "test")).length).toBe(1);

    const looked = await call(testAuthor.token, "GET", `/forms/${formId}/release-batches/${key}`);
    expect(looked.status).toBe(200);
    expect(looked.body.version).toBe(first.body.version);
    // The recorded shape, not a reconstruction: a client that lost its answer cannot tell a
    // version this confirmation froze from one it released without being told.
    expect(first.body.froze).toBe(true);
    expect(looked.body.froze).toBe(true);
  });

  it("records a release of an existing version as having frozen nothing", async () => {
    const formId = await seedForm(1);
    const key = KEYS();
    const released = await call(testAuthor.token, "POST", `/forms/${formId}/release-batch`, {
      idempotencyKey: key,
      expectedWorkflowRevision: null,
      source: { kind: "version", version: 1 },
      targets: [{ environment: "test", expectedSequence: null }],
    });
    expect(released.status).toBe(200);
    expect(released.body.froze).toBe(false);
    const looked = await call(testAuthor.token, "GET", `/forms/${formId}/release-batches/${key}`);
    expect(looked.body.froze).toBe(false);
  });

  it("refuses the same key for a different intent, and keeps the first result", async () => {
    const formId = await seedForm(2);
    const key = KEYS();
    const first = await call(testAuthor.token, "POST", `/forms/${formId}/release-batch`, {
      idempotencyKey: key,
      expectedWorkflowRevision: null,
      source: { kind: "version", version: 1 },
      targets: [{ environment: "test", expectedSequence: null }],
    });
    expect(first.status).toBe(200);
    const changed = await call(testAuthor.token, "POST", `/forms/${formId}/release-batch`, {
      idempotencyKey: key,
      expectedWorkflowRevision: null,
      source: { kind: "version", version: 2 },
      targets: [{ environment: "test", expectedSequence: 1 }],
    });
    expect(changed.status).toBe(422);
    expect(codeOf(changed.body)).toBe("IDEMPOTENCY_KEY_REUSED");
    expect((await listFormReleases(control, formId, "test")).length).toBe(1);
  });

  it("stores no result for a refusal, so the same key may be retried", async () => {
    const formId = await seedForm(1);
    const key = KEYS();
    const refused = await call(prodPublisher.token, "POST", `/forms/${formId}/release-batch`, {
      idempotencyKey: key,
      expectedWorkflowRevision: null,
      source: { kind: "version", version: 1 },
      targets: [{ environment: "prod", expectedSequence: null }],
    });
    expect(refused.status).toBe(409);
    expect(
      (await call(prodPublisher.token, "GET", `/forms/${formId}/release-batches/${key}`)).status,
    ).toBe(404);
    await insertFormRelease(control, {
      formId,
      environment: "test",
      version: 1,
      releasedBy: "au_seed",
    });
    const retried = await call(prodPublisher.token, "POST", `/forms/${formId}/release-batch`, {
      idempotencyKey: key,
      expectedWorkflowRevision: null,
      source: { kind: "version", version: 1 },
      targets: [{ environment: "prod", expectedSequence: null }],
    });
    expect(retried.status).toBe(200);
  });

  it("keeps a key scoped to the account that minted it", async () => {
    const formId = await seedForm(1);
    const key = KEYS();
    expect(
      (
        await call(testAuthor.token, "POST", `/forms/${formId}/release-batch`, {
          idempotencyKey: key,
          expectedWorkflowRevision: null,
          source: { kind: "version", version: 1 },
          targets: [{ environment: "test", expectedSequence: null }],
        })
      ).status,
    ).toBe(200);

    expect(
      (await call(prodAuthor.token, "GET", `/forms/${formId}/release-batches/${key}`)).status,
    ).toBe(404);
  });

  it("sweeps a stored result past its retention and leaves a fresh one", async () => {
    const formId = await seedForm(1);
    const key = KEYS();
    expect(
      (
        await call(testAuthor.token, "POST", `/forms/${formId}/release-batch`, {
          idempotencyKey: key,
          expectedWorkflowRevision: null,
          source: { kind: "version", version: 1 },
          targets: [{ environment: "test", expectedSequence: null }],
        })
      ).status,
    ).toBe(200);
    const kept = await purgeExpiredReleaseBatches(control, new Date(0));
    expect(kept.purgedCount).toBe(0);
    expect(
      (await call(testAuthor.token, "GET", `/forms/${formId}/release-batches/${key}`)).status,
    ).toBe(200);
    const swept = await purgeExpiredReleaseBatches(control, new Date(Date.now() + 86_400_000));
    expect(swept.purgedCount).toBeGreaterThan(0);
    expect(
      (await call(testAuthor.token, "GET", `/forms/${formId}/release-batches/${key}`)).status,
    ).toBe(404);
  });
});

describe("the freezer is named by address, as releasers are", () => {
  it("names the account that froze a version on the form read and on the review", async () => {
    const freezer = await persona("bFreezer", [{ roles: ["forms.editor"], environments: [] }]);
    const formId = await seedForm(1, { publishedBy: freezer.userId });
    const [account] = await findUsersByIds(control, [freezer.userId]);

    const detail = await call(prodAuthor.token, "GET", `/forms/${formId}`);
    expect(detail.status).toBe(200);
    const versions = detail.body.versions as { publishedBy: string; publishedByEmail: string }[];
    expect(versions[0]).toMatchObject({
      publishedBy: freezer.userId,
      publishedByEmail: account?.email,
    });

    const review = await call(prodAuthor.token, "POST", `/forms/${formId}/release-review`, {
      source: { kind: "version", version: 1 },
    });
    expect(review.status).toBe(200);
    expect(review.body.source).toMatchObject({ publishedByEmail: account?.email });
  });

  it("gives a caller who cannot read the form no address", async () => {
    const formId = await seedForm(1, { publishedBy: testAuthor.userId });
    const [account] = await findUsersByIds(control, [testAuthor.userId]);

    for (const [method, path, body] of [
      ["GET", `/forms/${formId}`, undefined],
      ["POST", `/forms/${formId}/release-review`, { source: { kind: "version", version: 1 } }],
    ] as const) {
      const refused = await call(otherWorkspaceEditor.token, method, path, body);
      expect(refused.status, `${method} ${path}`).toBeGreaterThanOrEqual(400);
      expect(JSON.stringify(refused.body)).not.toContain(account?.email ?? "@");
    }
  });
});
