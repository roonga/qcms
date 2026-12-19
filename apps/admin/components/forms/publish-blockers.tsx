"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { Alert, Button, Dialog } from "@/components/kit";
import {
  blockerCount,
  questionHref,
  type PublishBlockers,
  type PublishQuestionsState,
} from "@/lib/forms/publish-blockers";
import { t, tPlural } from "@/lib/i18n/en";
import { unexpected } from "@/lib/ops/unexpected";

/* Shown on the wizard's first step: the stored draft's refusals are known before any destination is chosen. */
export function PublishBlockersPanel({
  formId,
  blockers,
  publishQuestions,
}: {
  readonly formId: string;
  readonly blockers: PublishBlockers;
  readonly publishQuestions?: (() => Promise<PublishQuestionsState>) | undefined;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [outcome, setOutcome] = useState<PublishQuestionsState>();
  const [isPending, startTransition] = useTransition();
  const questions = blockers.questions;

  const run = (): void => {
    if (publishQuestions === undefined) return;
    startTransition(() => {
      void publishQuestions()
        .then((result) => {
          setOutcome(result);
          setConfirming(false);
          router.refresh();
        })
        .catch(() => {
          setOutcome({ status: "error", published: 0, message: unexpected() });
          setConfirming(false);
        });
    });
  };

  return (
    <section
      aria-labelledby="qcms-publish-blockers-heading"
      data-testid="qcms-publish-blockers"
      className="flex flex-col gap-3 rounded-md border border-(--color-border-strong) bg-(--color-background-muted) p-4"
    >
      <h2
        id="qcms-publish-blockers-heading"
        className="text-base font-semibold text-(--color-text)"
      >
        {tPlural(
          "forms.publish.blockers.heading.one",
          "forms.publish.blockers.heading.other",
          blockerCount(blockers),
        )}
      </h2>
      {questions.length > 0 && (
        <div className="flex flex-col gap-2" data-testid="qcms-publish-blockers-questions">
          <p className="text-sm text-(--color-text)">
            {tPlural(
              "forms.publish.blockers.questions.one",
              "forms.publish.blockers.questions.other",
              questions.length,
            )}
          </p>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
            {questions.map((question) => (
              <li key={question.questionId} data-question={question.questionId}>
                <Link className="qcms-text-link" href={questionHref(question)}>
                  {t("forms.publish.blockers.question", {
                    label: question.label,
                    version: question.version,
                  })}
                </Link>
              </li>
            ))}
          </ul>
          {publishQuestions !== undefined && (
            <div>
              <Button
                variant="secondary"
                size="sm"
                isDisabled={isPending}
                onPress={() => {
                  setConfirming(true);
                }}
              >
                {tPlural(
                  "forms.publish.blockers.publishQuestions.one",
                  "forms.publish.blockers.publishQuestions.other",
                  questions.length,
                )}
              </Button>
            </div>
          )}
        </div>
      )}
      {blockers.issues.length > 0 && (
        <div className="flex flex-col gap-2" data-testid="qcms-publish-blockers-issues">
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
            {blockers.issues.map((issue) => (
              <li key={issue.key}>
                {issue.message}
                {issue.location !== "" && (
                  <span className="text-(--color-text-muted)"> {issue.location}</span>
                )}
              </li>
            ))}
          </ul>
          <div>
            <Link className="qcms-text-link" href={`/forms/${encodeURIComponent(formId)}`}>
              {t("forms.publish.blockers.builderLink")}
            </Link>
          </div>
        </div>
      )}
      <p className="text-sm text-(--color-text-muted)">{t("forms.publish.blockers.next")}</p>
      <div aria-live="polite" data-testid="qcms-publish-blockers-status">
        {outcome?.status === "error" && (
          <Alert variant="error">
            {t("forms.publish.blockers.failed", {
              published: outcome.published,
              message: outcome.message ?? "",
            })}
          </Alert>
        )}
      </div>
      {confirming && (
        <Dialog
          isOpen
          role="alertdialog"
          title={tPlural(
            "forms.publish.blockers.confirmTitle.one",
            "forms.publish.blockers.confirmTitle.other",
            questions.length,
          )}
          description={t("forms.publish.blockers.confirmBody")}
          isDismissable={!isPending}
          onOpenChange={(isOpen) => {
            if (!isOpen) setConfirming(false);
          }}
        >
          <div className="flex flex-col gap-4">
            <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
              {questions.map((question) => (
                <li key={question.questionId}>
                  {t("forms.publish.blockers.question", {
                    label: question.label,
                    version: question.version,
                  })}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" size="md" isDisabled={isPending} onPress={run}>
                {isPending
                  ? t("forms.publish.blockers.publishing")
                  : tPlural(
                      "forms.publish.blockers.publishQuestions.one",
                      "forms.publish.blockers.publishQuestions.other",
                      questions.length,
                    )}
              </Button>
              <Button
                variant="ghost"
                size="md"
                isDisabled={isPending}
                onPress={() => {
                  setConfirming(false);
                }}
              >
                {t("forms.action.cancel")}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </section>
  );
}
