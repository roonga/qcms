import Link from "next/link";
import type { ReactNode } from "react";

import { FieldRow } from "@/components/field-row";
import { Button } from "@/components/kit";
import { PinnedDisclosure } from "@/components/pinned-disclosure";
import { t } from "@/lib/i18n";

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
        <FieldRow
          className="qcms-list-filters__row"
          actions={
            <>
              <Button type="submit" variant="secondary" size="md">
                {t("filters.apply")}
              </Button>
              {activeCount > 0 && (
                <Link href={clearHref} className="qcms-text-link">
                  {t("filters.clear")}
                </Link>
              )}
            </>
          }
        >
          {children}
        </FieldRow>
      </PinnedDisclosure>
    </form>
  );
}

export function activeFilterCount(count: number): string {
  return t("filters.active", { count: count });
}
