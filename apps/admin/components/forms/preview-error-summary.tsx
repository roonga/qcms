"use client";

import type { ErrorSummaryEntry } from "@roonga/qcms-ui/step-errors";
import { useEffect, type MouseEvent, type RefObject } from "react";

import { t } from "@/lib/i18n/en";

/* The portal's error summary with its markup and classes: a focusable alert that names each problem and
   links to its field. Focus moves to it on a press and on nothing else, since its entries change as the
   author corrects fields. */

export function PreviewErrorSummary({
  entries,
  request,
  summaryRef,
  onField,
}: {
  readonly entries: readonly ErrorSummaryEntry[];
  /** Counts presses, so a second blocked press moves focus again. */
  readonly request: number;
  readonly summaryRef: RefObject<HTMLDivElement | null>;
  readonly onField: (questionId: string) => void;
}) {
  useEffect(() => {
    if (request > 0) summaryRef.current?.focus();
  }, [request, summaryRef]);

  if (entries.length === 0) return null;
  return (
    <div
      ref={summaryRef}
      role="alert"
      tabIndex={-1}
      aria-labelledby="qcms-preview-error-summary-title"
      data-testid="qcms-preview-error-summary"
      className="mb-6 rounded-(--radius-card) border border-(--color-danger) bg-(--color-danger-subtle) p-4 outline-none"
    >
      <p
        id="qcms-preview-error-summary-title"
        className="text-sm font-medium text-(--color-danger-fg)"
      >
        {t("builder.preview.validation.title")}
      </p>
      <ul className="mt-2 flex flex-col gap-1">
        {entries.map((entry) => (
          <li key={entry.questionId}>
            <a
              href={`#${entry.questionId}`}
              onClick={(event: MouseEvent<HTMLAnchorElement>) => {
                event.preventDefault();
                onField(entry.questionId);
              }}
              className="text-sm text-(--color-danger-fg) underline"
            >
              {entry.message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
