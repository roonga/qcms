"use client";

import { useId, type ReactNode } from "react";

import type { OutlineItem, OutlineQuestion } from "@/lib/agent/proposed-form";
import { useProposedForm } from "@/lib/agent/proposed-form-store";
import { t, type MessageKey } from "@/lib/i18n/en";
import { QUESTION_TYPES } from "@/lib/questions/types";

function typeName(type: string | undefined): string | undefined {
  if (type === undefined) return undefined;
  return (QUESTION_TYPES as readonly string[]).includes(type)
    ? t(`questions.type.${type}` as MessageKey)
    : type;
}

function Question({ question }: { readonly question: OutlineQuestion }) {
  const type = typeName(question.type);
  return (
    <li className="qcms-builder-outline__question">
      {question.label === undefined ? (
        <code className="qcms-builder-outline__id">{question.questionId}</code>
      ) : (
        <span className="qcms-builder-outline__label">{question.label}</span>
      )}
      <span className="qcms-builder-outline__facts">
        {question.proposed ? (
          <>
            {type !== undefined && <span>{type}</span>}
            <span>
              {t(
                question.required
                  ? "forms.assist.definition.requiredYes"
                  : "forms.assist.definition.requiredNo",
              )}
            </span>
          </>
        ) : (
          <span>{t("builder.outline.fromLibrary")}</span>
        )}
      </span>
    </li>
  );
}

function Item({ item }: { readonly item: OutlineItem }) {
  if (item.kind === "question") return <Question question={item} />;
  return (
    <li className="qcms-builder-outline__group">
      <span className="qcms-builder-outline__label">
        {item.label === undefined
          ? t("builder.outline.groupUnnamed")
          : t("builder.outline.group", { label: item.label })}
      </span>
      <ul className="qcms-builder-outline__questions">
        {item.questions.map((question) => (
          <Question key={question.questionId} question={question} />
        ))}
      </ul>
    </li>
  );
}

/**
 * The form a pending create card proposes, as an outline in the preview pane: its title, its
 * steps in order and each step's questions. It is the card's own content and nothing exists yet,
 * which it says. With no create card pending it renders `fallback`.
 */
export function ProposedOutline({ fallback = null }: { readonly fallback?: ReactNode }): ReactNode {
  const outline = useProposedForm();
  const headingId = useId();
  if (outline === undefined) return <>{fallback}</>;
  return (
    <section
      className="qcms-builder-outline"
      aria-labelledby={headingId}
      data-testid="qcms-builder-proposed-outline"
    >
      <p className="qcms-builder-outline__note">
        <span className="qcms-tag qcms-tag--info">{t("builder.held.badge")}</span>
        <span>{t("builder.outline.note")}</span>
      </p>
      <h3 id={headingId} className="qcms-builder-outline__title">
        {outline.title ?? t("builder.outline.untitled")}
      </h3>
      {outline.steps.length === 0 ? (
        <p className="qcms-builder-outline__empty">{t("builder.outline.noSteps")}</p>
      ) : (
        <ol className="qcms-builder-outline__steps">
          {outline.steps.map((step, index) => (
            <li key={step.stepId} className="qcms-builder-outline__step">
              <h4 className="qcms-builder-outline__step-title">
                {step.title === undefined
                  ? t("builder.outline.stepUntitled", { number: index + 1 })
                  : t("builder.outline.step", { number: index + 1, title: step.title })}
              </h4>
              {step.items.length === 0 ? (
                <p className="qcms-builder-outline__empty">{t("builder.outline.stepEmpty")}</p>
              ) : (
                <ul className="qcms-builder-outline__questions">
                  {step.items.map((item) => (
                    <Item
                      key={item.kind === "group" ? item.groupId : item.questionId}
                      item={item}
                    />
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
