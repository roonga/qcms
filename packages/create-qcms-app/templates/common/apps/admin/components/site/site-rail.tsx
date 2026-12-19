import { RailFrame, RailTree } from "@/components/rail-frame";
import type { RailIconName } from "@/components/rail-icon";
import { t, type MessageKey } from "@/lib/i18n/en";
import { SHARED_LIBRARY_PATH } from "@/lib/membership/site";
import { ACCOUNTS_PATH } from "@/lib/site/accounts";
import { SITE_ADMINISTRATORS_PATH } from "@/lib/site/administrators";
import { APPROVAL_REQUESTS_PATH } from "@/lib/site/approvals";
import { SITE_AUDIT_PATH } from "@/lib/site/audit";
import { WORKSPACES_LIST_PATH } from "@/lib/site/workspaces";

export type SiteRailRow =
  | "workspaces"
  | "accounts"
  | "newAccount"
  | "administrators"
  | "approvalRequests"
  | "siteAudit"
  | "sharedLibrary"
  | "newWorkspace";

/** The rows, in the order Site configuration lists its screens. */
const ROWS: readonly {
  readonly row: SiteRailRow;
  readonly href: string;
  readonly item: string;
  readonly label: MessageKey;
  readonly icon: RailIconName;
}[] = [
  {
    row: "workspaces",
    href: WORKSPACES_LIST_PATH,
    item: "workspaces",
    label: "site.workspaces.title",
    icon: "grid",
  },
  {
    row: "accounts",
    href: ACCOUNTS_PATH,
    item: "accounts",
    label: "site.accounts.title",
    icon: "users",
  },
  {
    row: "administrators",
    href: SITE_ADMINISTRATORS_PATH,
    item: "administrators",
    label: "site.administrators.title",
    icon: "shield",
  },
  {
    row: "approvalRequests",
    href: APPROVAL_REQUESTS_PATH,
    item: "approval-requests",
    label: "site.requests.title",
    icon: "inbox",
  },
  {
    row: "siteAudit",
    href: SITE_AUDIT_PATH,
    item: "audit",
    label: "site.audit.title",
    icon: "scroll",
  },
];

/**
 * A creating screen marks the row it was reached from. The rail lists an area's own screens, so
 * New workspace and New account are heading-row actions rather than rows of their own.
 */
const PARENT_ROW: Partial<Record<SiteRailRow, SiteRailRow>> = {
  newWorkspace: "workspaces",
  newAccount: "accounts",
};

/**
 * The Site configuration rail. The Shared question library row is drawn at two or more workspaces
 * only (`docs/WORKSPACE_ACCESS.md` section 9).
 */
export function SiteRail({
  current,
  offersLibrary,
  account,
}: {
  readonly current: SiteRailRow;
  readonly offersLibrary: boolean;
  /** The account page's subject, for the breadcrumb. */
  readonly account?: string;
}) {
  const here = PARENT_ROW[current] ?? current;
  const rows = offersLibrary
    ? [
        ...ROWS,
        {
          row: "sharedLibrary" as const,
          href: SHARED_LIBRARY_PATH,
          item: "shared-library",
          label: "site.library.title" as MessageKey,
          icon: "book" as const,
        },
      ]
    : ROWS;
  return (
    <RailFrame
      subject={t("site.title")}
      testId="qcms-site-rail"
      {...(account === undefined ? {} : { crumbs: { account } })}
      sections={
        <RailTree
          heading={t("site.title")}
          items={rows.map((entry) => ({
            key: `section:${entry.item}`,
            href: entry.href,
            label: t(entry.label),
            icon: entry.icon,
            current: entry.row === here,
          }))}
        />
      }
    />
  );
}
