import { cookies } from "next/headers";
import { HelpTip } from "@/components/help-tip";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Alert } from "@/components/kit";
import { CopyEntityId } from "@/components/copy-entity-id";
import { FormProductionReview } from "@/components/forms/form-production-review";
import { FormActions } from "@/components/forms/form-actions";
import { CONCURRENT_NOTICE_COOKIE, isConcurrentNoticeDismissed } from "@/lib/builder-notice";
import { FormBuilder } from "@/components/forms/form-builder";
import { availabilityText } from "@/lib/forms/availability";
import { mayBuildForm } from "@/lib/forms/build-access";
import type { FormDetail } from "@/lib/forms/types";
import { t } from "@/lib/i18n/en";
import { formSectionName, pageMetadata } from "@/lib/page-title";
import { formTitleSubject } from "@/lib/server/form-title";
import { readState } from "@/lib/read-state";
import { agentAuthoringEnabled } from "@/lib/server/agent";
import { formVerdict } from "@/lib/server/form-verdict";
import { resolvedEnvironment } from "@/lib/server/environments";
import { moveDestinations } from "@/lib/forms/move";
import { readOnlyNotice } from "@/lib/forms/role-states";
import { getForm, loadPinnableQuestions } from "@/lib/server/forms";
import { readMyAccess } from "@/lib/server/membership";
import { requireAdminSession } from "@/lib/server/session";
import { currentWorkspaceId } from "@/lib/server/workspace-context";
import { builderPath } from "@/lib/shell/modes";

import {
  readStoredDraftAction,
  saveDraftAction,
  updateSettingsAction,
  validateDraftAction,
} from "../actions";

/* Bind formId from the route, not the payload. A library failure leaves the successfully loaded draft
   editable. */

/* The create endpoint accepts identity only; seed the title through the URL without overwriting a stored
   title. */
function seedTitle(detail: FormDetail, title: string): FormDetail {
  if (title === "" || detail.draft === null) return detail;
  if (Object.values(detail.draft.title).some((text) => text !== "")) return detail;
  return {
    ...detail,
    draft: { ...detail.draft, title: { [detail.defaultLocale]: title } },
  };
}

function firstValue(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value ?? "";
}

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<{ formId: string }>;
}): Promise<Metadata> {
  const { formId } = await params;
  return pageMetadata(formSectionName("builder", await formTitleSubject(formId)));
}

export default async function FormBuilderPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ formId: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireAdminSession();
  const { formId } = await params;
  const query = await searchParams;

  const [detail, library, resolved] = await Promise.all([
    getForm(session, formId),
    loadPinnableQuestions(session, await currentWorkspaceId(session)),
    resolvedEnvironment(session),
  ]);

  if (!detail.ok) {
    if (detail.code === "FORM_NOT_FOUND" || detail.code === "INVALID_FORM_ID") notFound();
    return <Alert variant="error">{detail.message}</Alert>;
  }

  const form = seedTitle(detail.data, firstValue(query["title"]).trim());
  // A permission matter only: the selected environment never decides whether the draft may be authored.
  if (!mayBuildForm(form)) {
    const access = await readMyAccess(session);
    return (
      <FormProductionReview
        form={form}
        environments={resolved.status === "known" ? resolved.environments : []}
        notice={readOnlyNotice(access.ok ? access.data : undefined, form.workspaceId)}
      />
    );
  }

  const access = await readMyAccess(session);
  const offersMove =
    access.ok && moveDestinations(access.data.workspaces, form.workspaceId).length > 0;
  const verdict =
    form.draft === null ? undefined : await formVerdict(session, form.formId, form.draft);

  return (
    <div className="flex flex-col gap-6">
      {!library.ok && (
        <Alert variant="warning">
          {t("forms.error.libraryFailed", { message: library.message })}
        </Alert>
      )}

      {/* Pass FormActions as a node so its bound server action stays outside the client builder. */}
      <FormBuilder
        detail={form}
        library={readState(library)}
        {...(verdict === undefined ? {} : { storedIssues: verdict.issues })}
        concurrentNoticeRead={isConcurrentNoticeDismissed(
          (await cookies()).get(CONCURRENT_NOTICE_COOKIE)?.value,
        )}
        formMeta={
          <p className="qcms-form-meta text-sm text-(--color-text-muted)">
            <span>{form.slug}</span>
            <span>{form.defaultLocale}</span>
            <span>
              {t("forms.builder.status")}: {availabilityText(form.status, form.releasedVersion)}{" "}
              <HelpTip>{t(`forms.builder.draftSource.${form.draftSource}`)}</HelpTip>
            </span>
            <CopyEntityId kind="form" value={form.formId} display={form.formId} />
          </p>
        }
        formActions={
          <FormActions
            workflow={form.workflow}
            formId={form.formId}
            buildHref={agentAuthoringEnabled() ? builderPath(form.formId) : undefined}
            offersMove={offersMove}
          />
        }
        saveDraft={saveDraftAction.bind(null, form.formId)}
        validateDraft={validateDraftAction.bind(null, form.formId)}
        updateSettings={updateSettingsAction.bind(null, form.formId)}
        readStoredDraft={readStoredDraftAction.bind(null, form.formId)}
        {...(agentAuthoringEnabled()
          ? {
              assist: {
                endpoint: `/forms/${encodeURIComponent(form.formId)}/assist`,
                canPropose: form.canWriteDraft,
              },
            }
          : {})}
      />
    </div>
  );
}
