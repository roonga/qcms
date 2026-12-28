import type { MessageKey } from "../i18n/index.ts";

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

/** The rail's rows. Archive workspace is a sub-action under More actions on Settings, whose row stays current there. */
export const WORKSPACE_RAIL_SECTIONS: readonly WorkspaceSection[] = WORKSPACE_SECTIONS.filter(
  (entry) => entry !== "archive",
);

/** The rail row current on a section's screen. */
export function workspaceRailSection(section: WorkspaceSection): WorkspaceSection {
  return section === "archive" ? "settings" : section;
}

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
