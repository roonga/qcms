import type { ReactNode } from "react";

import { RailFrame, RailTree } from "@/components/rail-frame";
import { t, type MessageKey } from "@/lib/i18n/en";
import {
  ALL_WORKSPACES_PATH,
  workspaceAreaLabel,
  WORKSPACE_SECTION_LABELS,
  WORKSPACE_SECTIONS,
  WORKSPACE_SECTIONS_AT_ONE,
  workspaceSectionHref,
  type WorkspaceSection,
} from "@/lib/membership/sections";
import type { WorkspaceSubView } from "@/lib/membership/workspace-views";

export interface WorkspaceRailRow {
  readonly workspaceId: string;
  readonly name: string;
}

/**
 * The sub views that are screens of their own. The rail lists an area's own screens, so each is
 * reached from its section's heading row and named by the breadcrumb, never by a rail row.
 */
const SUB_VIEWS: Partial<
  Record<WorkspaceSection, { readonly view: WorkspaceSubView; readonly crumb: MessageKey }>
> = {
  members: { view: "grant", crumb: "membership.grant.heading" },
  "access-groups": { view: "new", crumb: "membership.groups.new" },
};

/**
 * The Workspaces area rail: the current workspace's sections, and inside one of them the way
 * back to the full list. The switcher in the top bar is the only chooser, so none is named here.
 * With one workspace there is no list to go back to, so the area names itself in the singular
 * and offers no way to one.
 */
export function WorkspacesRail({
  workspace,
  section,
  sub,
  multiple = true,
  archivable = multiple,
  filters,
}: {
  readonly workspace?: WorkspaceRailRow;
  readonly section?: WorkspaceSection;
  /** The caller can open more than one workspace. */
  readonly multiple?: boolean;
  /** The installation holds two or more workspaces, however many of them the caller can open. */
  readonly archivable?: boolean;
  readonly sub?: WorkspaceSubView | undefined;
  /** The current screen's own Filters form, where it has one. */
  readonly filters?: ReactNode;
}) {
  const subject = t(workspaceAreaLabel(multiple));
  const subView = section === undefined ? undefined : SUB_VIEWS[section];
  const subLabel = subView !== undefined && sub === subView.view ? t(subView.crumb) : undefined;
  return (
    <RailFrame
      subject={subject}
      testId="qcms-workspaces-rail"
      {...(section === undefined || !multiple
        ? {}
        : {
            context: { href: ALL_WORKSPACES_PATH, label: t("membership.workspace.allWorkspaces") },
          })}
      crumbs={{
        workspaceArea: subject,
        ...(workspace === undefined ? {} : { workspace: workspace.name }),
        ...(subLabel === undefined ? {} : { sub: subLabel }),
      }}
      {...(filters === undefined ? {} : { filters })}
      {...(workspace === undefined
        ? {}
        : {
            sections: (
              <RailTree
                items={(archivable ? WORKSPACE_SECTIONS : WORKSPACE_SECTIONS_AT_ONE).map(
                  (entry) => ({
                    key: `section:${entry}`,
                    href: workspaceSectionHref(workspace.workspaceId, entry),
                    label: t(WORKSPACE_SECTION_LABELS[entry]),
                    current: entry === section,
                  }),
                )}
              />
            ),
          })}
    />
  );
}
