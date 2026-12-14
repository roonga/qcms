import { and, asc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";

import { isAccessRole } from "../access-groups.js";
import {
  authMember,
  authOrganization,
  authTeam,
  authTeamMember,
  authUser,
} from "../schema/control/auth.js";
import { environments } from "../schema/control/environments.js";
import type { Executor } from "./executor.js";

// Grants are written only through QCMS endpoints, never the plugin's own: those endpoints are where the
// validation and the audit rows live, and the plugin's removal cascades run below any endpoint QCMS could
// gate.

/** A role whose statements are empty: a row carrying it grants nothing. */
export const EMPTY_MEMBER_ROLE = "member";

/** The one `member` role that is a grant: the Workspace administrator. */
export const OWNER_MEMBER_ROLE = "forms.owner";

function mintId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replaceAll("-", "")}`;
}

// A disabled or unclaimed account holds nothing and a suspended membership grants nothing,
// so every read a decision is made from joins the account and filters both. The
// administration lists below are not decisions and report the rows as they stand.
function accountHoldsGrants() {
  return and(isNull(authUser.disabledAt), isNotNull(authUser.claimedAt));
}

/**
 * The lock every membership write in one workspace takes, so a check and the write it
 * decided cannot interleave with another writer's (`docs/WORKSPACE_ACCESS.md` section 10).
 * It must be taken inside the write's own transaction, which is where it is released.
 */
export async function lockWorkspaceMembership(exec: Executor, workspaceId: string): Promise<void> {
  await exec.execute(
    sql`select pg_advisory_xact_lock(hashtext(${MEMBERSHIP_LOCK_CLASS}), hashtext(${workspaceId}))`,
  );
}

// The two-argument lock space, so these never meet the one-argument session locks the
// respondent path takes.
const MEMBERSHIP_LOCK_CLASS = "qcms.workspace.membership";

/**
 * A member row carries the Workspace administrator flag and nothing else: any other stored
 * name reads as the empty role, so a row written outside the API's own write path cannot
 * carry an access role.
 */
function memberRoleHeld(role: string): string {
  return role === OWNER_MEMBER_ROLE ? OWNER_MEMBER_ROLE : EMPTY_MEMBER_ROLE;
}

/**
 * A group row carries access roles only: the administrator flag lives on the member row,
 * so a `roles` entry naming it, or naming anything undeclared, grants nothing.
 */
function groupRolesHeld(roles: readonly string[]): readonly string[] {
  return roles.filter(isAccessRole);
}

/** One access group: a team row carrying a set of roles and one environment set. */
export interface AccessGroupRow {
  readonly teamId: string;
  readonly workspaceId: string;
  /** The administrator's own label, unique within the workspace. */
  readonly name: string;
  /** One or more of the five access roles. */
  readonly roles: readonly string[];
  /** Empty only where every role in the group ignores the environment set. */
  readonly environments: readonly string[];
  /** The external directory join key, written only by the group sync path. */
  readonly externalGroupId: string | null;
  readonly createdAt: Date;
}

const groupColumns = {
  teamId: authTeam.id,
  workspaceId: authTeam.organizationId,
  name: authTeam.name,
  roles: authTeam.roles,
  environments: authTeam.environments,
  externalGroupId: authTeam.externalGroupId,
  createdAt: authTeam.createdAt,
} as const;

/** One grant a caller holds: an access group plus the workspace it is in. */
export interface HeldGrant extends AccessGroupRow {
  readonly workspaceSlug: string;
  readonly workspaceName: string;
  readonly workspaceArchived: boolean;
}

/** What a caller holds in one workspace: the member row's role, and every team grant. */
export interface Membership {
  readonly workspaceId: string;
  /** `undefined` when the caller has no member row. {@link EMPTY_MEMBER_ROLE} is not a grant. */
  readonly memberRole: string | undefined;
  readonly grants: readonly AccessGroupRow[];
}

/**
 * Resolve one caller's membership in one workspace: the `member` row and the teams. Runs
 * on the control pool, the only one with any privilege on these tables.
 */
export async function resolveMembership(
  exec: Executor,
  userId: string,
  workspaceId: string,
): Promise<Membership> {
  const members = await exec
    .select({ role: authMember.role })
    .from(authMember)
    .innerJoin(authUser, eq(authUser.id, authMember.userId))
    .where(
      and(
        eq(authMember.userId, userId),
        eq(authMember.organizationId, workspaceId),
        accountHoldsGrants(),
      ),
    )
    .limit(1);

  const grants = await exec
    .select(groupColumns)
    .from(authTeamMember)
    .innerJoin(authTeam, eq(authTeam.id, authTeamMember.teamId))
    .innerJoin(authUser, eq(authUser.id, authTeamMember.userId))
    .where(
      and(
        eq(authTeamMember.userId, userId),
        eq(authTeam.organizationId, workspaceId),
        isNull(authTeamMember.suspendedAt),
        accountHoldsGrants(),
      ),
    )
    .orderBy(asc(authTeam.name));

  const role = members[0]?.role;
  return {
    workspaceId,
    memberRole: role === undefined ? undefined : memberRoleHeld(role),
    grants: grants.map((grant) => ({ ...grant, roles: groupRolesHeld(grant.roles) })),
  };
}

/** Every grant one caller holds, across every workspace. */
export async function listGrantsForUser(
  exec: Executor,
  userId: string,
): Promise<readonly HeldGrant[]> {
  return grantsForUser(exec, userId, false);
}

/**
 * The caller's places in groups that are suspended until an administrator re-confirms
 * them. They grant nothing; they are listed so the caller can be told why.
 */
export async function listSuspendedGrantsForUser(
  exec: Executor,
  userId: string,
): Promise<readonly HeldGrant[]> {
  return grantsForUser(exec, userId, true);
}

async function grantsForUser(
  exec: Executor,
  userId: string,
  suspended: boolean,
): Promise<readonly HeldGrant[]> {
  const rows = await exec
    .select({
      ...groupColumns,
      workspaceSlug: authOrganization.slug,
      workspaceName: authOrganization.name,
      workspaceArchived: sql<boolean>`${authOrganization.archivedAt} is not null`,
    })
    .from(authTeamMember)
    .innerJoin(authTeam, eq(authTeam.id, authTeamMember.teamId))
    .innerJoin(authOrganization, eq(authOrganization.id, authTeam.organizationId))
    .innerJoin(authUser, eq(authUser.id, authTeamMember.userId))
    .where(
      and(
        eq(authTeamMember.userId, userId),
        suspended ? isNotNull(authTeamMember.suspendedAt) : isNull(authTeamMember.suspendedAt),
        accountHoldsGrants(),
      ),
    )
    .orderBy(asc(authOrganization.slug), asc(authTeam.name));
  return rows.map((row) => ({ ...row, roles: groupRolesHeld(row.roles) }));
}

/** One workspace a caller has a `member` row in, with that row's role. */
export interface MemberWorkspace {
  readonly workspaceId: string;
  readonly slug: string;
  readonly name: string;
  readonly role: string;
  readonly archived: boolean;
}

/**
 * Every workspace one caller has a `member` row in. A caller may hold this without a team
 * grant or the other way round, so deciding an act needs both this and
 * {@link listGrantsForUser}.
 */
export async function listMemberWorkspacesForUser(
  exec: Executor,
  userId: string,
): Promise<readonly MemberWorkspace[]> {
  const rows = await exec
    .select({
      workspaceId: authMember.organizationId,
      slug: authOrganization.slug,
      name: authOrganization.name,
      role: authMember.role,
      archived: sql<boolean>`${authOrganization.archivedAt} is not null`,
    })
    .from(authMember)
    .innerJoin(authOrganization, eq(authOrganization.id, authMember.organizationId))
    .innerJoin(authUser, eq(authUser.id, authMember.userId))
    .where(and(eq(authMember.userId, userId), accountHoldsGrants()))
    .orderBy(asc(authOrganization.slug));
  return rows.map((row) => ({ ...row, role: memberRoleHeld(row.role) }));
}

/** One member row as the membership list reports it. */
export interface WorkspaceMemberRow {
  readonly userId: string;
  readonly email: string;
  readonly name: string;
  readonly role: string;
  readonly createdAt: Date;
  readonly disabledAt: Date | null;
  /** `null` while the account is unclaimed. */
  readonly claimedAt: Date | null;
}

/**
 * Every `member` row in one workspace. The API must restrict this to that workspace's
 * owners and the installation administrator.
 */
export async function listWorkspaceMembers(
  exec: Executor,
  workspaceId: string,
): Promise<readonly WorkspaceMemberRow[]> {
  return exec
    .select({
      userId: authMember.userId,
      email: authUser.email,
      name: authUser.name,
      role: authMember.role,
      createdAt: authMember.createdAt,
      disabledAt: authUser.disabledAt,
      claimedAt: authUser.claimedAt,
    })
    .from(authMember)
    .innerJoin(authUser, eq(authUser.id, authMember.userId))
    .where(eq(authMember.organizationId, workspaceId))
    .orderBy(asc(authUser.email));
}

/** Every access group in one workspace, oldest name first. */
export async function listAccessGroups(
  exec: Executor,
  workspaceId: string,
): Promise<readonly AccessGroupRow[]> {
  return exec
    .select(groupColumns)
    .from(authTeam)
    .where(eq(authTeam.organizationId, workspaceId))
    .orderBy(asc(authTeam.name));
}

/** One access group by id, or `undefined`. */
export async function getAccessGroup(
  exec: Executor,
  teamId: string,
): Promise<AccessGroupRow | undefined> {
  const rows = await exec
    .select(groupColumns)
    .from(authTeam)
    .where(eq(authTeam.id, teamId))
    .limit(1);
  return rows[0];
}

/**
 * Whether a stored name is already taken in this workspace. Uniqueness is the write
 * path's to enforce; the plugin does not enforce it on team names.
 */
export async function isAccessGroupNameTaken(
  exec: Executor,
  workspaceId: string,
  name: string,
  exceptTeamId?: string,
): Promise<boolean> {
  const rows = await exec
    .select({ id: authTeam.id })
    .from(authTeam)
    .where(and(eq(authTeam.organizationId, workspaceId), eq(authTeam.name, name)));
  return rows.some((row) => row.id !== exceptTeamId);
}

/** One holder of an access group. */
export interface AccessGroupHolderRow {
  readonly userId: string;
  readonly email: string;
  readonly name: string;
  readonly createdAt: Date;
  /** Set while a credential reset or a reactivation holds the grant until re-confirmed. */
  readonly suspendedAt: Date | null;
  /** The account that performed that act; it never re-confirms what it suspended. */
  readonly suspendedBy: string | null;
}

/** Who holds one access group's grant. */
export async function listAccessGroupHolders(
  exec: Executor,
  teamId: string,
): Promise<readonly AccessGroupHolderRow[]> {
  return exec
    .select({
      userId: authTeamMember.userId,
      email: authUser.email,
      name: authUser.name,
      createdAt: authTeamMember.createdAt,
      suspendedAt: authTeamMember.suspendedAt,
      suspendedBy: authTeamMember.suspendedBy,
    })
    .from(authTeamMember)
    .innerJoin(authUser, eq(authUser.id, authTeamMember.userId))
    .where(eq(authTeamMember.teamId, teamId))
    .orderBy(asc(authUser.email));
}

/** What {@link createAccessGroup} writes. */
export interface NewAccessGroup {
  readonly workspaceId: string;
  readonly name: string;
  readonly roles: readonly string[];
  readonly environments: readonly string[];
}

/**
 * Create one access group; validation and the audit row are the caller's. `externalGroupId` is deliberately
 * not a parameter: only the sync path may write it.
 */
export async function createAccessGroup(
  exec: Executor,
  group: NewAccessGroup,
): Promise<AccessGroupRow> {
  const rows = await exec
    .insert(authTeam)
    .values({
      id: mintId("tm"),
      name: group.name,
      organizationId: group.workspaceId,
      roles: [...group.roles],
      environments: [...group.environments],
    })
    .returning(groupColumns);
  const created = rows[0];
  if (created === undefined) throw new Error("the access group insert returned no row");
  return created;
}

/**
 * Rename one access group or change its roles and environments. The caller writes one
 * `group` audit row naming both sides of the change, whoever holds it.
 */
export async function updateAccessGroup(
  exec: Executor,
  teamId: string,
  update: {
    readonly name: string;
    readonly roles: readonly string[];
    readonly environments: readonly string[];
    readonly updatedAt: Date;
  },
): Promise<AccessGroupRow | undefined> {
  const rows = await exec
    .update(authTeam)
    .set({
      name: update.name,
      roles: [...update.roles],
      environments: [...update.environments],
      updatedAt: update.updatedAt,
    })
    .where(eq(authTeam.id, teamId))
    .returning(groupColumns);
  return rows[0];
}

/**
 * Remove one access group, and with it every grant it carried. The caller must read the holders and write
 * one audit `revoke` row each in the same transaction, or the cascade goes unaudited.
 */
export async function deleteAccessGroup(exec: Executor, teamId: string): Promise<boolean> {
  const rows = await exec.delete(authTeam).where(eq(authTeam.id, teamId)).returning({
    id: authTeam.id,
  });
  return rows.length > 0;
}

/**
 * Make somebody a member with the empty role, unless they already have a member row.
 * Every grant holder needs one, because the plugin's team queries assume it. Never
 * downgrades an owner: an existing row is left exactly as it is.
 */
export async function ensureWorkspaceMember(
  exec: Executor,
  workspaceId: string,
  userId: string,
): Promise<{ readonly created: boolean; readonly role: string }> {
  const existing = await exec
    .select({ role: authMember.role })
    .from(authMember)
    .where(and(eq(authMember.organizationId, workspaceId), eq(authMember.userId, userId)))
    .limit(1);
  const held = existing[0];
  if (held !== undefined) return { created: false, role: held.role };

  await exec.insert(authMember).values({
    id: mintId("mbr"),
    organizationId: workspaceId,
    userId,
    role: EMPTY_MEMBER_ROLE,
  });
  return { created: true, role: EMPTY_MEMBER_ROLE };
}

/**
 * Set a member row's role. Returns `undefined` when there is no member row, rather than
 * creating one.
 */
export async function setMemberRole(
  exec: Executor,
  workspaceId: string,
  userId: string,
  role: string,
): Promise<string | undefined> {
  const rows = await exec
    .update(authMember)
    .set({ role })
    .where(and(eq(authMember.organizationId, workspaceId), eq(authMember.userId, userId)))
    .returning({ role: authMember.role });
  return rows[0]?.role;
}

/** One Workspace administrator of a workspace, and whether the guard counts it. */
export interface WorkspaceAdministratorRow {
  readonly userId: string;
  /**
   * Active and claimed. A disabled or unclaimed administrator cannot administer anything,
   * so it never satisfies the last-administrator guard (criterion 87).
   */
  readonly counts: boolean;
}

/**
 * Every Workspace administrator member row, with whether the account behind it is active
 * and claimed. The Site administrator role is deliberately absent: it never satisfies the
 * guard (`docs/WORKSPACE_ACCESS.md` section 10).
 */
export async function listWorkspaceAdministrators(
  exec: Executor,
  workspaceId: string,
): Promise<readonly WorkspaceAdministratorRow[]> {
  const rows = await exec
    .select({
      userId: authMember.userId,
      counts: sql<boolean>`${authUser.disabledAt} is null and ${authUser.claimedAt} is not null`,
    })
    .from(authMember)
    .innerJoin(authUser, eq(authUser.id, authMember.userId))
    .where(and(eq(authMember.organizationId, workspaceId), eq(authMember.role, OWNER_MEMBER_ROLE)))
    .orderBy(asc(authMember.userId));
  return rows;
}

/** One workspace's Workspace administrator, named, as a list read reports it. */
export interface NamedWorkspaceAdministratorRow extends WorkspaceAdministratorRow {
  readonly workspaceId: string;
  readonly email: string;
  readonly name: string;
}

/**
 * {@link listWorkspaceAdministrators} for several workspaces at once, with each account's
 * address and display name, so a list screen reads a person rather than an id.
 */
export async function listWorkspaceAdministratorsFor(
  exec: Executor,
  workspaceIds: readonly string[],
): Promise<readonly NamedWorkspaceAdministratorRow[]> {
  if (workspaceIds.length === 0) return [];
  return exec
    .select({
      workspaceId: authMember.organizationId,
      userId: authMember.userId,
      email: authUser.email,
      name: authUser.name,
      counts: sql<boolean>`${authUser.disabledAt} is null and ${authUser.claimedAt} is not null`,
    })
    .from(authMember)
    .innerJoin(authUser, eq(authUser.id, authMember.userId))
    .where(
      and(
        inArray(authMember.organizationId, [...workspaceIds]),
        eq(authMember.role, OWNER_MEMBER_ROLE),
      ),
    )
    .orderBy(asc(authMember.organizationId), asc(authUser.email));
}

/**
 * Remove one member row. The workspace, the account and the account's other
 * workspaces all stand: nothing here deletes a workspace.
 */
export async function removeMembership(
  exec: Executor,
  workspaceId: string,
  userId: string,
): Promise<boolean> {
  const rows = await exec
    .delete(authMember)
    .where(and(eq(authMember.organizationId, workspaceId), eq(authMember.userId, userId)))
    .returning({ id: authMember.id });
  return rows.length > 0;
}

/**
 * Every access group one account holds in one workspace, suspended holds included: a
 * removal takes them all, and the caller writes one revoke row each.
 */
export async function listAccessGroupsHeldIn(
  exec: Executor,
  workspaceId: string,
  userId: string,
): Promise<readonly AccessGroupRow[]> {
  return exec
    .select(groupColumns)
    .from(authTeamMember)
    .innerJoin(authTeam, eq(authTeam.id, authTeamMember.teamId))
    .where(and(eq(authTeamMember.userId, userId), eq(authTeam.organizationId, workspaceId)))
    .orderBy(asc(authTeam.name));
}

/** Add one holder to an access group: team membership is the grant. */
export async function addAccessGroupHolder(
  exec: Executor,
  teamId: string,
  userId: string,
): Promise<boolean> {
  const existing = await exec
    .select({ id: authTeamMember.id })
    .from(authTeamMember)
    .where(and(eq(authTeamMember.teamId, teamId), eq(authTeamMember.userId, userId)))
    .limit(1);
  if (existing.length > 0) return false;

  await exec.insert(authTeamMember).values({
    id: mintId("tmm"),
    teamId,
    userId,
    // The plugin's own uniqueness key, optional on its side. Written so a double grant
    // is a constraint violation rather than two rows.
    membershipKey: `${teamId}:${userId}`,
  });
  return true;
}

/** Take one holder out of an access group. The caller writes the audit revoke row. */
export async function removeAccessGroupHolder(
  exec: Executor,
  teamId: string,
  userId: string,
): Promise<boolean> {
  const rows = await exec
    .delete(authTeamMember)
    .where(and(eq(authTeamMember.teamId, teamId), eq(authTeamMember.userId, userId)))
    .returning({ id: authTeamMember.id });
  return rows.length > 0;
}

/** Whether somebody holds one access group's grant. */
export async function holdsAccessGroup(
  exec: Executor,
  teamId: string,
  userId: string,
): Promise<boolean> {
  const rows = await exec
    .select({ id: authTeamMember.id })
    .from(authTeamMember)
    .where(and(eq(authTeamMember.teamId, teamId), eq(authTeamMember.userId, userId)))
    .limit(1);
  return rows.length > 0;
}

/**
 * The active, claimed accounts holding one role in one environment of a workspace, through
 * an unsuspended hold: the people who could act as a second holder of it.
 */
export async function listActiveRoleHolders(
  exec: Executor,
  input: { readonly workspaceId: string; readonly role: string; readonly environment: string },
): Promise<readonly string[]> {
  const rows = await exec
    .selectDistinct({ userId: authTeamMember.userId })
    .from(authTeamMember)
    .innerJoin(authTeam, eq(authTeam.id, authTeamMember.teamId))
    .innerJoin(authUser, eq(authUser.id, authTeamMember.userId))
    .where(
      and(
        eq(authTeam.organizationId, input.workspaceId),
        sql`${input.role} = any(${authTeam.roles})`,
        sql`${input.environment} = any(${authTeam.environments})`,
        isNull(authTeamMember.suspendedAt),
        accountHoldsGrants(),
      ),
    )
    .orderBy(asc(authTeamMember.userId));
  return rows.map((row) => row.userId);
}

/** One access group naming an environment, as the drop command's refusal lists it. */
export interface EnvironmentNamingGroup {
  readonly teamId: string;
  readonly workspaceSlug: string;
  readonly name: string;
}

/**
 * Every access group whose environment set names this environment. The drop command
 * must refuse while any group does, and never re-scope a grant itself.
 */
export async function listGroupsNamingEnvironment(
  exec: Executor,
  environment: string,
): Promise<readonly EnvironmentNamingGroup[]> {
  return exec
    .select({
      teamId: authTeam.id,
      workspaceSlug: authOrganization.slug,
      name: authTeam.name,
    })
    .from(authTeam)
    .innerJoin(authOrganization, eq(authOrganization.id, authTeam.organizationId))
    .where(sql`${environment} = any(${authTeam.environments})`)
    .orderBy(asc(authOrganization.slug), asc(authTeam.name));
}

/** The live environment set, in `control.environments` row order. */
export async function listEnvironmentNames(exec: Executor): Promise<readonly string[]> {
  const rows = await exec
    .select({ name: environments.name })
    .from(environments)
    .orderBy(asc(environments.position));
  return rows.map((row) => row.name);
}

/**
 * Turn the per-workspace two-person switch on or off; it covers `prod` releases, `prod` endpoint changes and
 * the self-grant rule alike. The caller must write the audit `setting` row in the same transaction.
 */
export async function setRequireSecondApprover(
  exec: Executor,
  workspaceId: string,
  value: boolean,
): Promise<boolean | undefined> {
  const rows = await exec
    .update(authOrganization)
    .set({ requireSecondApprover: value })
    .where(eq(authOrganization.id, workspaceId))
    .returning({ value: authOrganization.requireSecondApprover });
  return rows[0]?.value;
}

/** An account as a grant write resolves it, with the state that decides whether it may be added. */
export interface GrantSubjectRow {
  readonly userId: string;
  readonly email: string;
  readonly name: string;
  /** Set while the account is disabled. */
  readonly disabledAt: Date | null;
  /** `null` while the account is unclaimed. */
  readonly claimedAt: Date | null;
}

const grantSubjectColumns = {
  userId: authUser.id,
  email: authUser.email,
  name: authUser.name,
  disabledAt: authUser.disabledAt,
  claimedAt: authUser.claimedAt,
} as const;

/**
 * Resolve an account by its address, for a grant write that names a person. Case-sensitive
 * on purpose: the address a Workspace administrator types must be the stored one exactly,
 * and a near miss gets the same answer as an unknown address.
 */
export async function findUserByEmail(
  exec: Executor,
  email: string,
): Promise<GrantSubjectRow | undefined> {
  const rows = await exec
    .select(grantSubjectColumns)
    .from(authUser)
    .where(eq(authUser.email, email))
    .limit(1);
  return rows[0];
}

/** Resolve accounts by id, for a list that names people. */
export async function findUsersByIds(
  exec: Executor,
  userIds: readonly string[],
): Promise<readonly GrantSubjectRow[]> {
  if (userIds.length === 0) return [];
  return exec
    .select(grantSubjectColumns)
    .from(authUser)
    .where(inArray(authUser.id, [...userIds]));
}
