import Link from "next/link";
import type { Metadata } from "next";

import { AssistMark } from "@/components/forms/assist-mark";
import { Card } from "@/components/kit";
import { holdsEditForms } from "@/lib/forms/build-access";
import { t } from "@/lib/i18n";
import { pageMetadata } from "@/lib/page-title";
import { agentAuthoringEnabled } from "@/lib/server/agent";
import { readMyAccess } from "@/lib/server/membership";
import { requireAdminSession } from "@/lib/server/session";
import { currentWorkspaceId } from "@/lib/server/workspace-context";
import { NEW_FORM_BUILD_PATH } from "@/lib/shell/modes";

import { createFormAction } from "../actions";
import { CreateForm } from "./create-form";

export function generateMetadata(): Metadata {
  return pageMetadata(t("forms.create.title"));
}

async function offersBuilder(session: Awaited<ReturnType<typeof requireAdminSession>>) {
  if (!agentAuthoringEnabled()) return false;
  const [access, workspaceId] = await Promise.all([
    readMyAccess(session),
    currentWorkspaceId(session),
  ]);
  return holdsEditForms(access.ok ? access.data : undefined, workspaceId);
}

export default async function NewFormPage() {
  const session = await requireAdminSession();
  const builder = await offersBuilder(session);

  return (
    <div className="qcms-new-form">
      <h1 className="sr-only">{t("forms.create.title")}</h1>
      {builder && (
        <section
          className="qcms-new-form__assistant"
          aria-labelledby="qcms-new-form-assistant-heading"
          data-testid="qcms-new-form-assistant"
        >
          <AssistMark size={24} decorative />
          <div className="qcms-new-form__assistant-text">
            <h2 id="qcms-new-form-assistant-heading" className="text-base font-semibold">
              {t("forms.create.assistant")}
            </h2>
            <p className="text-sm text-(--color-text-muted)">{t("forms.create.assistantHint")}</p>
          </div>
          <Link
            href={NEW_FORM_BUILD_PATH}
            className="qcms-button-link qcms-button-link--secondary"
            data-testid="qcms-new-form-build"
          >
            {t("forms.create.assistantOpen")}
          </Link>
        </section>
      )}
      <section
        className="flex flex-col gap-3"
        {...(builder ? { "aria-labelledby": "qcms-new-form-blank-heading" } : {})}
      >
        {builder && (
          <h2 id="qcms-new-form-blank-heading" className="text-base font-semibold">
            {t("forms.create.blank")}
          </h2>
        )}
        <div className="qcms-card">
          <Card padding="md" radius="md" border>
            <CreateForm action={createFormAction} />
          </Card>
        </div>
      </section>
    </div>
  );
}
