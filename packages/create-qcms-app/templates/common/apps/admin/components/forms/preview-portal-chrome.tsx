"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";

import {
  hasLogoFailed,
  logoFailureRevision,
  markLogoFailed,
  subscribeLogoFailures,
} from "@/lib/forms/logo-failures";
import type { PreviewRailStep } from "@/lib/forms/preview-rail";
import { t } from "@/lib/i18n/en";

/* The portal shell's header, rail, card and step actions with its classes (pinned by the test
   beside this file); `qcms-cq-*` classes read the frame's container for the portal's breakpoints,
   and buttons stand in for its links because the preview pages itself. */

export type PreviewProgressMode = "side-rail" | "top-indicator" | "none";

export interface PreviewBrand {
  readonly name: string | undefined;
  /** The form's own name, which the header always carries where it is known. */
  readonly formName?: string | undefined;
  readonly logoSrc: string | undefined;
}

/** The form's own Back and Continue or Submit, which step the preview and store nothing. */
export interface PreviewStepNav {
  readonly canGoBack: boolean;
  readonly isFinalStep: boolean;
  readonly onBack: () => void;
  readonly onAdvance: () => void;
}

interface RailNavigation {
  readonly onJump: (cursor: number) => void;
}

const OFF_THE_BROWSER = -1;

/**
 * Browser-only, since hydration would set the uncached source again. Hidden until it loads and
 * dropped on failure, so no broken-image icon or gap is left; a failed one is asked for again
 * only after a save or a kept theme may have bound it.
 */
function BrandLogo({ src }: { readonly src: string }) {
  const revision = useSyncExternalStore(
    subscribeLogoFailures,
    logoFailureRevision,
    () => OFF_THE_BROWSER,
  );
  const [loaded, setLoaded] = useState(false);
  const [failedAt, setFailedAt] = useState<number>();
  if (revision === OFF_THE_BROWSER || failedAt === revision || hasLogoFailed(src)) return null;
  return (
    <img
      className="qcms-brand__logo"
      src={src}
      alt=""
      hidden={!loaded}
      onLoad={() => {
        setLoaded(true);
      }}
      onError={() => {
        markLogoFailed(src);
        setFailedAt(revision);
      }}
    />
  );
}

const MARKER =
  "flex size-6 flex-none items-center justify-center rounded-full border-2 text-xs font-semibold";

function Marker({ step, position }: { readonly step: PreviewRailStep; readonly position: number }) {
  switch (step.state) {
    case "completed":
      return (
        <span
          aria-hidden="true"
          className={`${MARKER} border-(--color-primary) bg-(--color-primary) text-(--color-primary-foreground)`}
        >
          ✓
        </span>
      );
    case "current":
      return (
        <span
          aria-hidden="true"
          className={`${MARKER} border-(--color-primary) bg-(--color-surface) text-(--color-text)`}
        >
          {position}
        </span>
      );
    case "notNeeded":
      return (
        <span
          aria-hidden="true"
          className={`${MARKER} border-dashed border-(--color-border-strong) text-(--color-text-muted)`}
        >
          {position}
        </span>
      );
    default:
      return (
        <span
          aria-hidden="true"
          className={`${MARKER} border-(--color-border-strong) text-(--color-text-muted)`}
        >
          {position}
        </span>
      );
  }
}

const ROW = "flex min-h-11 items-center gap-3 rounded-(--radius-control) px-3 py-2 text-sm";

const BUTTON_RESET = "w-full cursor-pointer text-start";

const ACTION =
  "qcms-chrome-button inline-flex items-center justify-center rounded-(--radius-control) min-h-(--space-control-h) px-(--space-control-pad-x) py-2.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-(--color-focus-ring) focus-visible:ring-offset-2 focus-visible:ring-offset-(--color-surface) disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

const ACTION_SECONDARY = `${ACTION} border border-(--color-border-strong) bg-transparent text-(--color-text) hover:bg-(--color-ghost-hover)`;

const ACTION_PRIMARY = `${ACTION} bg-(--color-primary) text-(--color-primary-foreground) hover:bg-(--color-primary-hover) active:bg-(--color-primary-active)`;

function RailItem({
  step,
  position,
  navigation,
}: {
  readonly step: PreviewRailStep;
  readonly position: number;
  readonly navigation: RailNavigation;
}) {
  const marker = <Marker step={step} position={position} />;
  if (step.state === "completed" && step.cursor !== null) {
    const cursor = step.cursor;
    return (
      <button
        type="button"
        data-rail-state="completed"
        className={`${ROW} text-(--color-text) underline-offset-4 hover:bg-(--color-ghost-hover) hover:underline ${BUTTON_RESET}`}
        onClick={() => {
          navigation.onJump(cursor);
        }}
      >
        {marker}
        <span className="min-w-0 flex-1">{step.label}</span>
        <span className="text-xs text-(--color-text-muted)">
          {t("builder.preview.portal.done")}
        </span>
      </button>
    );
  }
  if (step.state === "current") {
    return (
      <div
        aria-current="step"
        data-rail-state="current"
        className={`${ROW} border border-(--color-border) bg-(--color-surface) font-semibold text-(--color-text)`}
      >
        {marker}
        <span className="min-w-0 flex-1">{step.label}</span>
      </div>
    );
  }
  return (
    <div data-rail-state={step.state} className={`${ROW} text-(--color-text-muted)`}>
      {marker}
      <span className="min-w-0 flex-1">{step.label}</span>
      {step.state === "notNeeded" ? (
        <span className="text-xs">{t("builder.preview.portal.notNeeded")}</span>
      ) : null}
    </div>
  );
}

function StepList({
  steps,
  navigation,
}: {
  readonly steps: readonly PreviewRailStep[];
  readonly navigation: RailNavigation;
}) {
  return (
    <ol className="flex flex-col gap-1">
      {steps.map((step, index) => (
        <li key={step.stepId}>
          <RailItem step={step} position={index + 1} navigation={navigation} />
        </li>
      ))}
    </ol>
  );
}

function SideRail({
  steps,
  navigation,
}: {
  readonly steps: readonly PreviewRailStep[];
  readonly navigation: RailNavigation;
}) {
  return (
    <nav
      aria-label={t("builder.preview.portal.rail")}
      data-testid="qcms-preview-step-rail"
      className="hidden w-72 flex-none flex-col gap-4 qcms-cq-lg-flex"
    >
      <StepList steps={steps} navigation={navigation} />
      <p className="px-3 text-xs leading-relaxed text-(--color-text-muted)">
        {t("builder.preview.portal.hint")}
      </p>
    </nav>
  );
}

function RailFold({
  steps,
  navigation,
  summary,
}: {
  readonly steps: readonly PreviewRailStep[];
  readonly navigation: RailNavigation;
  readonly summary: string;
}) {
  const current = steps.find((step) => step.state === "current");
  return (
    <details
      data-testid="qcms-preview-step-rail-fold"
      className="group border-b border-(--color-border) bg-(--color-surface) qcms-cq-lg-hidden"
    >
      <summary className="mx-auto flex min-h-14 w-full max-w-2xl cursor-pointer list-none items-center gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-xs text-(--color-text-muted)">{summary}</span>
          {current === undefined ? null : (
            <span className="truncate text-sm font-semibold text-(--color-text)">
              {current.label}
            </span>
          )}
        </span>
        <span className="text-xs text-(--color-text-muted)">
          {t("builder.preview.portal.toggle")}
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="size-5 flex-none fill-none stroke-current stroke-2 text-(--color-text-muted) group-open:rotate-180 motion-safe:transition-transform"
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </summary>
      <nav
        aria-label={t("builder.preview.portal.rail")}
        className="mx-auto w-full max-w-2xl px-2 pb-3"
      >
        <StepList steps={steps} navigation={navigation} />
      </nav>
    </details>
  );
}

function StepActions({ nav }: { readonly nav: PreviewStepNav }) {
  return (
    <div className="flex items-center justify-between gap-3 pt-2">
      {nav.canGoBack ? (
        <button
          type="button"
          className={ACTION_SECONDARY}
          data-testid="qcms-preview-back"
          onClick={nav.onBack}
        >
          {t("builder.preview.portal.back")}
        </button>
      ) : (
        // A spacer, so the primary action stays right-aligned without Back.
        <span aria-hidden="true" />
      )}
      <button
        type="button"
        className={ACTION_PRIMARY}
        data-testid="qcms-preview-primary"
        onClick={nav.onAdvance}
      >
        {nav.isFinalStep
          ? t("builder.preview.portal.submit")
          : t("builder.preview.portal.continue")}
      </button>
    </div>
  );
}

function StepCard({
  nav,
  children,
}: {
  readonly nav: PreviewStepNav | undefined;
  readonly children: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-2xl">
      <div
        data-testid="qcms-preview-step-card"
        className="rounded-(--radius-card) border border-(--color-border) bg-(--color-surface) p-(--space-section-pad) shadow-sm"
      >
        <div className="flex flex-col gap-6">
          {children}
          {nav === undefined ? null : <StepActions nav={nav} />}
        </div>
      </div>
    </div>
  );
}

/** The respondent's page around the previewed step: the portal header, its step indicator or rail, the step card and the form's own actions. */
export function PreviewPortalChrome({
  brand,
  mode,
  progress,
  steps,
  nav,
  onJump,
  children,
}: {
  readonly brand: PreviewBrand;
  readonly mode: PreviewProgressMode;
  /** `undefined` while no step is shown. */
  readonly progress: string | undefined;
  readonly steps: readonly PreviewRailStep[];
  /** `undefined` while no step is shown, which is when the form has no actions either. */
  readonly nav: PreviewStepNav | undefined;
  readonly onJump: (cursor: number) => void;
  readonly children: ReactNode;
}) {
  const sideRail = mode === "side-rail" && steps.length > 0;
  const navigation = { onJump };
  return (
    <div className="flex min-h-full flex-col" data-testid="qcms-preview-portal">
      <div className="border-b border-(--color-border) bg-(--color-surface)">
        <div className="relative mx-auto flex w-full max-w-2xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <span className="qcms-brand" data-testid="qcms-preview-brand">
            {brand.logoSrc === undefined ? null : (
              <BrandLogo key={brand.logoSrc} src={brand.logoSrc} />
            )}
            {brand.name === undefined ? null : (
              <span className="qcms-brand__name" data-testid="qcms-preview-brand-name">
                {brand.name}
              </span>
            )}
            {brand.formName === undefined || brand.formName === "" ? null : (
              <span
                className={brand.name === undefined ? "qcms-brand__name" : "qcms-brand__form"}
                data-testid="qcms-preview-form-name"
              >
                {brand.formName}
              </span>
            )}
          </span>
          {progress !== undefined && mode === "top-indicator" ? (
            <p className="text-sm text-(--color-text-muted)" data-testid="qcms-preview-progress">
              {progress}
            </p>
          ) : null}
        </div>
      </div>

      {sideRail ? (
        <>
          {progress === undefined ? null : (
            <RailFold key={progress} steps={steps} navigation={navigation} summary={progress} />
          )}
          <div className="mx-auto flex w-full max-w-6xl flex-1 gap-8 px-4 py-6 qcms-cq-sm-py-10">
            <SideRail steps={steps} navigation={navigation} />
            <div className="min-w-0 flex-1">
              <StepCard nav={nav}>{children}</StepCard>
            </div>
          </div>
        </>
      ) : (
        <div className="flex-1 px-4 py-6 qcms-cq-sm-py-10">
          <StepCard nav={nav}>{children}</StepCard>
        </div>
      )}
    </div>
  );
}
