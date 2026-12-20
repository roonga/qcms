import { and, desc, eq, inArray, like, or, sql } from "drizzle-orm";

import { accessAudit, type AccessAuditKind } from "../schema/control/access-audit.js";
import { authMember } from "../schema/control/auth.js";
import type { Executor } from "./executor.js";

// The write must carry no `RETURNING`: it runs on the environment pool too, where
// `qcms_app_<env>` holds `INSERT` and no `SELECT`.

/** The audit actor of an act run from the command line, which names no account. */
export const SYSTEM_AUDIT_ACTOR = "system";

/** One audit row to append. `occurredAt` defaults to the column's `now()`. */
export interface AccessAuditEntry {
  /** The administrator's account, or the IdP subject under single sign-on. */
  readonly actor: string;
  /** The workspace the act was performed in, or whose form owns the data read. */
  readonly workspaceId: string;
  readonly environment?: string | undefined;
  readonly formId?: string | undefined;
  readonly kind: AccessAuditKind;
  /** Must carry no answer value, respondent identifier or `LocalizedText` content. */
  readonly detail?: string | undefined;
  readonly occurredAt?: Date | undefined;
}

/** One audit row as it is read back. */
export interface AccessAuditRow {
  readonly id: string;
  readonly actor: string;
  readonly workspaceId: string;
  readonly environment: string | null;
  readonly formId: string | null;
  readonly kind: string;
  readonly occurredAt: Date;
  readonly detail: string | null;
}

/** Append one audit row. Never add `RETURNING`: see the note above. */
export async function writeAccessAuditRow(exec: Executor, entry: AccessAuditEntry): Promise<void> {
  await exec.insert(accessAudit).values({
    actor: entry.actor,
    workspaceId: entry.workspaceId,
    environment: entry.environment ?? null,
    formId: entry.formId ?? null,
    kind: entry.kind,
    ...(entry.occurredAt === undefined ? {} : { occurredAt: entry.occurredAt }),
    detail: entry.detail ?? null,
  });
}

const auditColumns = {
  id: accessAudit.id,
  actor: accessAudit.actor,
  workspaceId: accessAudit.workspaceId,
  environment: accessAudit.environment,
  formId: accessAudit.formId,
  kind: accessAudit.kind,
  occurredAt: accessAudit.occurredAt,
  detail: accessAudit.detail,
} as const;

/** Read one workspace's audit on the control pool, the only pool with SELECT here; return newest rows first. */
export async function listAccessAudit(
  exec: Executor,
  workspaceId: string,
  options: {
    readonly limit?: number;
    readonly offset?: number;
    readonly kind?: string;
    readonly actor?: string;
  } = {},
): Promise<{ readonly rows: readonly AccessAuditRow[]; readonly total: number }> {
  const where = and(
    eq(accessAudit.workspaceId, workspaceId),
    options.kind === undefined ? undefined : eq(accessAudit.kind, options.kind),
    options.actor === undefined ? undefined : eq(accessAudit.actor, options.actor),
  );

  const rows = await exec
    .select(auditColumns)
    .from(accessAudit)
    .where(where)
    .orderBy(desc(accessAudit.occurredAt), desc(accessAudit.seq))
    .limit(options.limit ?? 50)
    .offset(options.offset ?? 0);

  const counted = await exec
    .select({ total: sql<number>`count(*)::int` })
    .from(accessAudit)
    .where(where);

  return { rows, total: counted[0]?.total ?? 0 };
}

/** The accounts one workspace's audit names, each once, most recently active first, at most `limit`. */
export async function listAccessAuditActors(
  exec: Executor,
  workspaceId: string,
  options: { readonly limit?: number } = {},
): Promise<readonly string[]> {
  const rows = await exec
    .select({ actor: accessAudit.actor })
    .from(accessAudit)
    .where(eq(accessAudit.workspaceId, workspaceId))
    .groupBy(accessAudit.actor)
    .orderBy(desc(sql`max(${accessAudit.occurredAt})`), accessAudit.actor)
    .limit(options.limit ?? 100);
  return rows.map((row) => row.actor);
}

/** How many rows one workspace's audit holds, by kind. */
export async function countAccessAuditByKind(
  exec: Executor,
  workspaceId: string,
): Promise<Readonly<Record<string, number>>> {
  const rows = await exec
    .select({ kind: accessAudit.kind, total: sql<number>`count(*)::int` })
    .from(accessAudit)
    .where(eq(accessAudit.workspaceId, workspaceId))
    .groupBy(accessAudit.kind);
  return Object.fromEntries(rows.map((row) => [row.kind, row.total]));
}

/** What ties an account to one workspace: membership now, an act in its audit, or a grant there. */
export interface WorkspaceAccountEvidence {
  readonly members: readonly string[];
  readonly actors: readonly string[];
  /** The `detail` of each grant or administrator row naming one of the accounts. */
  readonly grantDetails: readonly string[];
}

function likeLiteral(value: string): string {
  return value.replace(/[\\%_]/gu, (char) => `\\${char}`);
}

/** Which of these accounts this workspace has ever held or seen act, for the caller to confirm. */
export async function workspaceAccountEvidence(
  exec: Executor,
  workspaceId: string,
  userIds: readonly string[],
): Promise<WorkspaceAccountEvidence> {
  if (userIds.length === 0) return { members: [], actors: [], grantDetails: [] };
  const ids = [...userIds];
  const [members, actors, granted] = await Promise.all([
    exec
      .select({ userId: authMember.userId })
      .from(authMember)
      .where(and(eq(authMember.organizationId, workspaceId), inArray(authMember.userId, ids))),
    exec
      .selectDistinct({ actor: accessAudit.actor })
      .from(accessAudit)
      .where(and(eq(accessAudit.workspaceId, workspaceId), inArray(accessAudit.actor, ids))),
    exec
      .select({ detail: accessAudit.detail })
      .from(accessAudit)
      .where(
        and(
          eq(accessAudit.workspaceId, workspaceId),
          inArray(accessAudit.kind, ["grant", "administrator"]),
          or(...ids.map((id) => like(accessAudit.detail, `%subject=${likeLiteral(id)}%`))),
        ),
      ),
  ]);
  return {
    members: members.map((row) => row.userId),
    actors: actors.map((row) => row.actor),
    grantDetails: granted.flatMap((row) => (row.detail === null ? [] : [row.detail])),
  };
}
