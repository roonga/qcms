"use client";

import {
  A2UIStepRenderer,
  type A2UIAnswerValue,
  type A2UIStepDocument,
  type A2UIValues,
} from "@roonga/qcms-ui";
import { useCallback, useState } from "react";

import { Button } from "@/components/kit";
import { usePreviewLocale } from "@/components/locale-context";
import { PreviewThemeIsland } from "@/components/preview-theme-island";
import { snapshotStepTitle } from "@/lib/forms/snapshot-steps";
import type { FormVersionSnapshot } from "@/lib/forms/types";
import { t } from "@/lib/i18n/en";
import { relativeBoundsAsWritten } from "@/lib/questions/date-bounds";
import { PREVIEW_RENDERER_MESSAGES } from "@/lib/i18n/preview-messages";
import { VERSION_HEADING_ID } from "@/lib/page-headings";
import type { PreviewTheme } from "@/lib/preview-theme";

/** A stored document that still opens with an h1 is lowered one level; a newer one has none to lower. */
export function levelOneOffset(node: unknown): number {
  if (typeof node !== "object" || node === null) return 0;
  const record = node as { props?: { as?: unknown; headingAs?: unknown }; children?: unknown };
  if (record.props?.as === "h1" || record.props?.headingAs === "h1") return 1;
  const children = Array.isArray(record.children) ? record.children : [record.children];
  return children.some((child) => levelOneOffset(child) === 1) ? 1 : 0;
}

export function VersionView({
  snapshot,
  defaultTheme,
  headingId = VERSION_HEADING_ID,
}: {
  readonly headingId?: string;
  readonly snapshot: FormVersionSnapshot;
  readonly defaultTheme: PreviewTheme;
}) {
  const previewLocale = usePreviewLocale();
  const [answers, setAnswers] = useState<{ key: number; values: A2UIValues }>({
    key: snapshot.version,
    values: {},
  });
  const [stepIndex, setStepIndex] = useState(0);

  if (answers.key !== snapshot.version) {
    setAnswers({ key: snapshot.version, values: {} });
    setStepIndex(0);
  }

  const handleChange = useCallback((name: string, value: A2UIAnswerValue | undefined): void => {
    setAnswers((previous) => {
      const values = { ...previous.values };
      if (value === undefined) delete values[name];
      else values[name] = value;
      return { key: previous.key, values };
    });
  }, []);

  const steps = snapshot.documents;
  const index = steps.length === 0 ? 0 : Math.min(stepIndex, steps.length - 1);
  const step = steps[index];

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-4"
      data-testid="qcms-version-view"
    >
      <div className="flex flex-col gap-1">
        <p
          className="qcms-respondent-note text-sm text-(--color-text-muted)"
          data-testid="qcms-version-stored"
        >
          {t("forms.history.stored", { version: snapshot.version })}
        </p>
        <p className="qcms-respondent-note text-sm text-(--color-text-muted)">
          {t("forms.history.readOnly")}
        </p>
        <p className="text-xs text-(--color-text-muted)">
          {t("forms.preview.stamps", {
            compilerVersion: snapshot.compilerVersion,
            a2uiSpecVersion: snapshot.a2uiSpecVersion,
          })}
        </p>
      </div>

      {step === undefined ? (
        <p className="text-sm text-(--color-text-muted)">{t("forms.preview.noSteps")}</p>
      ) : (
        <>
          <p className="text-sm text-(--color-text-muted)" data-testid="qcms-version-step">
            {t("forms.history.stepOf", {
              index: index + 1,
              total: steps.length,
              title: snapshotStepTitle(snapshot.definition, step.stepId) ?? step.stepId,
            })}
          </p>

          {/* No day is passed: this is the version as frozen, and resolving its bounds
              against the current day would date a document nobody can change. A
              relative bound is named as written instead. */}
          <PreviewThemeIsland defaultTheme={defaultTheme} frameLabel={t("forms.history.frame")}>
            <A2UIStepRenderer
              document={{ stepId: step.stepId, root: step.root as A2UIStepDocument["root"] }}
              values={answers.values}
              onChange={handleChange}
              specVersion={snapshot.a2uiSpecVersion}
              messages={PREVIEW_RENDERER_MESSAGES}
              locale={previewLocale}
              headingLevelOffset={levelOneOffset(step.root)}
              describeDateBounds={relativeBoundsAsWritten}
            />
          </PreviewThemeIsland>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="md"
              isDisabled={index === 0}
              onPress={() => {
                setStepIndex(index - 1);
              }}
            >
              {t("forms.preview.previous")}
            </Button>
            <Button
              variant="secondary"
              size="md"
              isDisabled={index >= steps.length - 1}
              onPress={() => {
                setStepIndex(index + 1);
              }}
            >
              {t("forms.preview.next")}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
