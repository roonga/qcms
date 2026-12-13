import Link from "next/link";

import { OperatorDateTime } from "@/components/operator-time";
import { EmptyState } from "@/components/empty-state";
import {
  approverName,
  currentReleaseByEnvironment,
  releaserName,
  type ReleaseRecord,
} from "@/lib/forms/releases";
import { t } from "@/lib/i18n/en";
import { environmentLabel } from "@/lib/environment";
import type { ReadState } from "@/lib/read-state";

/* The newest release per form/environment is current serving state; derive it from this same history to
   avoid conflicting reads. */

function movement(row: ReleaseRecord): string {
  if (row.rollback) {
    return t("forms.releases.rollbackFrom", { replaced: row.replacedVersion ?? 0 });
  }
  if (row.replacedVersion === null) return t("forms.releases.first");
  return t("forms.releases.replaced", { replaced: row.replacedVersion });
}

function availabilityOf(released: ReleaseRecord | undefined): "open" | "closed" | "unreleased" {
  if (released === undefined) return "unreleased";
  return released.closed ? "closed" : "open";
}

/** The later environments not serving `version` yet, each one a promotion this row can start. */
function promotionTargets(
  environments: readonly string[],
  current: ReadonlyMap<string, ReleaseRecord>,
  from: string,
  version: number,
): readonly string[] {
  return environments
    .slice(environments.indexOf(from) + 1)
    .filter((name) => current.get(name)?.version !== version);
}

export function promoteHref(formId: string, version: number, from: string, to: string): string {
  const query = new URLSearchParams({ version: String(version), from, to });
  return `/forms/${encodeURIComponent(formId)}/publish?${query.toString()}`;
}

export function EnvironmentSummary({
  releases: read,
  environments,
  promoteFormId,
}: {
  readonly releases: ReadState<readonly ReleaseRecord[]>;
  readonly environments: readonly string[];
  /** Offers a promotion on each live row; omitted where the screen already is the publish act. */
  readonly promoteFormId?: string | undefined;
}) {
  const current = currentReleaseByEnvironment(read.ok ? read.data : []);
  return (
    <div className="qcms-table">
      <table data-testid="qcms-released-now">
        <caption className="qcms-visually-hidden">{t("forms.releases.currentTable")}</caption>
        <thead>
          <tr>
            <th scope="col">{t("forms.releases.column.environment")}</th>
            <th scope="col" className="qcms-cell--num">
              {t("forms.releases.column.version")}
            </th>
            <th scope="col">{t("forms.versions.column.intake")}</th>
            <th scope="col">{t("forms.releases.column.releasedAt")}</th>
            <th scope="col" className="qcms-cell--drop">
              {t("forms.releases.column.releasedBy")}
            </th>
            {promoteFormId !== undefined && (
              <th scope="col" className="qcms-cell--actions">
                <span className="qcms-visually-hidden">{t("forms.releases.column.actions")}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {environments.map((name) => {
            if (!read.ok) {
              return (
                <tr key={name} data-environment={name}>
                  <th scope="row">{environmentLabel(name)}</th>
                  <td className="qcms-cell--num">{t("forms.releases.unread")}</td>
                  <td data-availability="unknown">{t("forms.releases.unread")}</td>
                  <td />
                  <td className="qcms-cell--drop" />
                  {promoteFormId !== undefined && <td className="qcms-cell--actions" />}
                </tr>
              );
            }
            const released = current.get(name);
            const availability = availabilityOf(released);
            const targets =
              released === undefined || promoteFormId === undefined
                ? []
                : promotionTargets(environments, current, name, released.version);
            return (
              <tr key={name} data-environment={name}>
                <th scope="row">{environmentLabel(name)}</th>
                <td className="qcms-cell--num">
                  {released === undefined
                    ? t("forms.releases.none")
                    : t("forms.version.value", { version: released.version })}
                </td>
                <td data-availability={availability}>{t(`forms.status.${availability}`)}</td>
                <td>
                  {released === undefined ? "" : <OperatorDateTime iso={released.releasedAt} />}
                </td>
                <td className="qcms-cell--drop">
                  {released === undefined ? "" : releaserName(released)}
                </td>
                {promoteFormId !== undefined && (
                  <td className="qcms-cell--actions">
                    {released !== undefined &&
                      targets.map((target) => (
                        <Link
                          key={target}
                          className="qcms-text-link block whitespace-nowrap"
                          data-testid="qcms-promote"
                          data-to={target}
                          href={promoteHref(promoteFormId, released.version, name, target)}
                        >
                          {t("forms.workflow.release", {
                            version: released.version,
                            environment: environmentLabel(target),
                          })}
                        </Link>
                      ))}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function ReleaseHistory({ releases }: { readonly releases: readonly ReleaseRecord[] }) {
  if (releases.length === 0) {
    return (
      <EmptyState
        testId="qcms-releases-empty"
        heading={t("forms.releases.emptyTitle")}
        body={t("forms.releases.empty")}
      />
    );
  }
  return (
    <div className="qcms-table">
      <table data-testid="qcms-release-history">
        <caption className="qcms-visually-hidden">{t("forms.releases.historyTable")}</caption>
        <thead>
          <tr>
            <th scope="col">{t("forms.releases.column.environment")}</th>
            <th scope="col" className="qcms-cell--num">
              {t("forms.releases.column.version")}
            </th>
            <th scope="col">{t("forms.releases.column.releasedAt")}</th>
            <th scope="col" className="qcms-cell--drop">
              {t("forms.releases.column.releasedBy")}
            </th>
            <th scope="col" className="qcms-cell--drop">
              {t("forms.releases.column.fromEnvironment")}
            </th>
            <th scope="col" className="qcms-cell--drop">
              {t("forms.releases.column.approvedBy")}
            </th>
          </tr>
        </thead>
        <tbody>
          {releases.map((row) => (
            <tr
              key={`${row.environment}-${row.sequence}`}
              data-environment={row.environment}
              data-version={row.version}
              data-rollback={row.rollback ? "true" : "false"}
            >
              <th scope="row">{environmentLabel(row.environment)}</th>
              <td className="qcms-cell--num">
                {t("forms.version.value", { version: row.version })}
                {row.rollback && (
                  <>
                    {" "}
                    <span className="qcms-rollback" data-testid="qcms-rollback-mark">
                      {t("forms.releases.rollback")}
                    </span>
                  </>
                )}
              </td>
              <td>
                <OperatorDateTime iso={row.releasedAt} />
                <span className="block text-xs text-(--color-text-muted)">{movement(row)}</span>
              </td>
              <td className="qcms-cell--drop">{releaserName(row)}</td>
              <td className="qcms-cell--drop">
                {row.fromEnvironment === null
                  ? t("forms.releases.noSource")
                  : environmentLabel(row.fromEnvironment)}
              </td>
              <td className="qcms-cell--drop">
                {approverName(row) ?? t("forms.releases.noApproval")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
