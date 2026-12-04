import { RailFrame, RailTree } from "@/components/rail-frame";
import { t, type MessageKey } from "@/lib/i18n/en";
import {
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
 * The Workspace area rail: the current workspace's sections. The switcher in the top bar is the
 * only chooser, so none is named here, and the full list is a Site configuration screen.
 */
export function WorkspacesRail({
  workspace,
  section,
  sub,
  archivable = true,
}: {
  readonly workspace?: WorkspaceRailRow;
  readonly section?: WorkspaceSection;
  /** The installation holds two or more workspaces, however many of them the caller can open. */
  readonly archivable?: boolean;
  readonly sub?: WorkspaceSubView | undefined;
}) {
  const subject = t(workspaceAreaLabel());
  const subView = section === undefined ? undefined : SUB_VIEWS[section];
  const subLabel = subView !== undefined && sub === subView.view ? t(subView.crumb) : undefined;
  return (
    <RailFrame
      subject={subject}
      testId="qcms-workspaces-rail"
      crumbs={{
        workspaceArea: subject,
        ...(workspace === undefined ? {} : { workspace: workspace.name }),
        ...(subLabel === undefined ? {} : { sub: subLabel }),
      }}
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
