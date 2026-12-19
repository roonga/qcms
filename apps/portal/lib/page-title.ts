import type { A2UIStepDocument } from "@roonga/qcms-ui";

import { t } from "@/lib/i18n/en";
import { instanceLabelTemplates, viewInstanceLabel } from "@/lib/repeat";
import type { StepResponse } from "@/lib/server/api";

export interface StepProgress {
  readonly current: number;
  readonly total: number;
  /**
   * The instance this page is, when a repeating group paginates the step. The indicator
   * counts views (ADR-28), so without the name a three-vehicle group reads as three
   * unrelated steps.
   */
  readonly label?: string | undefined;
}

export function progressText(progress: StepProgress): string {
  return progress.label === undefined
    ? t("progress.step", { current: progress.current, total: progress.total })
    : t("progress.stepNamed", {
        current: progress.current,
        total: progress.total,
        label: progress.label,
      });
}

/** Read off the stored document's template, so it is the substitution the renderer makes. */
export function viewProgress(
  step: StepResponse,
  rosters: Readonly<Record<string, readonly string[]>>,
): StepProgress {
  const current = step.progress.stepIndex + 1;
  const total = step.progress.totalVisibleSteps;
  const document = step.step as unknown as A2UIStepDocument | null;
  const label = viewInstanceLabel(instanceLabelTemplates(document), rosters, step.view);
  return label === undefined ? { current, total } : { current, total, label };
}

/**
 * The step's own heading: its first `h2`, or its first `h1` when it has no `h2`. A
 * document compiled before generation `v6` opened the first step with the form title as
 * an `h1`; from `v6` the header names the form and no step carries it (issue #1571).
 */
export function stepHeading(document: A2UIStepDocument | null): string | undefined {
  let firstH1: string | undefined;
  const visit = (node: unknown): string | undefined => {
    if (Array.isArray(node)) {
      for (const child of node) {
        const found = visit(child);
        if (found !== undefined) return found;
      }
      return undefined;
    }
    if (typeof node !== "object" || node === null) return undefined;
    const { type, props, children } = node as {
      readonly type?: unknown;
      readonly props?: { readonly as?: unknown };
      readonly children?: unknown;
    };
    if (type === "Text" && typeof children === "string") {
      const text = children.trim();
      if (text === "") return undefined;
      if (props?.as === "h2") return text;
      if (props?.as === "h1") firstH1 ??= text;
      return undefined;
    }
    return visit(children);
  };
  return (document === null ? undefined : visit(document.root)) ?? firstH1;
}

/** The page's own part of the title; the layout's template appends the brand. */
export function stepTitle(heading: string | undefined, progress: StepProgress): string {
  const where = progressText(progress);
  return heading === undefined ? where : t("title.step", { heading, progress: where });
}

export function documentTitle(title: string, brand: string): string {
  return t("title.page", { title, brand });
}

/** What the header names, as the one trailing segment of the document title. */
export function brandText(
  brandName: string | undefined,
  formName: string | undefined,
  deploymentName: string,
): string {
  if (formName === undefined) return brandName ?? deploymentName;
  if (brandName === undefined) return formName;
  return t("title.brand", { brand: brandName, form: formName });
}
