import type { ReactNode } from "react";

import { CopyEntityId } from "@/components/copy-entity-id";
import { FormModeSwitch } from "@/components/forms/form-mode-switch";
import { HelpTip } from "@/components/help-tip";
import { availabilityText } from "@/lib/forms/availability";
import { FORM_TABS, formTabHref, type FormTab } from "@/lib/forms/form-tabs";
import type { FormDetail } from "@/lib/forms/types";
import { t } from "@/lib/i18n/en";
import { sectionHeadingId } from "@/lib/page-headings";
import { textOf } from "@/lib/questions/definition";
import type { FormSection } from "@/lib/page-title";

function asFormTab(section: FormSection): FormTab {
  return (FORM_TABS as readonly string[]).includes(section) ? (section as FormTab) : "builder";
}

/** What the meta line names the form; omitted on a screen whose form read was refused. */
export type FormHeaderSubject = Pick<FormDetail, "slug" | "status" | "releasedVersion" | "draft">;

export function FormPageHeader({
  formId,
  section,
  form,
  heading,
  help,
  actions,
  builderHref,
}: {
  readonly formId: string;
  readonly section: FormSection;
  readonly form?: FormHeaderSubject;
  readonly heading?: { readonly id: string; readonly text: string };
  readonly help?: ReactNode;
  /** The screen's own actions, at the row's end: one primary at most, destructive ones in a menu. */
  readonly actions?: ReactNode;
  /** The agent builder's address, given where the caller may build this form with it. */
  readonly builderHref?: string | undefined;
}) {
  const title = form === undefined ? "" : textOf(form.draft?.title ?? undefined).trim();
  return (
    <div className="flex flex-col gap-3">
      <div className="qcms-page-header">
        <div className="qcms-help-head">
          <h1
            id={heading?.id ?? sectionHeadingId(section)}
            tabIndex={heading === undefined ? undefined : -1}
            className="qcms-ops-title text-xl font-semibold text-(--color-text)"
          >
            {heading?.text ?? t(`forms.tab.${section}`)}
          </h1>
          {help === undefined ? null : <HelpTip>{help}</HelpTip>}
        </div>
        {actions === undefined && builderHref === undefined ? null : (
          <div className="qcms-page-header__actions">
            {builderHref === undefined ? null : (
              <FormModeSwitch
                current="hand"
                handHref={formTabHref(formId, asFormTab(section))}
                builderHref={builderHref}
              />
            )}
            {actions}
          </div>
        )}
      </div>
      {form !== undefined && (
        <p className="qcms-form-meta text-sm text-(--color-text-muted)">
          <span className="font-medium text-(--color-text)">
            {title === "" ? form.slug : title}
          </span>
          {title === "" ? null : <span>{form.slug}</span>}
          <span>
            {t("forms.builder.status")}: {availabilityText(form.status, form.releasedVersion)}
          </span>
          {/* The whole id is copied rather than painted: a form id derives from an
   author-entered slug, so an abbreviation of one can be another valid id. */}
          <CopyEntityId kind="form" value={formId} display={formId} />
        </p>
      )}
    </div>
  );
}
