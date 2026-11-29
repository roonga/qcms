import { Alert } from "@/components/kit";
import { ResultPager } from "@/components/access/access-filters";
import { t } from "@/lib/i18n/en";
import { auditHref, type AuditFilters } from "@/lib/membership/audit-filters";
import {
  accessAuditEntrySentence,
  foldDerivations,
  isMirroredSiteRow,
  type AuditNames,
} from "@/lib/membership/audit-sentence";
import type { AuditPage } from "@/lib/membership/types";

import { AuditLine } from "./audit-line";

/* Audit rows must contain acts only, with no answer values, respondent identifiers, or question text. */
export function AuditPanel({
  audit,
  message,
  filters,
  basePath,
  names,
}: {
  readonly audit: AuditPage | undefined;
  readonly message: string | undefined;
  readonly filters: AuditFilters;
  readonly basePath: string;
  /** The people, forms and workspaces the rows name; the page's own `people` are added here. */
  readonly names: AuditNames;
}) {
  const people = new Map(names.people);
  for (const entry of audit?.people ?? []) people.set(entry.userId, entry.email);
  const resolved: AuditNames = { ...names, people };

  return (
    <section
      aria-label={t("membership.audit.heading")}
      className="flex min-w-0 flex-col gap-3"
      data-testid="qcms-access-audit"
    >
      {audit === undefined && (
        <Alert variant="error">
          {t("membership.audit.loadFailed", { message: message ?? "" })}
        </Alert>
      )}

      {audit !== undefined &&
        (audit.rows.length === 0 ? (
          <p className="text-sm text-(--color-text-muted)">
            {t(filters.activeCount > 0 ? "membership.audit.noneMatching" : "membership.audit.none")}
          </p>
        ) : (
          <>
            <ol className="qcms-auditlist" aria-label={t("membership.audit.table")}>
              {foldDerivations(audit.rows).map(({ row, hosts }) => (
                <AuditLine
                  key={row.id}
                  data-audit-kind={row.kind}
                  occurredAt={row.occurredAt}
                  sentence={accessAuditEntrySentence({ row, hosts }, resolved)}
                  {...(isMirroredSiteRow(row)
                    ? {
                        tag: (
                          <span className="qcms-tag qcms-tag--draft">
                            {t("membership.audit.mirrored")}
                          </span>
                        ),
                      }
                    : {})}
                />
              ))}
            </ol>
            <ResultPager
              page={audit.page}
              pageSize={audit.pageSize}
              total={audit.total}
              locale={names.locale}
              pageHref={(page) => auditHref(basePath, filters, { page })}
            />
          </>
        ))}
    </section>
  );
}
