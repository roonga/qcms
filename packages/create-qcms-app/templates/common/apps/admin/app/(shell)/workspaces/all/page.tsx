import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { EmptyState } from "@/components/empty-state";
import { Alert } from "@/components/kit";
import { DeniedRecovery } from "@/components/shell/denied-recovery";
import { t } from "@/lib/i18n/en";
import { workspaceHref } from "@/lib/membership/sections";
import { pageMetadata } from "@/lib/page-title";
import { listWorkspaces } from "@/lib/server/membership";
import { navigableCapabilities, shellAccess } from "@/lib/server/shell";
import { requireAdminSession } from "@/lib/server/session";
import { currentWorkspaceContext } from "@/lib/server/workspace-context";
import { NEW_WORKSPACE_PATH, permitsPath, WORKSPACES_PATH } from "@/lib/shell/modes";
import { offersWorkspaceChoice } from "@/lib/shell/workspace-context";

export function generateMetadata(): Metadata {
  return pageMetadata(t("membership.workspace.allWorkspaces"));
}

/**
 * The whole list, which the area's own root never shows: it lands on the current workspace.
 * A caller with one workspace and no way to add one has no list to read, so this address lands on
 * that workspace instead.
 */
export default async function AllWorkspacesPage() {
  const session = await requireAdminSession();
  const capabilities = navigableCapabilities(await shellAccess(session));
  if (!permitsPath(capabilities, WORKSPACES_PATH)) {
    return <DeniedRecovery capabilities={capabilities} />;
  }
  const context = await currentWorkspaceContext(session);
  // A caller who may create a workspace has a list to read whatever its length: it is the only
  // screen that carries New workspace.
  const creating = capabilities.siteConfiguration;
  if (!creating && !offersWorkspaceChoice(context) && context.current !== undefined) {
    redirect(workspaceHref(context.current.workspaceId));
  }
  const workspaces = await listWorkspaces(session);
  const rows = workspaces.ok
    ? [...workspaces.data].sort((left, right) => left.name.localeCompare(right.name, "en"))
    : [];

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="qcms-page-header">
        <h1 className="text-xl font-semibold text-(--color-text)">
          {t("membership.workspace.allWorkspaces")}
        </h1>
        {capabilities.siteConfiguration && (
          <div className="qcms-page-header__actions">
            <Link href={NEW_WORKSPACE_PATH} className="qcms-button-link">
              {t("site.workspaces.new")}
            </Link>
          </div>
        )}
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
