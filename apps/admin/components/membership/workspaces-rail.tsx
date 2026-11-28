import Link from "next/link";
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
import {
  membersGrantHref,
  newGroupHref,
  type WorkspaceSubView,
} from "@/lib/membership/workspace-views";

export interface WorkspaceRailRow {
  readonly workspaceId: string;
  readonly name: string;
}

const SUB_ROWS: Partial<
  Record<
    WorkspaceSection,
    {
      readonly view: WorkspaceSubView;
      readonly label: MessageKey;
      readonly name: MessageKey;
      readonly crumb: MessageKey;
      readonly href: (workspaceId: string) => string;
    }
  >
> = {
  members: {
    view: "grant",
    label: "membership.grant.heading",
    name: "membership.grant.railName",
    crumb: "membership.grant.heading",
    href: membersGrantHref,
  },
  "access-groups": {
    view: "new",
    label: "membership.rail.new",
    name: "membership.groups.new",
    crumb: "membership.groups.new",
    href: newGroupHref,
  },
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
  const subRow = section === undefined ? undefined : SUB_ROWS[section];
  const subLabel = subRow !== undefined && sub === subRow.view ? t(subRow.crumb) : undefined;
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
                  (entry) => {
                    const row = SUB_ROWS[entry];
                    const onSub = entry === section && row !== undefined && sub === row.view;
                    return {
                      key: `section:${entry}`,
                      href: workspaceSectionHref(workspace.workspaceId, entry),
                      label: t(WORKSPACE_SECTION_LABELS[entry]),
                      current: entry === section && !onSub,
                      ...(row === undefined
                        ? {}
                        : {
                            expanded: true,
                            children: (
                              <ul className="qcms-rail__group">
                                <li>
                                  <Link
                                    href={row.href(workspace.workspaceId)}
                                    className="qcms-rail__link"
                                    data-rail-item={`section:${entry}:${row.view}`}
                                    aria-label={t(row.name)}
                                    {...(onSub ? { "aria-current": "page" as const } : {})}
                                  >
                                    {t(row.label)}
                                  </Link>
                                </li>
                              </ul>
                            ),
                          }),
                    };
                  },
                )}
              />
            ),
          })}
    />
  );
}
