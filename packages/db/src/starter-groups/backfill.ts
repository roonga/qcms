import { starterGroups, type StarterGroup } from "../access-groups.js";
import { SYSTEM_AUDIT_ACTOR, writeAccessAuditRow } from "../queries/access-audit.js";
import type { Executor } from "../queries/executor.js";
import {
  createAccessGroup,
  listAccessGroups,
  listEnvironmentNames,
  lockWorkspaceMembership,
  type AccessGroupRow,
} from "../queries/grants.js";
import { listActiveWorkspaces } from "../queries/workspaces.js";

/** Why a starter group was left alone: its name, or its role and environment set, is already taken. */
export type StarterGroupSkip = "name" | "roles-and-environments";

/** One starter group the backfill left alone, and the group already holding its place. */
export interface SkippedStarterGroup {
  readonly name: string;
  readonly because: StarterGroupSkip;
  readonly existingName: string;
}

/** What the backfill did in one workspace. */
export interface BackfilledWorkspace {
  readonly workspaceId: string;
  readonly slug: string;
  readonly created: readonly string[];
  readonly skipped: readonly SkippedStarterGroup[];
}

/** What the backfill did across the installation. */
export interface StarterGroupBackfill {
  readonly environments: readonly string[];
  readonly workspaces: readonly BackfilledWorkspace[];
  readonly created: number;
}

function sameSet(left: readonly string[], right: readonly string[]): boolean {
  const held = new Set(left);
  return held.size === new Set(right).size && right.every((value) => held.has(value));
}

/**
 * The group already holding a starter group's place, or `undefined`. A name match is reported
 * first: a group an administrator renamed to Authors is a clearer answer than one that happens
 * to carry the same roles.
 */
function placeTaken(
  starter: StarterGroup,
  existing: readonly AccessGroupRow[],
): SkippedStarterGroup | undefined {
  const named = existing.find((group) => group.name === starter.name);
  if (named !== undefined) {
    return { name: starter.name, because: "name", existingName: named.name };
  }
  const scoped = existing.find(
    (group) =>
      sameSet(group.roles, starter.roles) && sameSet(group.environments, starter.environments),
  );
  if (scoped === undefined) return undefined;
  return { name: starter.name, because: "roles-and-environments", existingName: scoped.name };
}

function createdDetail(group: AccessGroupRow): string {
  return (
    `group=created name=${JSON.stringify(group.name)} ` +
    `roles=${group.roles.join(",")} environments=${group.environments.join(",")}`
  );
}

async function backfillWorkspace(
  exec: Executor,
  workspace: { readonly id: string; readonly slug: string },
  starters: readonly StarterGroup[],
): Promise<BackfilledWorkspace> {
  return exec.transaction(async (tx) => {
    // The same lock the API's group-create path takes: the database enforces no name
    // uniqueness, so a concurrent create would otherwise land a second Authors.
    await lockWorkspaceMembership(tx, workspace.id);
    const existing: AccessGroupRow[] = [...(await listAccessGroups(tx, workspace.id))];
    const created: string[] = [];
    const skipped: SkippedStarterGroup[] = [];
    for (const starter of starters) {
      const taken = placeTaken(starter, existing);
      if (taken !== undefined) {
        skipped.push(taken);
        continue;
      }
      const group = await createAccessGroup(tx, {
        workspaceId: workspace.id,
        name: starter.name,
        roles: starter.roles,
        environments: starter.environments,
      });
      await writeAccessAuditRow(tx, {
        actor: SYSTEM_AUDIT_ACTOR,
        workspaceId: workspace.id,
        kind: "group",
        ...(group.environments.length === 1 ? { environment: group.environments[0] } : {}),
        detail: createdDetail(group),
      });
      existing.push(group);
      created.push(group.name);
    }
    return { workspaceId: workspace.id, slug: workspace.slug, created, skipped };
  });
}

/**
 * Give every active workspace the four starter groups of `docs/WORKSPACE_ACCESS.md` section 4,
 * empty. It adds nobody, and it skips a group whose name, or whose role and environment set, is
 * already there, so a repeated run creates nothing twice. `onWorkspace` is told as each workspace
 * commits, so a caller can say how far a failed run got. An archived workspace is left alone:
 * the API refuses a group create there, and there is no unarchive.
 */
export async function backfillStarterGroups(
  exec: Executor,
  onWorkspace?: (workspace: BackfilledWorkspace) => void,
): Promise<StarterGroupBackfill> {
  const environments = await listEnvironmentNames(exec);
  const starters = starterGroups(environments);
  const workspaces: BackfilledWorkspace[] = [];
  for (const workspace of await listActiveWorkspaces(exec)) {
    const done = await backfillWorkspace(exec, workspace, starters);
    workspaces.push(done);
    onWorkspace?.(done);
  }
  return {
    environments,
    workspaces,
    created: workspaces.reduce((total, workspace) => total + workspace.created.length, 0),
  };
}
