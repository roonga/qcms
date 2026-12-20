import Link from "next/link";
import type { ReactNode } from "react";

import { PinnedDisclosure } from "@/components/pinned-disclosure";
import { RailIcon, type RailIconName } from "@/components/rail-icon";
import { ShellBreadcrumb } from "@/components/shell/shell-breadcrumb";
import { RailExpand } from "@/components/sidebar-toggle";
import { t } from "@/lib/i18n/en";
import type { CrumbNames } from "@/lib/shell/breadcrumbs";
import { RAIL_REGION_ID } from "@/lib/sidebar";

/* The rail is the area's list of screens, with no title, no actions, no sub-menus and no back rows.
   Filters belong in the content column, except on Forms and Questions, whose list filters are the
   area's own primary controls and are all their rails hold. */
export function RailFrame({
  subject,
  menu,
  sections,
  children,
  filters,
  crumbs,
  testId = "qcms-rail",
}: {
  /** The rail landmark's accessible name. */
  readonly subject: string;
  /** The disclosure's name below the sidebar breakpoint, where the rail collapses. */
  readonly menu?: string;
  readonly sections?: ReactNode;
  readonly children?: ReactNode;
  /** Forms and Questions only: the list's own filters. */
  readonly filters?: ReactNode;
  readonly crumbs?: CrumbNames;
  readonly testId?: string;
}) {
  return (
    <>
      <aside id={RAIL_REGION_ID} className="qcms-rail" aria-label={subject} data-testid={testId}>
        <PinnedDisclosure query="(min-width: 64rem)" className="qcms-rail__disclosure">
          <summary className="qcms-rail__summary qcms-rail__summary--area">
            <span className="qcms-rail__summary-text" data-testid="qcms-rail-label">
              {menu ?? t("rail.menu")}
            </span>
            <span className="qcms-rail__chevron" aria-hidden="true">
              {"›"}
            </span>
          </summary>
          <div className="qcms-rail__body">
            {sections !== undefined && (
              // Name the navigation for its subject so screen-reader landmarks distinguish it from the shell navigation.
              <nav aria-label={t("rail.sections", { subject })}>{sections}</nav>
            )}
            {children}
            {filters}
          </div>
        </PinnedDisclosure>
        <RailExpand />
      </aside>
      <ShellBreadcrumb {...(crumbs === undefined ? {} : { names: crumbs })} />
    </>
  );
}

/** A screen whose area has no rail rows and nothing to filter: the breadcrumb row, and no rail. */
export function RailCrumbsOnly({ crumbs }: { readonly crumbs?: CrumbNames }) {
  return <ShellBreadcrumb {...(crumbs === undefined ? {} : { names: crumbs })} />;
}

export interface RailTreeItem {
  /** The `data-rail-item` value the specs and the agent read. */
  readonly key: string;
  readonly href: string;
  readonly label: ReactNode;
  readonly icon?: RailIconName;
  readonly current?: boolean;
  /** Present on an item that can expand; drawn beneath it only while it does. */
  readonly children?: ReactNode;
  readonly expanded?: boolean;
}

/** An area rail's tree: its top-level items always shown and the current one's sub-items beneath it. */
export function RailTree({
  heading,
  items,
}: {
  /** The group's visible name, drawn above its rows. */
  readonly heading?: string;
  readonly items: readonly RailTreeItem[];
}) {
  return (
    <div className="qcms-item-rail">
      {heading !== undefined && <p className="qcms-rail__heading">{heading}</p>}
      <ul className="qcms-rail__group" data-rail-group="sections">
        {items.map((item) => (
          <li key={item.key}>
            <Link
              href={item.href}
              className="qcms-rail__link"
              data-rail-item={item.key}
              {...(item.current === true ? { "aria-current": "page" as const } : {})}
              {...(item.children === undefined ? {} : { "aria-expanded": item.expanded === true })}
            >
              {item.icon !== undefined && <RailIcon name={item.icon} />}
              <span>{item.label}</span>
            </Link>
            {item.expanded === true && item.children}
          </li>
        ))}
      </ul>
    </div>
  );
}
