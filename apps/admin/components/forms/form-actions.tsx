"use client";

import Link from "next/link";

import { HeadingMarker } from "@/components/agent/heading-marker";
import { Button, Menu } from "@/components/kit";
import { menuClasses } from "@/components/menu-slots";
import type { FormPublishingWorkflow } from "@/lib/forms/types";
import { t } from "@/lib/i18n/en";

/** Form details' heading-row actions: the agent builder, Publish, and Move form under More actions. */
export function FormActions({
  formId,
  workflow,
  buildHref,
  offersMove = false,
}: {
  readonly workflow?: FormPublishingWorkflow | undefined;
  readonly formId: string;
  /** The builder's address, given only when this caller may build the form with it. */
  readonly buildHref?: string | undefined;
  /** Move form is offered where the caller holds Edit forms in another workspace. */
  readonly offersMove?: boolean;
}) {
  const canPublish = workflow?.canPublish !== false;
  const base = `/forms/${encodeURIComponent(formId)}`;

  return (
    <div className="flex flex-col items-end gap-2" data-testid="qcms-form-actions">
      <div className="flex flex-wrap items-center gap-2">
        {buildHref !== undefined && (
          <Link
            className="qcms-button-link qcms-button-link--secondary"
            data-testid="qcms-agent-builder-entry"
            href={buildHref}
          >
            {t("forms.menu.agentBuilder")}
          </Link>
        )}
        {canPublish ? (
          <HeadingMarker control="builder.publish">
            <Link className="qcms-button-link" data-testid="qcms-publish-entry" href={`${base}/publish`}>
              {t("forms.versions.publishEntry")}
            </Link>
          </HeadingMarker>
        ) : (
          <span data-testid="qcms-publish-entry-disabled">
            <Button variant="primary" size="md" isDisabled>
              {t("forms.versions.publishEntry")}
            </Button>
          </span>
        )}
        {offersMove && (
          <Menu
            triggerLabel={t("action.moreActions")}
            menuLabel={t("action.moreActions")}
            classNames={menuClasses("qcms-menu-trigger")}
            items={[{ id: "move", label: t("forms.tab.move"), href: `${base}/move` }]}
          />
        )}
      </div>

      {!canPublish && (
        <p className="text-sm text-(--color-text-muted)" data-testid="qcms-publish-denied">
          {t("forms.workflow.noPublishPermission")}
        </p>
      )}
    </div>
  );
}
