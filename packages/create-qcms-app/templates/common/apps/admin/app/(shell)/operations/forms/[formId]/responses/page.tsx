import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";

import { EmptyState } from "@/components/empty-state";
import { Alert } from "@/components/kit";
import { FormPageHeader } from "@/components/forms/form-page-header";
import { MoreActions } from "@/components/more-actions";
import { responsesUnavailable } from "@/lib/forms/role-states";
import type { FormDetail } from "@/lib/forms/types";
import { ResponseBrowser } from "@/components/ops/response-browser";
import { formatList } from "@/lib/i18n/format";
import { t, tPlural } from "@/lib/i18n/en";
import {
  EXPORT_ENVIRONMENT_NOTICE,
  EXPORT_UNCONFIRMED_NOTICE,
  exportableVersions,
} from "@/lib/ops/export";
import { formContextHref, heldFormContexts } from "@/lib/ops/form-contexts";
import { clampedPage } from "@/lib/ops/paging";
import { parseResponseQuery } from "@/lib/ops/response-filters";
import { formSectionName, pageMetadata } from "@/lib/page-title";
import { operationsTitleSubject } from "@/lib/server/form-title";
import { readState } from "@/lib/read-state";
import { appLocale } from "@/lib/server/config";
import { getForm } from "@/lib/server/forms";
import { environmentLabel, shownEnvironment } from "@/lib/environment";
import { readMyAccess } from "@/lib/server/membership";
import { resolvedEnvironment } from "@/lib/server/environments";
import { formCellsHeld } from "@/lib/server/operations";
import { responsePreviews } from "@/lib/server/response-previews";
import { listResponses } from "@/lib/server/responses";
import { requireAdminSession } from "@/lib/server/session";

import { eraseSessionsAction } from "../../../../responses/actions";

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<{ formId: string }>;
}): Promise<Metadata> {
  const { formId } = await params;
  return pageMetadata(formSectionName("responses", await operationsTitleSubject(formId)));
}

function UnavailableResponses({
  state,
}: {
  readonly state: { readonly heading: string; readonly body: string; readonly suspended: boolean };
}) {
  const { suspended, ...copy } = state;
  return (
    <EmptyState
      {...copy}
      testId="qcms-responses-unavailable"
      {...(suspended
        ? {
            action: (
              <Link href="/me/access" className="qcms-text-link">
                {t("ops.unavailable.myAccess")}
              </Link>
            ),
          }
        : {})}
    />
  );
}

/* Why the list was refused, naming the environments where View responses is held. */
async function unavailableHere(
  session: Awaited<ReturnType<typeof requireAdminSession>>,
  workspaceId: string | undefined,
) {
  const [access, resolved] = await Promise.all([
    readMyAccess(session),
    resolvedEnvironment(session),
  ]);
  return responsesUnavailable(
    access.ok ? access.data : undefined,
    workspaceId,
    shownEnvironment(resolved) ?? t("environment.unknown"),
    appLocale(),
  );
}

/** Erase responses is offered here when this environment's cells admit it, whatever the list read said. */
async function offersErase(
  session: Awaited<ReturnType<typeof requireAdminSession>>,
  formId: string,
): Promise<boolean> {
  const environment = shownEnvironment(await resolvedEnvironment(session));
  if (environment === undefined) return false;
  return heldFormContexts(await formCellsHeld(session, formId, environment)).includes("erase");
}

function ResponsesHeader({
  formId,
  form,
  erasable,
}: {
  readonly formId: string;
  readonly form: FormDetail | undefined;
  readonly erasable: boolean;
}) {
  const items = erasable
    ? [
        {
          id: "erase",
          label: t("ops.erase.moreAction"),
          href: formContextHref(formId, "erase"),
          danger: true,
        },
      ]
    : [];
  return (
    <FormPageHeader
      formId={formId}
      section="responses"
      {...(form === undefined ? {} : { form })}
      actions={<MoreActions items={items} />}
    />
  );
}

export default async function FormResponsesPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ formId: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireAdminSession();
  const { formId } = await params;
  const query = await searchParams;

  const { applied, request, hasFilters, ignored, page } = parseResponseQuery(query);

  const [detail, firstRead, erasable, resolved] = await Promise.all([
    getForm(session, formId),
    listResponses(session, formId, { ...request, page }),
    offersErase(session, formId),
    resolvedEnvironment(session),
  ]);
  const shown = shownEnvironment(resolved);

  // The total is known only after the first read, so clamping a nonempty result may require a second read.
  const clamp = firstRead.ok
    ? clampedPage(page, firstRead.data.total, firstRead.data.pageSize)
    : undefined;
  const responses =
    clamp === undefined
      ? firstRead
      : await listResponses(session, formId, { ...request, page: clamp });

  if (!detail.ok) {
    if (detail.code === "FORM_NOT_FOUND" || detail.code === "INVALID_FORM_ID") notFound();
    // Only a refusal passes: a response viewer's list is still theirs, while a read that
    // failed for any other reason knows nothing and must not be rendered as a narrower grant.
    if (detail.code !== "FORBIDDEN") return <Alert variant="error">{detail.message}</Alert>;
  }
  const form = detail.ok ? detail.data : undefined;

  const versions = exportableVersions(
    form === undefined
      ? undefined
      : form.versions.map((version) => version.version).sort((left, right) => right - left),
    responses.ok ? responses.data.formVersions : undefined,
  );

  const header = <ResponsesHeader formId={formId} form={form} erasable={erasable} />;

  const ignoredNotice = ignored.length > 0 && (
    <Alert variant="warning">
      <span data-testid="qcms-responses-ignored-filters">
        {tPlural(
          "ops.responses.filter.ignored.one",
          "ops.responses.filter.ignored.other",
          ignored.length,
          {
            fields: formatList(
              ignored.map((field) => t(`ops.responses.filter.${field}`)),
              appLocale(),
            ),
          },
        )}
      </span>
    </Alert>
  );

  const previews = responses.ok
    ? await responsePreviews(session, formId, responses.data.responses, appLocale())
    : {};

  if (!responses.ok && responses.code === "FORBIDDEN") {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <UnavailableResponses state={await unavailableHere(session, form?.workspaceId)} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {header}
      {!responses.ok && (
        <Alert variant="error">
          {t("ops.responses.listFailed", { message: responses.message })}
        </Alert>
      )}
      {query["notice"] === EXPORT_ENVIRONMENT_NOTICE && (
        <Alert variant="warning">
          <span data-testid="qcms-export-environment-notice">
            {t("ops.export.environmentChanged", {
              environment: environmentLabel(shown ?? t("environment.unknown")),
            })}
          </span>
        </Alert>
      )}
      {query["notice"] === EXPORT_UNCONFIRMED_NOTICE && (
        <Alert variant="warning">
          <span data-testid="qcms-export-unconfirmed-notice">
            {t("ops.export.environmentUnconfirmed")}
          </span>
        </Alert>
      )}
      {ignoredNotice}
      <ResponseBrowser
        formId={formId}
        environment={shown}
        page={readState(responses)}
        previews={previews}
        versions={versions}
        filters={applied}
        hasFilters={hasFilters}
        bulkErase={
          erasable
            ? {
                identifier: form?.slug ?? formId,
                erase: eraseSessionsAction.bind(null, formId, shown),
              }
            : undefined
        }
      />
    </div>
  );
}
