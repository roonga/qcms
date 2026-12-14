import type { Metadata } from "next";

import { ResultPager } from "@/components/access/access-filters";
import { HelpTip } from "@/components/help-tip";
import { Alert } from "@/components/kit";
import { AuditLine } from "@/components/membership/audit-line";
import { SiteAuditFilters } from "@/components/site/site-filters";
import { loadSiteScreen } from "@/components/site/site-screen";
import { t } from "@/lib/i18n/en";
import { pageMetadata } from "@/lib/page-title";
import { appLocale } from "@/lib/server/config";
import { listWorkspaces } from "@/lib/server/membership";
import { readSiteAudit } from "@/lib/server/site-admin";
import { accountNames } from "@/lib/server/site-names";
import {
  siteAuditAccounts,
  siteAuditSentence,
  type AuditNames,
} from "@/lib/membership/audit-sentence";
import { readSiteAuditFilters, siteAuditHref, SYSTEM_ACTOR } from "@/lib/site/audit";

export function generateMetadata(): Metadata {
  return pageMetadata(t("site.audit.title"));
}

/* Site audit rows carry acts only: no credential, no answer value and no authored text. */
export default async function SiteAuditPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await loadSiteScreen();
  if (screen.kind === "denied") return screen.element;
  const { session } = screen;
  const filters = readSiteAuditFilters(await searchParams);
  const [audit, workspaces] = await Promise.all([
    readSiteAudit(session, filters),
    listWorkspaces(session),
  ]);
  const rows = audit.ok ? audit.data.rows : [];
  const people = await accountNames(session, siteAuditAccounts(rows));
  const workspaceNames = new Map(
    (workspaces.ok ? workspaces.data : []).map((entry) => [entry.workspaceId, entry.name]),
  );
  const names: AuditNames = { people, workspaces: workspaceNames, locale: appLocale() };
  const workspaceChoices = [...(workspaces.ok ? workspaces.data : [])]
    .map((entry) => ({ workspaceId: entry.workspaceId, name: entry.name }))
    .sort((left, right) => left.name.localeCompare(right.name, "en"));

  return (
    <div className="flex min-w-0 flex-col gap-6" data-testid="qcms-site-audit-screen">
      <div className="qcms-help-head">
        <h1 className="text-xl font-semibold text-(--color-text)">{t("site.audit.title")}</h1>
        <HelpTip>{t("site.audit.intro")}</HelpTip>
      </div>
      <p className="text-sm text-(--color-text-muted)">{t("site.audit.note")}</p>

      <SiteAuditFilters
        filters={filters}
        actors={audit.ok ? audit.data.actors : []}
        workspaces={workspaceChoices}
      />

      {!audit.ok && (
        <Alert variant="error">{t("site.audit.loadFailed", { message: audit.message })}</Alert>
      )}

      {audit.ok && rows.length === 0 && (
        <p className="text-sm text-(--color-text-muted)" data-testid="qcms-site-audit-empty">
          {t(filters.activeCount > 0 ? "site.audit.noneMatching" : "site.audit.none")}
        </p>
      )}

      {audit.ok && rows.length > 0 && (
        <>
          <ol
            className="qcms-auditlist"
            aria-label={t("site.audit.table")}
            data-testid="qcms-site-audit-table"
          >
            {rows.map((row) => {
              const mirrored =
                row.workspaceId === null ? undefined : workspaceNames.get(row.workspaceId);
              return (
                <AuditLine
                  key={row.id}
                  data-audit-row={row.id}
                  data-audit-kind={row.kind}
                  data-system-actor={row.actor === SYSTEM_ACTOR ? "" : undefined}
                  occurredAt={row.occurredAt}
                  sentence={siteAuditSentence(row, names)}
                  {...(row.workspaceId === null
                    ? {}
                    : {
                        tag: (
                          <span className="qcms-tag qcms-tag--draft">
                            {mirrored === undefined
                              ? t("site.audit.mirroredUnnamed")
                              : t("site.audit.mirrored", { workspace: mirrored })}
                          </span>
                        ),
                      })}
                />
              );
            })}
          </ol>
          <ResultPager
            page={audit.data.page}
            pageSize={audit.data.pageSize}
            total={audit.data.total}
            locale={appLocale()}
            pageHref={(page) => siteAuditHref(filters, page)}
          />
        </>
      )}
    </div>
  );
}
