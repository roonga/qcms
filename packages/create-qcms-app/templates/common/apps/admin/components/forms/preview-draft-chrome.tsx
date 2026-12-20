"use client";

import { HelpTip } from "@/components/help-tip";
import { IssueEntry } from "@/components/forms/validation-panel";
import type { DraftPreviewState } from "@/lib/forms/builder-state";
import type { DraftForm } from "@/lib/forms/types";
import { t } from "@/lib/i18n/en";

/** The "Draft preview" banner and what it means, shared by both previews of the Editor. */
export function PreviewDraftBanner() {
  return (
    <div className="qcms-help-head">
      <p className="qcms-preview-banner" data-testid="qcms-preview-banner">
        {t("forms.preview.banner")}
      </p>
      <HelpTip>{t("forms.preview.explain")}</HelpTip>
    </div>
  );
}

/** The panel listing why a draft cannot be previewed yet. */
export function PreviewRejectedPanel({
  issues,
  draft,
}: {
  readonly issues: NonNullable<DraftPreviewState["issues"]>;
  readonly draft: DraftForm;
}) {
  return (
    <section
      aria-labelledby="qcms-preview-rejected-heading"
      data-testid="qcms-preview-rejected"
      className="flex flex-col gap-2 rounded-md border border-(--color-border-strong) bg-(--color-background-muted) p-4"
    >
      <div className="qcms-help-head">
        <h3
          id="qcms-preview-rejected-heading"
          className="text-base font-semibold text-(--color-text)"
        >
          {t("forms.preview.unavailable")}
        </h3>
        <HelpTip>{t("forms.preview.unavailableHint")}</HelpTip>
      </div>
      <ul className="flex flex-col gap-2">
        {issues.map((issue, position) => (
          <li key={`${issue.code}:${String(position)}`}>
            <IssueEntry issue={issue} draft={draft} />
          </li>
        ))}
      </ul>
    </section>
  );
}
