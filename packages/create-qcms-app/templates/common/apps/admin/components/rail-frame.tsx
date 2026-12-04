import Link from "next/link";
import type { ReactNode } from "react";

import { PinnedDisclosure } from "@/components/pinned-disclosure";
import { ShellBreadcrumb } from "@/components/shell/shell-breadcrumb";
import { t } from "@/lib/i18n/en";
import type { CrumbNames } from "@/lib/shell/breadcrumbs";
import { RAIL_REGION_ID } from "@/lib/sidebar";

/* The rail is the area's list of screens and nothing else: no title, no filters, no actions, no
   sub-menus and no back rows. Those belong in the content column. */
export function RailFrame({
  subject,
  sections,
  children,
  crumbs,
  testId = "qcms-rail",
}: {
  /** The rail landmark's accessible name. */
  readonly subject: string;
  readonly sections?: ReactNode;
  readonly children?: ReactNode;
  readonly crumbs?: CrumbNames;
  readonly testId?: string;
}) {
  return (
    <>
      <aside id={RAIL_REGION_ID} className="qcms-rail" aria-label={subject} data-testid={testId}>
        <PinnedDisclosure query="(min-width: 64rem)" className="qcms-rail__disclosure">
          <summary className="qcms-rail__summary qcms-rail__summary--area">
            <span className="qcms-rail__summary-text" data-testid="qcms-rail-label">
              {t("rail.menu")}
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
          </div>
        </PinnedDisclosure>
      </aside>
      <ShellBreadcrumb {...(crumbs === undefined ? {} : { names: crumbs })} />
    </>
  );
}

export interface RailTreeItem {
  /** The `data-rail-item` value the specs and the agent read. */
  readonly key: string;
  readonly href: string;
  readonly label: ReactNode;
  readonly current?: boolean;
  /** Present on an item that can expand; drawn beneath it only while it does. */
  readonly children?: ReactNode;
  readonly expanded?: boolean;
}

/** An area rail's tree: its top-level items always shown and the current one's sub-items beneath it. */
export function RailTree({ items }: { readonly items: readonly RailTreeItem[] }) {
  return (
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
            {item.label}
          </Link>
          {item.expanded === true && item.children}
        </li>
      ))}
    </ul>
  );
}
