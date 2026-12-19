import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/components/kit";
import { activeFilterCount } from "@/components/list-filters";
import { t } from "@/lib/i18n/en";

/* The Forms and Questions list filters are the primary controls of those areas, so they sit in the
   rail rather than in a row above the list. Use prose labels: the rail precedes main, where a
   heading would break the page outline. */
export function RailFilters({
  activeCount,
  clearHref,
  children,
}: {
  readonly activeCount: number;
  readonly clearHref: string;
  readonly children: ReactNode;
}) {
  return (
    <form
      method="get"
      role="search"
      aria-label={t("filters.title")}
      className="qcms-filters qcms-rail__filters"
      data-testid="qcms-rail-filters"
    >
      <p className="qcms-rail__heading qcms-rail__filters-count">
        <span>{t("filters.title")}</span>
        {activeCount > 0 && (
          <span
            className="qcms-tag qcms-tag--draft"
            data-testid="qcms-rail-filters-count"
            data-rail-filters-active={activeCount}
          >
            {activeFilterCount(activeCount)}
          </span>
        )}
      </p>
      {children}
      <div className="qcms-rail__filters-apply">
        <Button type="submit" variant="secondary" size="md">
          {t("filters.apply")}
        </Button>
        {activeCount > 0 && (
          <Link href={clearHref} className="qcms-text-link">
            {t("filters.clear")}
          </Link>
        )}
      </div>
    </form>
  );
}
