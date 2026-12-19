"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { RailIcon, type RailIconName } from "@/components/rail-icon";
import { useBuilderRail } from "@/lib/forms/builder-bridge";
import { issueCountLabel } from "@/lib/forms/form-name";
import { FORM_TABS, formTabHref, formTabOf, type FormTab } from "@/lib/forms/form-tabs";
import { groupAnchorId, stepAnchorId } from "@/lib/forms/issues";
import { t } from "@/lib/i18n/en";

import { StepNavigator } from "./step-navigator";

const TAB_ICONS: Record<FormTab, RailIconName> = {
  builder: "file",
  rules: "branch",
  preview: "eye",
  versions: "history",
};

export interface FormRailStep {
  readonly stepId: string;
  readonly title: string;
  readonly issueCount: number;
  readonly groups: readonly { readonly groupId: string; readonly label: string }[];
}

/** One form's authoring screens as rail rows, then its steps: edited in place on Form details, links to it elsewhere. */
export function FormRailSections({
  formId,
  steps,
  formIssueCount,
}: {
  readonly formId: string;
  readonly steps: readonly FormRailStep[];
  readonly formIssueCount: number;
}) {
  const current = formTabOf(usePathname());
  const builder = useBuilderRail();
  const formIssues = builder?.formIssueCount ?? formIssueCount;
  const formRow = (
    <>
      <RailIcon name={TAB_ICONS.builder} />
      <span>{t("forms.tab.builder")}</span>
      {formIssues > 0 && (
        <span className="qcms-tag qcms-tag--draft" data-issues={formIssues}>
          {issueCountLabel(formIssues)}
        </span>
      )}
    </>
  );

  return (
    <div className="qcms-item-rail">
      <p className="qcms-rail__heading" id="qcms-item-rail-screens">
        {t("forms.rail.screens")}
      </p>
      <ul
        className="qcms-rail__group"
        aria-labelledby="qcms-item-rail-screens"
        data-rail-group="sections"
      >
        {FORM_TABS.map((tab) => (
          <li key={tab}>
            {tab === "builder" && builder !== undefined ? (
              <button
                type="button"
                className="qcms-rail__link qcms-rail__link--button"
                data-rail-item="section:builder"
                data-nav-item="form"
                data-open={builder.selection.kind === "form" ? undefined : "true"}
                aria-current={builder.selection.kind === "form" ? "page" : undefined}
                onClick={builder.chooseForm}
              >
                {formRow}
              </button>
            ) : (
              <Link
                href={formTabHref(formId, tab)}
                className="qcms-rail__link"
                data-rail-item={`section:${tab}`}
                aria-current={tab === current ? "page" : undefined}
              >
                {tab === "builder" ? (
                  formRow
                ) : (
                  <>
                    <RailIcon name={TAB_ICONS[tab]} />
                    <span>{t(`forms.tab.${tab}`)}</span>
                  </>
                )}
              </Link>
            )}
          </li>
        ))}
      </ul>

      <p className="qcms-rail__heading">{t("forms.rail.steps")}</p>
      {builder === undefined ? (
        <StepLinks formId={formId} steps={steps} />
      ) : (
        <StepNavigator builder={builder} />
      )}
    </div>
  );
}

function StepLinks({
  formId,
  steps,
}: {
  readonly formId: string;
  readonly steps: readonly FormRailStep[];
}) {
  const base = formTabHref(formId, "builder");
  if (steps.length === 0) {
    return <p className="qcms-rail__empty">{t("forms.rail.noSteps")}</p>;
  }
  return (
    <ol className="qcms-navigator__group" aria-label={t("forms.rail.steps")} data-nav-group="steps">
      {steps.map((step, index) => (
        <li key={step.stepId}>
          <Link
            href={`${base}#${stepAnchorId(step.stepId)}`}
            className="qcms-navigator__link"
            data-step-link={step.title}
          >
            <span className="qcms-navigator__position" aria-hidden="true">
              {t("forms.rail.stepPosition", { position: index + 1 })}
            </span>
            <span>{step.title}</span>
            {step.issueCount > 0 && (
              <span className="qcms-tag qcms-tag--draft" data-issues={step.issueCount}>
                {issueCountLabel(step.issueCount)}
              </span>
            )}
          </Link>
          {step.groups.length > 0 && (
            <ol
              className="qcms-navigator__group qcms-navigator__groups"
              aria-label={t("forms.group.railGroups")}
              data-nav-group="groups"
            >
              {step.groups.map((group) => (
                <li key={group.groupId}>
                  <Link
                    href={`${base}#${groupAnchorId(group.groupId)}`}
                    className="qcms-navigator__link"
                  >
                    <span>{group.label}</span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </li>
      ))}
    </ol>
  );
}
