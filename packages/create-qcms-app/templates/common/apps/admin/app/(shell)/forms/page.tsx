import Link from "next/link";
import type { Metadata } from "next";

import { HeadingMarker } from "@/components/agent/heading-marker";
import { EmptyState } from "@/components/empty-state";
import { ListPager } from "@/components/list-pager";
import { Alert } from "@/components/kit";
import { UnavailableAction } from "@/components/forms/unavailable-action";
import { holdsEditForms } from "@/lib/forms/build-access";
import { formsPageHref, readFormListFilters } from "@/lib/forms/list-filters";
import { formsListStates } from "@/lib/forms/role-states";
import { t, tPlural } from "@/lib/i18n/en";
import { clampedPage } from "@/lib/ops/paging";
import { pageMetadata } from "@/lib/page-title";
import { optionalProp } from "@/lib/questions/errors";
import { agentAuthoringEnabled } from "@/lib/server/agent";
import { listForms } from "@/lib/server/forms";
import { readMyAccess } from "@/lib/server/membership";
import { requireAdminSession } from "@/lib/server/session";
import { navigableCapabilities, shellAccess } from "@/lib/server/shell";
import { currentWorkspaceId } from "@/lib/server/workspace-context";
import { permitsMode } from "@/lib/shell/modes";

import { FormsTable } from "./forms-table";

export function generateMetadata(): Metadata {
  return pageMetadata(t("forms.title"));
}

export default async function FormsPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireAdminSession();
  const filters = readFormListFilters(await searchParams);
  const { status, sort, search, isFiltered } = filters;

  const builder = agentAuthoringEnabled();
  const workspaceId = await currentWorkspaceId(session);
  const request = {
    ...optionalProp("status", status),
    ...optionalProp("workspaceId", workspaceId),
    search,
    sort,
  };
  const [firstRead, capabilities, access] = await Promise.all([
    listForms(session, { ...request, page: filters.page }),
    shellAccess(session).then(navigableCapabilities),
    readMyAccess(session),
  ]);
  // A page past the end shows the last page; the total is known only after the first read.
  const clamp = firstRead.ok
    ? clampedPage(filters.page, firstRead.data.total, firstRead.data.pageSize)
    : undefined;
  const listed =
    clamp === undefined ? firstRead : await listForms(session, { ...request, page: clamp });
  const result = listed.ok ? { ok: true as const, data: listed.data.forms } : listed;
  const accessRecord = access.ok ? access.data : undefined;
  const states = formsListStates(accessRecord, workspaceId);

  const isEmpty = result.ok && result.data.length === 0;
  const createControl =
    states.createReason === undefined ? (
      <Link href="/forms/new" className="qcms-button-link">
        {t("forms.new")}
      </Link>
    ) : (
      <UnavailableAction
        label={t("forms.new")}
        reason={states.createReason}
        testId="qcms-forms-create"
      />
    );
  const noAccess = states.suspended ? (
    <EmptyState
      heading={t("forms.empty.suspended", { workspace: states.noAccessWorkspace ?? "" })}
      body={t("forms.empty.suspendedBody")}
      testId="qcms-forms-empty"
      action={
        <Link href="/me/access" className="qcms-text-link">
          {t("forms.empty.myAccess")}
        </Link>
      }
    />
  ) : (
    <EmptyState
      heading={t("forms.empty.noAccess", { workspace: states.noAccessWorkspace ?? "" })}
      body={t("forms.empty.noAccessBody")}
      testId="qcms-forms-empty"
    />
  );
  const emptyLibrary =
    states.noAccessWorkspace === undefined ? (
      <EmptyState
        heading={t("forms.empty.title")}
        body={t("forms.empty.body")}
        testId="qcms-forms-empty"
        action={createControl}
      />
    ) : (
      noAccess
    );
  const readOnlyRows = result.ok && result.data.some((form) => states.readOnly(form.workspaceId));

  return (
    <div className="flex flex-col gap-6">
      <div className="qcms-page-actionbar">
        <h1 className="sr-only">{t("forms.title")}</h1>
        {!(isEmpty && !isFiltered) && (
          <HeadingMarker control="forms.create">{createControl}</HeadingMarker>
        )}
      </div>

      {!result.ok && (
        <Alert variant="error">{t("forms.error.listFailed", { message: result.message })}</Alert>
      )}

      {isEmpty &&
        (isFiltered ? (
          <EmptyState
            heading={t("forms.empty.filtered")}
            testId="qcms-forms-empty"
            action={
              <Link href="/forms" className="qcms-button-link">
                {t("forms.filter.clear")}
              </Link>
            }
          />
        ) : (
          emptyLibrary
        ))}

      {readOnlyRows && (
        <p className="text-sm" data-testid="qcms-forms-read-only">
          {states.readOnlyReason}
        </p>
      )}

      {listed.ok && listed.data.forms.length > 0 && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-(--color-text-muted)" data-testid="qcms-forms-total">
            {tPlural("forms.total.one", "forms.total.other", listed.data.total)}
          </p>
          <FormsTable
            rows={listed.data.forms}
            canOperate={permitsMode(capabilities, "operations")}
            canBuild={(form) => builder && holdsEditForms(accessRecord, form.workspaceId)}
            readOnly={(form) => states.readOnly(form.workspaceId)}
          />
          <ListPager
            page={listed.data.page}
            pageSize={listed.data.pageSize}
            total={listed.data.total}
            label={t("forms.paging")}
            href={(target) => formsPageHref(filters, target)}
            testId="qcms-forms-paging"
          />
        </div>
      )}
    </div>
  );
}
