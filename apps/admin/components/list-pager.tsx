import Link from "next/link";

import { t } from "@/lib/i18n/en";
import { pageCount } from "@/lib/ops/paging";

/** Previous, "Page N of M" and Next for a paged list; nothing when one page holds every row. */
export function ListPager({
  page,
  pageSize,
  total,
  label,
  href,
  testId,
}: {
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly label: string;
  readonly href: (target: number) => string;
  readonly testId: string;
}) {
  const pages = pageCount(total, pageSize);
  if (pages <= 1) return null;
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-3" data-testid={testId}>
      {page > 1 && (
        <Link className="qcms-text-link" href={href(page - 1)}>
          {t("paging.previous")}
        </Link>
      )}
      <span className="text-sm text-(--color-text-muted)">
        {t("paging.pageOf", { page, pages })}
      </span>
      {page < pages && (
        <Link className="qcms-text-link" href={href(page + 1)}>
          {t("paging.next")}
        </Link>
      )}
    </nav>
  );
}
