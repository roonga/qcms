import Link from "next/link";
import type { Metadata } from "next";

import { EmptyState } from "@/components/empty-state";
import { Alert } from "@/components/kit";
import { loadSiteScreen } from "@/components/site/site-screen";
import { t } from "@/lib/i18n/en";
import { workspaceHref } from "@/lib/membership/sections";
import { pageMetadata } from "@/lib/page-title";
import { appLocale } from "@/lib/server/config";
import { listWorkspaces } from "@/lib/server/membership";
import { administratorNames, NEW_WORKSPACE_PATH } from "@/lib/site/workspaces";

export function generateMetadata(): Metadata {
  return pageMetadata(t("site.workspaces.title"));
}

/** Every workspace on the installation. Changing the one being worked in is the top bar switcher's job. */
export default async function WorkspacesListPage() {
  const screen = await loadSiteScreen();
  if (screen.kind === "denied") return screen.element;
  const workspaces = await listWorkspaces(screen.session);
  const rows = workspaces.ok
    ? [...workspaces.data].sort((left, right) => left.name.localeCompare(right.name, "en"))
    : [];
  const locale = appLocale();

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="qcms-page-header">
        <h1 className="text-xl font-semibold text-(--color-text)">{t("site.workspaces.title")}</h1>
        <div className="qcms-page-header__actions">
          <Link href={NEW_WORKSPACE_PATH} className="qcms-button-link">
            {t("site.workspaces.new")}
          </Link>
        </div>
      </div>

      {!workspaces.ok && (
        <Alert variant="error">
          {t("membership.area.loadFailed", { message: workspaces.message })}
        </Alert>
      )}

      {workspaces.ok && rows.length === 0 && (
        <EmptyState
          heading={t("membership.allWorkspaces.none")}
          testId="qcms-all-workspaces-empty"
        />
      )}

      {rows.length > 0 && (
        <div className="qcms-table">
          <table data-testid="qcms-all-workspaces-table">
            <caption className="qcms-visually-hidden">
              {t("membership.allWorkspaces.table")}
            </caption>
            <thead>
              <tr>
                <th scope="col">{t("membership.allWorkspaces.column.name")}</th>
                <th scope="col" className="qcms-cell--drop">
                  {t("membership.allWorkspaces.column.administrators")}
                </th>
                <th scope="col" className="qcms-cell--num">
                  {t("membership.allWorkspaces.column.forms")}
                </th>
                <th scope="col" className="qcms-cell--num">
                  {t("membership.allWorkspaces.column.questions")}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((workspace) => (
                <tr key={workspace.workspaceId} data-workspace={workspace.workspaceId}>
                  <th scope="row">
                    <Link
                      className="qcms-text-link"
                      href={workspaceHref(workspace.workspaceId)}
                      data-testid="qcms-all-workspaces-name"
                    >
                      {workspace.name}
                    </Link>
                    {workspace.isShared === true && (
                      <span className="qcms-tag qcms-tag--draft">
                        {t("membership.allWorkspaces.shared")}
                      </span>
                    )}
                    {workspace.archivedAt !== null && (
                      <span className="qcms-tag qcms-tag--deprecated">
                        {t("membership.allWorkspaces.archived")}
                      </span>
                    )}
                  </th>
                  <td className="qcms-cell--drop" data-testid="qcms-all-workspaces-administrators">
                    {administratorNames(workspace.administrators, locale)}
                  </td>
                  <td className="qcms-cell--num">{workspace.forms}</td>
                  <td className="qcms-cell--num">{workspace.questions}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
