import type { MessageKey } from "../i18n/en.ts";

export const WORKSPACES_ROOT = "/workspaces";

/** Each section of one workspace is its own screen, in the rail's order; the first is where the workspace's own address lands. */
export const WORKSPACE_SECTIONS = [
  "members",
  "access-groups",
  "settings",
  "audit",
  "archive",
] as const;

export type WorkspaceSection = (typeof WORKSPACE_SECTIONS)[number];

/**
 * The sections a site with one workspace has: archiving is refused while the workspace owns a
 * form, and one workspace has nowhere to move its forms to.
 */
export const WORKSPACE_SECTIONS_AT_ONE: readonly WorkspaceSection[] = WORKSPACE_SECTIONS.filter(
  (entry) => entry !== "archive",
);

export const FIRST_WORKSPACE_SECTION: WorkspaceSection = "members";

/** The area shows one workspace at a time, so its name is singular wherever it is drawn. */
export function workspaceAreaLabel(): MessageKey {
  return "membership.area.titleOne";
}

export const WORKSPACE_SECTION_LABELS: Readonly<Record<WorkspaceSection, MessageKey>> = {
  members: "membership.members.heading",
  "access-groups": "membership.groups.heading",
  settings: "membership.settings.heading",
  audit: "membership.audit.heading",
  archive: "membership.archive.heading",
};

export function workspaceSectionHref(workspaceId: string, section: WorkspaceSection): string {
  return `${WORKSPACES_ROOT}/${encodeURIComponent(workspaceId)}/${section}`;
}

/**
 * The Audit screen's tabs; the Assistant tab is where the old assistant-actions address lands, and
 * Requests holds this workspace's approval requests.
 */
export const AUDIT_TABS = ["access", "assistant", "requests"] as const;

export type AuditTab = (typeof AUDIT_TABS)[number];

export function auditTabOf(
  params: Readonly<Record<string, string | string[] | undefined>>,
): AuditTab {
  const raw = params["tab"];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return AUDIT_TABS.find((tab) => tab === value) ?? "access";
}

export function auditTabHref(workspaceId: string, tab: AuditTab): string {
  const base = workspaceSectionHref(workspaceId, "audit");
  return tab === "access" ? base : `${base}?tab=${tab}`;
}

export function workspaceHref(workspaceId: string): string {
  return workspaceSectionHref(workspaceId, FIRST_WORKSPACE_SECTION);
}
