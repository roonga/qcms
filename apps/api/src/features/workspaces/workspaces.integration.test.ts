import { QuestionId, parseQuestionDefinition } from "@roonga/qcms-core";
import type { CompiledForm } from "@roonga/qcms-a2ui-compiler";
import type { FormDefinition } from "@roonga/qcms-core";
import {
  SEED_WORKSPACE_ID,
  archiveWorkspace,
  closeFormInEnvironment,
  countAccessAuditByKind,
  createForm,
  getForm,
  getQuestion,
  getWorkspace,
  getWorkspaceForShare,
  insertFormRelease,
  insertFormVersion,
  listAccessAudit,
  listWorkspaces,
} from "@roonga/qcms-db";
import { CONTAINER_BOOT_TIMEOUT_MS, startTestDb, type TestDb } from "@roonga/qcms-db/testing";
import { FormId } from "@roonga/qcms-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createApp } from "../../app.js";
import { registerGrantCheck } from "../membership/middleware.js";
import type { Deps } from "../../deps.js";
import { ADMIN_SESSION_HEADER, registerAdminAuth } from "../../middleware/admin-auth.js";
import { registerRequestEnvironment } from "../../middleware/request-environment.js";
import {
  internalTokenFor,
  makeDeps,
  seedAdminSession,
  seedGrants,
  validEnv,
  whileHolding,
} from "../../test-support.js";
import { registerForms } from "../forms/route.js";
import { registerQuestions } from "../questions/route.js";
import { registerWorkspaces } from "./route.js";

const ADMIN_ONLY = { public: false, internal: false, admin: true } as const;

let testDb: TestDb;
let deps: Deps;
let app: ReturnType<typeof createApp>;
let internalToken: string;
let adminSessionToken: string;
let adminUserId: string;

beforeAll(async () => {
  testDb = await startTestDb();
  deps = makeDeps({ db: testDb.db, env: validEnv() });
  app = createApp(deps, ADMIN_ONLY, {
    groups: {
      admin: [
        registerAdminAuth,
        registerRequestEnvironment,
        registerGrantCheck,
        registerWorkspaces,
        registerForms,
        registerQuestions,
      ],
    },
  });
  internalToken = internalTokenFor(deps.config);
  const admin = await seedAdminSession(testDb.db, { siteAdministrator: true });
  adminSessionToken = admin.token;
  adminUserId = admin.userId;
}, CONTAINER_BOOT_TIMEOUT_MS);

afterAll(async () => {
  await testDb?.teardown();
}, CONTAINER_BOOT_TIMEOUT_MS);

function authHeaders(): Record<string, string> {
  return {
    "content-type": "application/json",
    "x-qcms-internal-token": internalToken,
    [ADMIN_SESSION_HEADER]: adminSessionToken,
  };
}

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  return app.request(`/admin${path}`, {
    method,
    headers: authHeaders(),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

interface ErrorBody {
  error: { code: string; message: string; details?: unknown };
}

interface WorkspaceBody {
  workspace: {
    workspaceId: string;
    slug: string;
    isShared: boolean;
    requireSecondApprover: boolean;
    archivedAt: string | null;
    forms: number;
    questions: number;
  };
}

const emptyDef = {} as unknown as FormDefinition;
const emptyCompiled = {} as unknown as CompiledForm;

// `forms.owner`, the creator's member role, holds nothing inside a workspace, so the
// suite must grant itself the authoring roles or every act here is a 403.
async function createWorkspace(slug: string): Promise<string> {
  const res = await send("POST", "/workspaces", { name: slug, slug });
  expect(res.status, await res.clone().text()).toBe(201);
  const workspaceId = ((await res.json()) as WorkspaceBody).workspace.workspaceId;
  await seedGrants(testDb.db, { userId: adminUserId, workspaceId });
  return workspaceId;
}

async function seedForm(label: string, workspaceId: string): Promise<FormId> {
  const formId = FormId.parse(`frm_${label}`);
  await createForm(testDb.db, {
    workspaceId,
    formId,
    slug: `${label}-slug`,
    defaultLocale: "en",
  });
  await insertFormVersion(testDb.db, {
    formId,
    definition: emptyDef,
    appearance: null,
    compiled: emptyCompiled,
    compilerVersion: "1.0.0",
    a2uiSpecVersion: "1.0.0",
    semanticsVersion: "1",
  });
  return formId;
}

async function as(token: string, method: string, path: string, body?: unknown): Promise<Response> {
  return app.request(`/admin${path}`, {
    method,
    headers: { ...authHeaders(), [ADMIN_SESSION_HEADER]: token },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function listedRows(token: string): Promise<Record<string, unknown>[]> {
  const res = await as(token, "GET", "/workspaces");
  expect(res.status, await res.clone().text()).toBe(200);
  return ((await res.json()) as { workspaces: Record<string, unknown>[] }).workspaces;
}

async function listedIds(token: string): Promise<string[]> {
  return (await listedRows(token)).map((row) => row["workspaceId"] as string);
}

describe("the workspace list narrowed to the caller's own", () => {
  it("lists only the workspaces the caller administers", async () => {
    const mine = await createWorkspace("list-mine");
    const theirs = await createWorkspace("list-theirs");
    const owner = await seedAdminSession(testDb.db, {
      label: "list-owner",
      workspaceId: mine,
      grants: [],
    });

    const ids = await listedIds(owner.token);
    expect(ids).toContain(mine);
    expect(ids).not.toContain(theirs);
    expect(ids).not.toContain(SEED_WORKSPACE_ID);
  });

  it("gives the installation administrator every workspace", async () => {
    const elsewhere = await createWorkspace("list-elsewhere");
    const claimOnly = await seedAdminSession(testDb.db, {
      label: "list-claim",
      siteAdministrator: true,
      membership: false,
    });

    const ids = await listedIds(claimOnly.token);
    const every = (await listWorkspaces(testDb.db)).map((row) => row.id);
    expect([...ids].sort()).toEqual([...every].sort());
    expect(ids).toContain(elsewhere);
  });

  it("lists a workspace a grant holder administers nothing in (criterion 26)", async () => {
    const mine = await createWorkspace("list-holder-mine");
    const theirs = await createWorkspace("list-holder-theirs");
    const holder = await seedAdminSession(testDb.db, {
      label: "list-holder",
      workspaceId: mine,
      owner: false,
      grants: ["responses.viewer"],
    });

    const ids = await listedIds(holder.token);
    expect(ids).toEqual([mine]);
    expect(ids).not.toContain(theirs);
  });

  it("gives a caller who administers nothing there the identity alone (criterion 26)", async () => {
    const mine = await createWorkspace("list-reduced-mine");
    const holder = await seedAdminSession(testDb.db, {
      label: "list-reduced",
      workspaceId: mine,
      owner: false,
      grants: ["forms.viewer"],
    });
    const administrator = await seedAdminSession(testDb.db, {
      label: "list-reduced-admin",
      workspaceId: mine,
      grants: [],
    });

    const reduced = await listedRows(holder.token);
    expect(reduced).toHaveLength(1);
    expect(Object.keys(reduced[0] ?? {}).sort()).toEqual([
      "archivedAt",
      "name",
      "slug",
      "workspaceId",
    ]);
    expect(reduced[0]?.["workspaceId"]).toBe(mine);
    expect(reduced[0]?.["archivedAt"]).toBeNull();

    const full = (await listedRows(administrator.token))[0] as Record<string, unknown>;
    expect(full["isShared"]).toBe(false);
    expect(full["requireSecondApprover"]).toBe(false);
    expect(full["forms"]).toBe(0);
    expect(full["questions"]).toBe(0);
    expect(full["administrators"]).toContainEqual({
      userId: administrator.userId,
      email: administrator.email,
      name: "Test list-reduced-admin",
      counts: true,
    });
  });

  it("names each workspace's administration only to a caller who administers it", async () => {
    const mine = await createWorkspace("list-admins-mine");
    const theirs = await createWorkspace("list-admins-theirs");
    const administrator = await seedAdminSession(testDb.db, {
      label: "list-admins-mine-admin",
      workspaceId: mine,
      grants: [],
    });
    const stranger = await seedAdminSession(testDb.db, {
      label: "list-admins-theirs-admin",
      workspaceId: theirs,
      grants: [],
    });

    const rows = await listedRows(administrator.token);
    expect(rows.map((row) => row["workspaceId"])).toEqual([mine]);
    const named = rows[0]?.["administrators"] as { userId: string }[];
    expect(named.map((entry) => entry.userId)).toContain(administrator.userId);
    expect(named.map((entry) => entry.userId)).not.toContain(stranger.userId);
  });

  it("marks an administrator that administers nothing, and the claim stays in the list", async () => {
    const workspaceId = await createWorkspace("list-admins-counts");
    const active = await seedAdminSession(testDb.db, {
      label: "list-counts-active",
      workspaceId,
      grants: [],
    });
    const unclaimed = await seedAdminSession(testDb.db, {
      label: "list-counts-unclaimed",
      workspaceId,
      grants: [],
      claimed: false,
    });
    const disabled = await seedAdminSession(testDb.db, {
      label: "list-counts-disabled",
      workspaceId,
      grants: [],
      disabledAt: new Date("2026-07-01T00:00:00.000Z"),
    });

    const row = (await listedRows(active.token)).find(
      (entry) => entry["workspaceId"] === workspaceId,
    );
    const named = row?.["administrators"] as { userId: string; counts: boolean }[];
    const counts = new Map(named.map((entry) => [entry.userId, entry.counts]));
    expect(counts.get(active.userId)).toBe(true);
    expect(counts.get(unclaimed.userId)).toBe(false);
    expect(counts.get(disabled.userId)).toBe(false);
  });

  it("refuses the list to an account holding nothing anywhere", async () => {
    const nobody = await seedAdminSession(testDb.db, {
      label: "list-nobody",
      membership: false,
    });
    expect((await as(nobody.token, "GET", "/workspaces")).status).toBe(403);
  });
});

describe("renaming a workspace (criterion 97)", () => {
  it("changes the name, never the slug, and writes one audit row", async () => {
    const workspaceId = await createWorkspace("rename-slug-kept");
    const before = await countAccessAuditByKind(testDb.db, workspaceId);

    const res = await send("PUT", `/workspaces/${workspaceId}/name`, { name: "Claims team" });
    expect(res.status, await res.clone().text()).toBe(200);
    const body = (await res.json()) as WorkspaceBody & { workspace: { name: string } };
    expect(body.workspace.name).toBe("Claims team");
    expect(body.workspace.slug).toBe("rename-slug-kept");

    const row = await getWorkspace(testDb.db, workspaceId);
    expect(row?.slug).toBe("rename-slug-kept");
    expect(row?.name).toBe("Claims team");
    const after = await countAccessAuditByKind(testDb.db, workspaceId);
    expect((after["setting"] ?? 0) - (before["setting"] ?? 0)).toBe(1);
    const { rows } = await listAccessAudit(testDb.db, workspaceId, { kind: "setting", limit: 1 });
    expect(rows[0]?.detail).toBe('setting=name from="rename-slug-kept" to="Claims team"');
  });

  it("writes no audit row when the name is unchanged", async () => {
    const workspaceId = await createWorkspace("rename-same");
    const before = await countAccessAuditByKind(testDb.db, workspaceId);

    const res = await send("PUT", `/workspaces/${workspaceId}/name`, { name: "rename-same" });
    expect(res.status, await res.clone().text()).toBe(200);
    expect(((await res.json()) as { workspace: { name: string } }).workspace.name).toBe(
      "rename-same",
    );
    expect(await countAccessAuditByKind(testDb.db, workspaceId)).toEqual(before);
  });

  it("refuses a body that names a slug", async () => {
    const workspaceId = await createWorkspace("rename-no-slug");
    const res = await send("PUT", `/workspaces/${workspaceId}/name`, {
      name: "Moved",
      slug: "moved",
    });
    expect(res.status).toBe(400);
    expect((await getWorkspace(testDb.db, workspaceId))?.slug).toBe("rename-no-slug");
  });

  it("refuses a caller who is not an administrator of that workspace", async () => {
    const workspaceId = await createWorkspace("rename-guarded");
    const editor = await seedAdminSession(testDb.db, {
      label: "rename-editor",
      owner: false,
      workspaceId,
      grants: ["forms.editor"],
    });
    const otherOwner = await seedAdminSession(testDb.db, {
      label: "rename-other-owner",
      grants: [],
    });

    for (const token of [editor.token, otherOwner.token]) {
      const res = await as(token, "PUT", `/workspaces/${workspaceId}/name`, { name: "Taken over" });
      expect(res.status).toBe(403);
    }
    expect((await getWorkspace(testDb.db, workspaceId))?.name).toBe("rename-guarded");
  });

  it("lets an administrator of that workspace rename it without the installation claim", async () => {
    const workspaceId = await createWorkspace("rename-by-owner");
    const owner = await seedAdminSession(testDb.db, {
      label: "rename-owner",
      workspaceId,
      grants: [],
    });
    const res = await as(owner.token, "PUT", `/workspaces/${workspaceId}/name`, {
      name: "Owner named",
    });
    expect(res.status, await res.clone().text()).toBe(200);
  });

  it("refuses an archived workspace and writes no audit row", async () => {
    const workspaceId = await createWorkspace("rename-archived-api");
    expect((await send("POST", `/workspaces/${workspaceId}/archive`)).status).toBe(200);
    const before = await countAccessAuditByKind(testDb.db, workspaceId);

    const res = await send("PUT", `/workspaces/${workspaceId}/name`, { name: "Too late" });
    expect(res.status).toBe(409);
    expect(((await res.json()) as ErrorBody).error.code).toBe("WORKSPACE_ARCHIVED");
    expect(await countAccessAuditByKind(testDb.db, workspaceId)).toEqual(before);
  });
});

describe("creating a workspace", () => {
  it("writes the organisation row and the owner's member row, with the switch off", async () => {
    const workspaceId = await createWorkspace("creating-one");

    const members = await testDb.db.query.authMember.findMany();
    const owner = members.find((row) => row.organizationId === workspaceId);
    expect(owner?.role).toBe("forms.owner");

    const listed = await listWorkspaces(testDb.db);
    const row = listed.find((entry) => entry.id === workspaceId);
    expect(row?.requireSecondApprover).toBe(false);
    expect(row?.isShared).toBe(false);
    expect(row?.archivedAt).toBeNull();
  });

  it("refuses a slug another workspace holds, installation-wide", async () => {
    await createWorkspace("slug-held");
    const again = await send("POST", "/workspaces", { name: "Again", slug: "slug-held" });
    expect(again.status).toBe(409);
    expect(((await again.json()) as ErrorBody).error.code).toBe("WORKSPACE_SLUG_TAKEN");
  });

  it("answers two concurrent creates of one slug with a 201 and a typed 409", async () => {
    // Order-blind on purpose: the loser is refused by the plugin's slug check or by the
    // unique index underneath it, depending on how the two interleave.
    const [first, second] = await Promise.all([
      send("POST", "/workspaces", { name: "Race A", slug: "slug-race" }),
      send("POST", "/workspaces", { name: "Race B", slug: "slug-race" }),
    ]);
    const statuses = [first.status, second.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const loser = first.status === 409 ? first : second;
    expect(((await loser.json()) as ErrorBody).error.code).toBe("WORKSPACE_SLUG_TAKEN");

    const held = (await listWorkspaces(testDb.db)).filter((row) => row.slug === "slug-race");
    expect(held).toHaveLength(1);
  });

  it("refuses a dotted slug at the edge, because an access-group name is dotted", async () => {
    const res = await send("POST", "/workspaces", { name: "Dotted", slug: "home.insurance" });
    expect(res.status).toBe(400);
  });
});

describe("the shared workspace", () => {
  it("is at most one, and the refusal names the workspace that holds it", async () => {
    const library = await createWorkspace("shared-library");
    const other = await createWorkspace("shared-other");

    const marked = await send("PUT", `/workspaces/${library}/shared`, { shared: true });
    expect(marked.status).toBe(200);
    expect(((await marked.json()) as WorkspaceBody).workspace.isShared).toBe(true);

    const second = await send("PUT", `/workspaces/${other}/shared`, { shared: true });
    expect(second.status).toBe(409);
    const body = (await second.json()) as ErrorBody;
    expect(body.error.code).toBe("SHARED_WORKSPACE_EXISTS");
    expect(body.error.message).toContain("shared-library");

    expect((await send("PUT", `/workspaces/${library}/shared`, { shared: false })).status).toBe(
      200,
    );
    expect((await send("PUT", `/workspaces/${other}/shared`, { shared: true })).status).toBe(200);
    await send("PUT", `/workspaces/${other}/shared`, { shared: false });
  });
});

describe("archiving a workspace (criterion 98)", () => {
  it("refuses while an open form remains, names it, and succeeds once it is reassigned", async () => {
    const workspaceId = await createWorkspace("archive-open");
    const elsewhere = await createWorkspace("archive-open-target");
    const formId = await seedForm("archive_open_form", workspaceId);
    // There is no `forms.status`: a form counts as open only where a release says so.
    await insertFormRelease(testDb.db, {
      formId,
      environment: "prod",
      version: 1,
      releasedBy: "usr_test",
      fromEnvironment: null,
    });

    const refused = await send("POST", `/workspaces/${workspaceId}/archive`);
    expect(refused.status).toBe(409);
    const body = (await refused.json()) as ErrorBody;
    expect(body.error.code).toBe("WORKSPACE_NOT_EMPTY");
    expect(body.error.details).toEqual({
      forms: [formId],
      openForms: [formId],
      releasedForms: [formId],
      shared: false,
    });

    const moved = await send("POST", `/forms/${formId}/workspace`, { workspaceId: elsewhere });
    expect(moved.status).toBe(200);
    expect((await getForm(testDb.db, formId))?.workspaceId).toBe(elsewhere);

    const archived = await send("POST", `/workspaces/${workspaceId}/archive`);
    expect(archived.status).toBe(200);
    expect(((await archived.json()) as WorkspaceBody).workspace.archivedAt).not.toBeNull();

    expect((await send("POST", `/workspaces/${workspaceId}/archive`)).status).toBe(409);
  });

  it("refuses while a released version remains, even with the form closed (Q63)", async () => {
    const workspaceId = await createWorkspace("archive-released");
    const elsewhere = await createWorkspace("archive-released-target");
    const formId = await seedForm("archive_released_form", workspaceId);
    await insertFormRelease(testDb.db, {
      formId,
      environment: "prod",
      version: 1,
      releasedBy: "usr_test",
      fromEnvironment: null,
    });
    // The closed state lives on the per-environment release state, so closing is per
    // environment and there is no whole-form status to set.
    await closeFormInEnvironment(testDb.db, {
      formId,
      environment: "prod",
      closedBy: "usr_test",
    });

    const refused = await send("POST", `/workspaces/${workspaceId}/archive`);
    expect(refused.status).toBe(409);
    expect(refused.status === 409 && ((await refused.json()) as ErrorBody).error.details).toEqual({
      forms: [formId],
      openForms: [],
      releasedForms: [formId],
      shared: false,
    });

    await send("POST", `/forms/${formId}/workspace`, { workspaceId: elsewhere });
    expect((await send("POST", `/workspaces/${workspaceId}/archive`)).status).toBe(200);
  });

  it("refuses while a form in NEITHER narrower list remains (Code Owner, 2026-10-16)", async () => {
    const workspaceId = await createWorkspace("archive-closed-form");
    const elsewhere = await createWorkspace("archive-closed-target");
    const formId = await seedForm("archive_closed_form", workspaceId);

    const refused = await send("POST", `/workspaces/${workspaceId}/archive`);
    expect(refused.status).toBe(409);
    const body = (await refused.json()) as ErrorBody;
    expect(body.error.code).toBe("WORKSPACE_NOT_EMPTY");
    expect(body.error.details).toEqual({
      forms: [formId],
      openForms: [],
      releasedForms: [],
      shared: false,
    });

    await send("POST", `/forms/${formId}/workspace`, { workspaceId: elsewhere });
    expect((await send("POST", `/workspaces/${workspaceId}/archive`)).status).toBe(200);
    const reopened = await send("POST", `/forms/${formId}/reopen`, { environment: "prod" });
    expect(reopened.status).toBe(409);
    expect(((await reopened.json()) as ErrorBody).error.code).toBe("NOT_RELEASED");
    expect((await getForm(testDb.db, formId))?.workspaceId).toBe(elsewhere);
  });

  it("refuses while it is the shared library, and says to hand it on (Code Owner, 2026-10-16)", async () => {
    const workspaceId = await createWorkspace("archive-library");
    expect((await send("PUT", `/workspaces/${workspaceId}/shared`, { shared: true })).status).toBe(
      200,
    );

    const refused = await send("POST", `/workspaces/${workspaceId}/archive`);
    expect(refused.status).toBe(409);
    const body = (await refused.json()) as ErrorBody;
    expect(body.error.code).toBe("WORKSPACE_NOT_EMPTY");
    expect(body.error.message).toContain("shared question library");
    expect(body.error.details).toMatchObject({ shared: true, forms: [] });
    expect((await listWorkspaces(testDb.db)).find((row) => row.id === workspaceId)?.isShared).toBe(
      true,
    );

    expect((await send("PUT", `/workspaces/${workspaceId}/shared`, { shared: false })).status).toBe(
      200,
    );
    expect((await send("POST", `/workspaces/${workspaceId}/archive`)).status).toBe(200);
  });

  it("writes one `setting` audit row, the kind a rename is written with (section 11)", async () => {
    const workspaceId = await createWorkspace("archive-audited");
    const before = (await countAccessAuditByKind(testDb.db, workspaceId))["setting"] ?? 0;

    expect((await send("POST", `/workspaces/${workspaceId}/archive`)).status).toBe(200);

    expect((await countAccessAuditByKind(testDb.db, workspaceId))["setting"] ?? 0).toBe(before + 1);
    const rows = (await listAccessAudit(testDb.db, workspaceId, { kind: "setting" })).rows;
    expect(rows.map((row) => row.detail)).toContain("setting=archived");
  });

  it("has no unarchive, which is a decision and not an omission (Code Owner, 2026-10-16)", async () => {
    const workspaceId = await createWorkspace("archive-terminal");
    expect((await send("POST", `/workspaces/${workspaceId}/archive`)).status).toBe(200);

    for (const path of [
      `/workspaces/${workspaceId}/unarchive`,
      `/workspaces/${workspaceId}/restore`,
    ]) {
      expect((await send("POST", path, {})).status).toBe(404);
    }
    expect((await send("PUT", `/workspaces/${workspaceId}/shared`, { shared: false })).status).toBe(
      200,
    );
  });

  it("leaves the questions it owns exactly where they were", async () => {
    const workspaceId = await createWorkspace("archive-questions");
    const questionId = QuestionId.parse("q_archive_kept");
    const created = await send("POST", "/questions", {
      slug: "q-archive-kept",
      workspaceId,
      definition: definitionFor(questionId),
    });
    expect(created.status).toBe(201);

    expect((await send("POST", `/workspaces/${workspaceId}/archive`)).status).toBe(200);

    const question = await getQuestion(testDb.db, questionId);
    expect(question?.workspaceId).toBe(workspaceId);
  });

  it("refuses to create in, or move into, an archived workspace", async () => {
    const workspaceId = await createWorkspace("archived-closed");
    const live = await createWorkspace("archived-closed-live");
    expect((await send("POST", `/workspaces/${workspaceId}/archive`)).status).toBe(200);

    const created = await send("POST", "/forms", {
      formId: "frm_into_archived",
      slug: "into-archived",
      workspaceId,
      defaultLocale: "en",
    });
    expect(created.status).toBe(409);
    expect(((await created.json()) as ErrorBody).error.code).toBe("WORKSPACE_ARCHIVED");

    const formId = await seedForm("archived_move_target", live);
    const moved = await send("POST", `/forms/${formId}/workspace`, { workspaceId });
    expect(moved.status).toBe(409);
    expect(((await moved.json()) as ErrorBody).error.code).toBe("WORKSPACE_ARCHIVED");
  });

  it("refuses a create into a workspace archived while the create waited", async () => {
    const workspaceId = await createWorkspace("archive-race-create");

    const refused = await whileHolding(
      testDb,
      (tx) => archiveWorkspace(tx, workspaceId, new Date()),
      () =>
        send("POST", "/forms", {
          formId: "frm_archive_race_a",
          slug: "archive-race-a",
          workspaceId,
          defaultLocale: "en",
        }),
    );

    expect(refused.status).toBe(409);
    expect(((await refused.json()) as ErrorBody).error.code).toBe("WORKSPACE_ARCHIVED");
    expect(await getForm(testDb.db, FormId.parse("frm_archive_race_a"))).toBeUndefined();
  });

  it("refuses a question create into a workspace archived while the create waited", async () => {
    const workspaceId = await createWorkspace("archive-race-question");
    const questionId = QuestionId.parse("q_archive_race");

    const refused = await whileHolding(
      testDb,
      (tx) => archiveWorkspace(tx, workspaceId, new Date()),
      () =>
        send("POST", "/questions", {
          slug: "q-archive-race",
          workspaceId,
          definition: definitionFor(questionId),
        }),
    );

    expect(refused.status).toBe(409);
    expect(((await refused.json()) as ErrorBody).error.code).toBe("WORKSPACE_ARCHIVED");
    expect(await getQuestion(testDb.db, questionId)).toBeUndefined();
  });

  // The archive side of the same race, and green before this PR: it holds the share lock
  // and inserts the form itself rather than going through the create handler.
  it("refuses an archive that waited on a form insert holding the workspace", async () => {
    const workspaceId = await createWorkspace("archive-race-archive");
    const formId = FormId.parse("frm_archive_race_b");

    const refused = await whileHolding(
      testDb,
      async (tx) => {
        await getWorkspaceForShare(tx, workspaceId);
        await createForm(tx, {
          workspaceId,
          formId,
          slug: "archive-race-b",
          defaultLocale: "en",
        });
      },
      () => send("POST", `/workspaces/${workspaceId}/archive`),
    );

    expect(refused.status).toBe(409);
    const body = (await refused.json()) as ErrorBody;
    expect(body.error.code).toBe("WORKSPACE_NOT_EMPTY");
    expect(body.error.details).toMatchObject({ forms: [formId] });
    expect(
      (await listWorkspaces(testDb.db)).find((row) => row.id === workspaceId)?.archivedAt,
    ).toBeNull();
  });
});

describe("the owning workspace of something new", () => {
  it("is refused rather than guessed when more than one workspace could be meant", async () => {
    // Several workspaces exist by this point, so there is no safe default to resolve to.
    const res = await send("POST", "/forms", {
      formId: "frm_ambiguous",
      slug: "ambiguous",
      defaultLocale: "en",
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as ErrorBody;
    expect(body.error.code).toBe("WORKSPACE_REQUIRED");
    expect(JSON.stringify(body.error.details)).toContain(SEED_WORKSPACE_ID);
  });

  it("is the named one, and is echoed back", async () => {
    const workspaceId = await createWorkspace("named-owner");
    const res = await send("POST", "/forms", {
      formId: "frm_named_owner",
      slug: "named-owner-form",
      workspaceId,
      defaultLocale: "en",
    });
    expect(res.status).toBe(201);
    expect(((await res.json()) as { workspaceId: string }).workspaceId).toBe(workspaceId);
  });

  it("refuses a workspace that does not exist", async () => {
    const res = await send("POST", "/questions", {
      slug: "q-nowhere",
      workspaceId: "org_not_a_workspace",
      definition: definitionFor(QuestionId.parse("q_nowhere")),
    });
    expect(res.status).toBe(404);
    expect(((await res.json()) as ErrorBody).error.code).toBe("WORKSPACE_NOT_FOUND");
  });
});

describe("moving a question (criterion 107)", () => {
  it("has no route at all, so the router answers 404 and the question stays put", async () => {
    const from = await createWorkspace("question-move-from");
    const to = await createWorkspace("question-move-to");
    const questionId = QuestionId.parse("q_route_move");
    expect(
      (
        await send("POST", "/questions", {
          slug: "q-route-move",
          workspaceId: from,
          definition: definitionFor(questionId),
        })
      ).status,
    ).toBe(201);

    const moved = await send("POST", `/questions/${questionId}/workspace`, { workspaceId: to });
    expect(moved.status).toBe(404);
    expect((await getQuestion(testDb.db, questionId))?.workspaceId).toBe(from);
  });
});

describe("a shared library question (criterion 108)", () => {
  it("refuses an Edit forms holder of another workspace editing it", async () => {
    const library = await createWorkspace("c108-library");
    const other = await createWorkspace("c108-other");
    const questionId = QuestionId.parse("q_c108_shared");
    expect(
      (
        await send("POST", "/questions", {
          slug: "q-c108-shared",
          workspaceId: library,
          definition: definitionFor(questionId),
        })
      ).status,
    ).toBe(201);
    expect((await send("PUT", `/workspaces/${library}/shared`, { shared: true })).status).toBe(200);

    try {
      const editor = await seedAdminSession(testDb.db, {
        label: "c108-foreign-editor",
        owner: false,
        workspaceId: other,
        grants: ["forms.editor"],
      });

      const edited = await as(editor.token, "PUT", `/questions/${questionId}/versions/1`, {
        definition: definitionFor(questionId),
      });
      expect(edited.status).toBe(403);
      const appended = await as(editor.token, "POST", `/questions/${questionId}/versions`);
      expect(appended.status).toBe(403);

      const own = await send("PUT", `/questions/${questionId}/versions/1`, {
        definition: definitionFor(questionId),
      });
      expect(own.status, await own.clone().text()).toBe(200);
    } finally {
      await send("PUT", `/workspaces/${library}/shared`, { shared: false });
    }
  });
});

function definitionFor(questionId: QuestionId): unknown {
  const parsed = parseQuestionDefinition({
    questionId,
    type: "shortText",
    label: { en: "Anything" },
  });
  if (!parsed.ok) throw new Error("the fixture definition is invalid");
  return parsed.value;
}
