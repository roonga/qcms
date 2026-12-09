import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/components/kit";
import { PinnedDisclosure } from "@/components/pinned-disclosure";
import { t, tPlural } from "@/lib/i18n/en";

/* Use prose labels: this row sits between the heading row and the list, where a heading would break the
   page outline. */
export function ListFilters({
  activeCount,
  clearHref,
  action,
  children,
}: {
  readonly activeCount: number;
  readonly clearHref: string;
  /** Where Apply submits; the current address by default. */
  readonly action?: string;
  readonly children: ReactNode;
}) {
  return (
    <form
      method="get"
      {...(action === undefined ? {} : { action })}
      role="search"
      aria-label={t("filters.title")}
      className="qcms-filters qcms-list-filters"
      data-testid="qcms-list-filters"
    >
      <PinnedDisclosure query="(min-width: 40rem)" className="qcms-list-filters__disclosure">
        <summary className="qcms-list-filters__summary">
          <span className="qcms-list-filters__summary-text">{t("filters.title")}</span>
          {activeCount > 0 && (
            <span
              className="qcms-tag qcms-tag--draft"
              data-testid="qcms-list-filters-count"
              data-list-filters-active={activeCount}
            >
              {activeFilterCount(activeCount)}
            </span>
          )}
          <span className="qcms-list-filters__chevron" aria-hidden="true">
            {"›"}
          </span>
        </summary>
        <div className="qcms-filters__row qcms-list-filters__row">
          {children}
          <div className="qcms-filters__cell qcms-list-filters__apply">
            <Button type="submit" variant="secondary" size="md">
              {t("filters.apply")}
            </Button>
            {activeCount > 0 && (
              <Link href={clearHref} className="qcms-text-link">
                {t("filters.clear")}
              </Link>
            )}
          </div>
        </div>
      </PinnedDisclosure>
    </form>
  );
}

export function activeFilterCount(count: number): string {
  return tPlural("filters.activeOne", "filters.active", count);
}
