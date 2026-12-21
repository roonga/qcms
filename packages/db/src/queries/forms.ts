import { and, desc, eq, inArray, sql, type SQL } from "drizzle-orm";

import type { CompiledForm } from "@roonga/qcms-a2ui-compiler";
import type { Appearance, FormDefinition, FormId } from "@roonga/qcms-core";

import { formDrafts, formReleases, formVersions, forms } from "../schema/index.js";
import type { Executor } from "./executor.js";
import {
  containsNeedle,
  localizedTextContains,
  toDate,
  type ListPage,
  type PageWindow,
} from "./list-page.js";
import type { AssignableTo } from "./schema-drift.js";

/**
 * A form's lifecycle status in one environment. Derived, not stored: the state is the
 * `closed` flag on the newest `control.form_releases` row for the pair.
 */
export type FormStatus = "open" | "closed";

/**
 * The `forms` identity row; it carries no status, which is per (form, environment).
 * Hand-authored: `$inferSelect` degrades through the emitted `.d.ts` for a branded table.
 */
export interface FormRow {
  formId: FormId;
  slug: string;
  /** The workspace that owns this form. Never null. */
  workspaceId: string;
  defaultLocale: string;
  challengeRequired: boolean;
  minSubmitMs: number | null;
}

// `$inferSelect` is sound in package source and only degrades through the emitted
// `.d.ts`, so it can police `FormRow` here.
export type _FormRowMatchesTable = AssignableTo<FormRow, typeof forms.$inferSelect> &
  AssignableTo<typeof forms.$inferSelect, FormRow>;

// Enum-free and unbranded, so `$inferSelect` is sound through the package boundary.
export type FormDraftRow = typeof formDrafts.$inferSelect;
export type FormVersionRow = typeof formVersions.$inferSelect;

/** Read a form identity by its public `slug`, or `undefined`. */
export async function getFormBySlug(exec: Executor, slug: string): Promise<FormRow | undefined> {
  const [row] = await exec.select().from(forms).where(eq(forms.slug, slug)).limit(1);
  return row;
}

/** Read a form identity by its `formId`, or `undefined`. */
export async function getForm(exec: Executor, formId: FormId): Promise<FormRow | undefined> {
  const [row] = await exec.select().from(forms).where(eq(forms.formId, formId)).limit(1);
  return row;
}

/**
 * Read a form identity and hold its row until the transaction ends, which is what
 * serialises one publish or release confirmation per form. Call inside a transaction: a
 * lock taken outside one is released immediately and guards nothing.
 */
export async function lockForm(exec: Executor, formId: FormId): Promise<FormRow | undefined> {
  const [row] = await exec
    .select()
    .from(forms)
    .where(eq(forms.formId, formId))
    .limit(1)
    .for("update");
  return row;
}

/** Every form identity, ordered by `formId` for a stable listing. */
export async function listForms(
  exec: Executor,
  options: { readonly workspaceIds?: readonly string[] } = {},
): Promise<FormRow[]> {
  // The confidentiality boundary: `undefined` is the whole installation, and an empty
  // list must stay empty rather than widen to every workspace.
  if (options.workspaceIds === undefined) {
    return exec.select().from(forms).orderBy(forms.formId);
  }
  if (options.workspaceIds.length === 0) return [];
  return exec
    .select()
    .from(forms)
    .where(inArray(forms.workspaceId, [...options.workspaceIds]))
    .orderBy(forms.formId);
}

/** A form's reading in one environment: `unreleased` where nothing was ever released there. */
export type FormAvailability = "open" | "closed" | "unreleased";

export type FormListSort = "slug-asc" | "slug-desc" | "published-desc" | "published-asc";

/** One row of the forms list, as the admin's Forms screen shows it in one environment. */
export interface FormListRow {
  readonly formId: FormId;
  readonly slug: string;
  readonly workspaceId: string;
  readonly defaultLocale: string;
  readonly availability: FormAvailability;
  readonly releasedVersion: number | null;
  readonly hasDraft: boolean;
  readonly latestVersion: number | null;
  readonly publishedAt: Date | null;
  /** The open draft's title, else the latest published version's. */
  readonly title: unknown;
}

export interface FormListQuery extends PageWindow {
  /** `undefined` is the whole installation; an empty list matches nothing. */
  readonly workspaceIds?: readonly string[];
  readonly environment: string;
  readonly availability?: FormAvailability;
  /** Matched, lower-cased, against the slug, the id and any locale of the title. */
  readonly search?: string;
  readonly sort: FormListSort;
}

/**
 * Unpublished forms go last in both publish orders, and every order ends on the unique
 * slug, so a page boundary never moves between two reads. `C` collation keeps the slug
 * order independent of the database's locale.
 */
const FORM_ORDER: Record<FormListSort, SQL> = {
  "slug-asc": sql`f.slug collate "C" asc`,
  "slug-desc": sql`f.slug collate "C" desc`,
  "published-desc": sql`v.published_at desc nulls last, f.slug collate "C" asc`,
  "published-asc": sql`v.published_at asc nulls last, f.slug collate "C" asc`,
};

function formListFrom(query: FormListQuery): SQL {
  return sql`
    from ${forms} f
    left join ${formDrafts} d on d.form_id = f.form_id
    left join lateral (
      select fv.version, fv.published_at, fv.definition
      from ${formVersions} fv
      where fv.form_id = f.form_id
      order by fv.version desc
      limit 1
    ) v on true
    left join lateral (
      select fr.version, fr.closed
      from ${formReleases} fr
      where fr.form_id = f.form_id and fr.environment = ${query.environment}
      order by fr.sequence desc
      limit 1
    ) r on true`;
}

function formListWhere(query: FormListQuery): SQL {
  const conds: SQL[] = [];
  if (query.workspaceIds !== undefined) {
    conds.push(
      sql`f.workspace_id in (${sql.join(
        query.workspaceIds.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    );
  }
  if (query.availability === "unreleased") conds.push(sql`r.version is null`);
  if (query.availability === "open") conds.push(sql`r.closed = false`);
  if (query.availability === "closed") conds.push(sql`r.closed = true`);
  const needle = query.search?.trim().toLowerCase();
  if (needle !== undefined && needle !== "") {
    const title = sql`(coalesce(d.definition, v.definition) -> 'title')`;
    const matches = [
      containsNeedle(sql`f.slug`, needle),
      containsNeedle(sql`f.form_id`, needle),
      localizedTextContains(title, needle),
    ];
    const anyMatch = sql.join(matches, sql` or `);
    conds.push(sql`(${anyMatch})`);
  }
  return conds.length === 0 ? sql`true` : sql.join(conds, sql` and `);
}

function availabilityOf(closed: boolean | null): FormAvailability {
  if (closed === null) return "unreleased";
  return closed ? "closed" : "open";
}

/**
 * One page of the forms list with the count of every match, filtered, searched and sorted
 * before the page is cut. Availability is read in `environment` alone.
 */
export async function listFormsPage(
  exec: Executor,
  query: FormListQuery,
): Promise<ListPage<FormListRow>> {
  // The confidentiality boundary: an empty list must stay empty rather than widen.
  if (query.workspaceIds !== undefined && query.workspaceIds.length === 0) {
    return { rows: [], total: 0 };
  }
  const from = formListFrom(query);
  const where = formListWhere(query);
  const page = await exec.execute<{
    formId: FormId;
    slug: string;
    workspaceId: string;
    defaultLocale: string;
    releasedVersion: number | null;
    closed: boolean | null;
    hasDraft: boolean;
    latestVersion: number | null;
    publishedAt: Date | string | null;
    title: unknown;
  }>(sql`
    select f.form_id as "formId", f.slug as "slug", f.workspace_id as "workspaceId",
           f.default_locale as "defaultLocale", r.version as "releasedVersion",
           r.closed as "closed", d.form_id is not null as "hasDraft",
           v.version as "latestVersion", v.published_at as "publishedAt",
           coalesce(d.definition, v.definition) -> 'title' as "title"
    ${from}
    where ${where}
    order by ${FORM_ORDER[query.sort]}
    limit ${query.limit} offset ${query.offset}
  `);
  const counted = await exec.execute<{ total: number }>(sql`
    select count(*)::int as "total" ${from} where ${where}
  `);
  return {
    rows: page.rows.map((row) => ({
      formId: row.formId,
      slug: row.slug,
      workspaceId: row.workspaceId,
      defaultLocale: row.defaultLocale,
      availability: availabilityOf(row.closed),
      releasedVersion: row.releasedVersion,
      hasDraft: row.hasDraft,
      latestVersion: row.latestVersion,
      publishedAt: row.publishedAt === null ? null : toDate(row.publishedAt),
      title: row.title ?? null,
    })),
    total: counted.rows[0]?.total ?? 0,
  };
}

/** Create a form identity. The abuse settings may be left to their column defaults. */
export async function createForm(
  exec: Executor,
  input: {
    formId: FormId;
    slug: string;
    workspaceId: string;
    defaultLocale: string;
    challengeRequired?: boolean;
    minSubmitMs?: number | null;
  },
): Promise<FormRow> {
  const [row] = await exec
    .insert(forms)
    .values({
      formId: input.formId,
      slug: input.slug,
      workspaceId: input.workspaceId,
      defaultLocale: input.defaultLocale,
      ...(input.challengeRequired !== undefined
        ? { challengeRequired: input.challengeRequired }
        : {}),
      ...(input.minSubmitMs !== undefined ? { minSubmitMs: input.minSubmitMs } : {}),
    })
    .returning();
  return row!;
}

/**
 * Write or overwrite the single open draft for a form. The `form_drafts` primary key on
 * `form_id` is what enforces at most one open draft.
 */
export async function upsertDraft(
  exec: Executor,
  input: {
    formId: FormId;
    definition: FormDefinition;
    agentAssisted?: boolean;
    /** Required, so no save path can drop a form's appearance by forgetting the field. */
    appearance: Appearance | null;
  },
): Promise<FormDraftRow> {
  const agentAssisted = input.agentAssisted ?? false;
  const [row] = await exec
    .insert(formDrafts)
    .values({
      formId: input.formId,
      definition: input.definition,
      agentAssisted,
      appearance: input.appearance,
    })
    .onConflictDoUpdate({
      target: formDrafts.formId,
      // `agent_assisted` is sticky: a later ordinary save must not erase that provenance
      // before a human publishes.
      set: {
        definition: input.definition,
        appearance: input.appearance,
        agentAssisted: sql`${formDrafts.agentAssisted} or ${agentAssisted}`,
        // Bumped here rather than by the caller, so no save path can forget it and leave a
        // publish confirmation unable to tell that the draft moved.
        revision: sql`${formDrafts.revision} + 1`,
        updatedAt: sql`now()`,
      },
    })
    .returning();
  return row!;
}

/**
 * Open a draft only where none is open. A draft committed first, by another start or by any
 * save, is kept and returned unchanged, so a start can never overwrite it.
 */
export async function insertDraftIfAbsent(
  exec: Executor,
  input: { formId: FormId; definition: FormDefinition; appearance: Appearance | null },
): Promise<{ readonly row: FormDraftRow; readonly kept: boolean }> {
  const [inserted] = await exec
    .insert(formDrafts)
    .values({
      formId: input.formId,
      definition: input.definition,
      agentAssisted: false,
      appearance: input.appearance,
    })
    .onConflictDoNothing({ target: formDrafts.formId })
    .returning();
  if (inserted !== undefined) return { row: inserted, kept: false };
  const kept = await getDraft(exec, input.formId);
  if (kept === undefined) throw new Error(`The draft of ${input.formId} vanished during a start.`);
  return { row: kept, kept: true };
}

/** Read the open draft for a form, or `undefined`. */
export async function getDraft(exec: Executor, formId: FormId): Promise<FormDraftRow | undefined> {
  const [row] = await exec.select().from(formDrafts).where(eq(formDrafts.formId, formId)).limit(1);
  return row;
}

/** The open draft, locked against a concurrent save until the transaction ends. */
export async function getDraftForUpdate(
  exec: Executor,
  formId: FormId,
): Promise<FormDraftRow | undefined> {
  const [row] = await exec
    .select()
    .from(formDrafts)
    .where(eq(formDrafts.formId, formId))
    .limit(1)
    .for("update");
  return row;
}

/** Delete the open draft for a form. Returns whether a row was removed. */
export async function deleteDraft(exec: Executor, formId: FormId): Promise<boolean> {
  const deleted = await exec
    .delete(formDrafts)
    .where(eq(formDrafts.formId, formId))
    .returning({ formId: formDrafts.formId });
  return deleted.length > 0;
}

/**
 * Freeze the next immutable published version, numbering it atomically.
 *
 * `publishedBy` is the author the two-person release rule compares against and cannot be
 * filled in later. It is optional only for fixture and seeding paths; a null is the
 * "author unknown" case that rule refuses.
 */
export async function insertFormVersion(
  exec: Executor,
  input: {
    formId: FormId;
    definition: FormDefinition;
    compiled: CompiledForm;
    compilerVersion: string;
    a2uiSpecVersion: string;
    semanticsVersion: string;
    /** Required rather than defaulted, so a publish path cannot drop it silently. */
    appearance: Appearance | null;
    publishedAt?: Date;
    publishedBy?: string | null;
  },
): Promise<FormVersionRow> {
  const [row] = await exec
    .insert(formVersions)
    .values({
      formId: input.formId,
      version: sql<number>`(select coalesce(max(${formVersions.version}), 0) + 1 from ${formVersions} where ${formVersions.formId} = ${input.formId})`,
      definition: input.definition,
      appearance: input.appearance,
      compiled: input.compiled,
      compilerVersion: input.compilerVersion,
      a2uiSpecVersion: input.a2uiSpecVersion,
      semanticsVersion: input.semanticsVersion,
      ...(input.publishedAt ? { publishedAt: input.publishedAt } : {}),
      publishedBy: input.publishedBy ?? null,
    })
    .returning();
  return row!;
}

/** Read one published form version, or `undefined`. */
export async function getFormVersion(
  exec: Executor,
  formId: FormId,
  version: number,
): Promise<FormVersionRow | undefined> {
  const [row] = await exec
    .select()
    .from(formVersions)
    .where(and(eq(formVersions.formId, formId), eq(formVersions.version, version)))
    .limit(1);
  return row;
}

/** The newest published version of a form, or `undefined` if it has never been published. */
export async function getLatestPublishedVersion(
  exec: Executor,
  formId: FormId,
): Promise<FormVersionRow | undefined> {
  const [row] = await exec
    .select()
    .from(formVersions)
    .where(eq(formVersions.formId, formId))
    .orderBy(desc(formVersions.version))
    .limit(1);
  return row;
}

/**
 * The localised title of each named form's newest published version, in one query.
 *
 * It reads published versions and never the open draft, so it cannot leak one to a caller
 * who may be told a form's name and not shown its draft. A form with nothing published is
 * absent.
 */
export async function publishedTitlesByForm(
  exec: Executor,
  formIds: readonly FormId[],
): Promise<Map<FormId, unknown>> {
  if (formIds.length === 0) return new Map();
  const rows = await exec
    .selectDistinctOn([formVersions.formId], {
      formId: formVersions.formId,
      title: sql<unknown>`${formVersions.definition} -> 'title'`.as("title"),
    })
    .from(formVersions)
    .where(inArray(formVersions.formId, [...formIds]))
    .orderBy(formVersions.formId, desc(formVersions.version));
  return new Map(rows.map((row) => [row.formId, row.title]));
}

/** The newest published version number of each named form, in one query. */
export async function latestVersionsByForm(
  exec: Executor,
  formIds: readonly FormId[],
): Promise<Map<FormId, number>> {
  if (formIds.length === 0) return new Map();
  const rows = await exec
    .selectDistinctOn([formVersions.formId], {
      formId: formVersions.formId,
      version: formVersions.version,
    })
    .from(formVersions)
    .where(inArray(formVersions.formId, [...formIds]))
    .orderBy(formVersions.formId, desc(formVersions.version));
  return new Map(rows.map((row) => [row.formId, row.version]));
}

/** All versions of a form, newest first. */
export async function listFormVersions(exec: Executor, formId: FormId): Promise<FormVersionRow[]> {
  return exec
    .select()
    .from(formVersions)
    .where(eq(formVersions.formId, formId))
    .orderBy(desc(formVersions.version));
}

/**
 * Move a form from one workspace to another; no published version or public address moves
 * with it. `undefined` when the form is absent or no longer in `from`. The caller must check
 * the target is not archived: `archivedAt` is a rule, not a constraint.
 */
export async function moveFormToWorkspace(
  exec: Executor,
  formId: FormId,
  workspaces: { readonly from: string; readonly to: string },
): Promise<FormRow | undefined> {
  const [row] = await exec
    .update(forms)
    .set({ workspaceId: workspaces.to })
    .where(and(eq(forms.formId, formId), eq(forms.workspaceId, workspaces.from)))
    .returning();
  return row;
}

/**
 * Update the per-form abuse-control settings. An absent key leaves that column alone, and
 * `minSubmitMs: null` means "use the deployment's configured floor".
 *
 * Deliberately narrow: `slug` and `defaultLocale` are identity and must stay unreachable.
 */
export async function updateFormSettings(
  exec: Executor,
  formId: FormId,
  settings: { challengeRequired?: boolean; minSubmitMs?: number | null },
): Promise<FormRow | undefined> {
  const patch = {
    ...(settings.challengeRequired === undefined
      ? {}
      : { challengeRequired: settings.challengeRequired }),
    ...(settings.minSubmitMs === undefined ? {} : { minSubmitMs: settings.minSubmitMs }),
  };
  // An empty `set` is a SQL syntax error in Drizzle, and saving nothing is legitimate.
  if (Object.keys(patch).length === 0) return getForm(exec, formId);
  const [row] = await exec.update(forms).set(patch).where(eq(forms.formId, formId)).returning();
  return row;
}
