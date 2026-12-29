"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import {
  hasLogoFailed,
  logoFailureRevision,
  markLogoFailed,
  subscribeLogoFailures,
} from "@/lib/forms/logo-failures";
import type { ContentLanguage } from "@roonga/qcms-ui/messages";

import type { PreviewRailStep } from "@/lib/forms/preview-rail";
import { t } from "@/lib/i18n";

/* The portal shell's header, rail, card and step actions with its classes (pinned by the test
   beside this file); `qcms-cq-*` classes read the frame's container for the portal's breakpoints,
   and buttons stand in for its links because the preview pages itself. */

export type PreviewProgressMode = "side-rail" | "top-indicator" | "none";

export interface PreviewBrand {
  readonly name: string | undefined;
  /** The form's own name, which the header always carries where it is known. */
  readonly formName?: string | undefined;
  /** The language the form's own text is written in, marked as the portal marks it. */
  readonly formLanguage?: ContentLanguage | undefined;
  readonly logoSrc: string | undefined;
}

/** The form's own Back and Continue or Submit, which step the preview and store nothing. */
export interface PreviewStepNav {
  readonly canGoBack: boolean;
  readonly isFinalStep: boolean;
  readonly onBack: () => void;
  readonly onAdvance: () => void;
}

/** Where the step is among the views the respondent pages through, as the portal counts. */
export interface PreviewPosition {
  readonly current: number;
  readonly total: number;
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
  "flex size-7 flex-none items-center justify-center rounded-full border-2 text-xs font-semibold tracking-normal tabular-nums";

function Marker({ step, position }: { readonly step: PreviewRailStep; readonly position: number }) {
  switch (step.state) {
    case "completed":
      return (
        <span
          data-rail-marker=""
          className={`${MARKER} border-(--color-primary) bg-(--color-primary) text-(--color-primary-foreground)`}
        >
          <svg viewBox="0 0 16 16" className="size-3.5 fill-none stroke-current stroke-[2.5]">
            <path d="M3.5 8.5l3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      );
    case "current":
      return (
        <span
          data-rail-marker=""
          className={`${MARKER} border-(--color-focus-ring) bg-(--color-surface) text-(--color-text)`}
        >
          {position}
        </span>
      );
    case "notNeeded":
      return (
        <span
          data-rail-marker=""
          className={`${MARKER} border-dashed border-(--color-border-strong) bg-(--color-surface) text-(--color-text-muted)`}
        >
          {position}
        </span>
      );
    default:
      return (
        <span
          data-rail-marker=""
          className={`${MARKER} border-(--color-border-strong) bg-(--color-surface) text-(--color-text-muted)`}
        >
          {position}
        </span>
      );
  }
}

function connector(from: PreviewRailStep | undefined): string {
  if (from === undefined) return "invisible";
  return from.state === "completed" ? "bg-(--color-primary)" : "bg-(--color-border)";
}

function Track({
  step,
  previous,
  isLast,
  position,
}: {
  readonly step: PreviewRailStep;
  readonly previous: PreviewRailStep | undefined;
  readonly isLast: boolean;
  readonly position: number;
}) {
  return (
    <span aria-hidden="true" className="flex w-7 flex-none flex-col items-center">
      <span
        className={`h-[max(0px,calc(0.75rem+0.5lh-0.875rem))] w-0.5 flex-none ${connector(previous)}`}
      />
      <Marker step={step} position={position} />
      <span className={`w-0.5 flex-1 ${isLast ? "invisible" : connector(step)}`} />
    </span>
  );
}

const ROW =
  "relative flex min-h-11 items-stretch gap-3 rounded-(--radius-control) px-3 text-sm focus-visible:outline-offset-[-2px]";
const LABEL = "min-w-0 flex-1 py-3 [overflow-wrap:break-word]";

const BUTTON_RESET = "w-full cursor-pointer text-start";

const ACTION =
  "qcms-chrome-button inline-flex items-center justify-center rounded-(--radius-control) min-h-(--space-control-h) px-(--space-control-pad-x) py-2.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-(--color-focus-ring) focus-visible:ring-offset-2 focus-visible:ring-offset-(--color-surface) disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

const ACTION_SECONDARY = `${ACTION} border border-(--color-border-strong) bg-transparent text-(--color-text) hover:bg-(--color-ghost-hover)`;

const ACTION_PRIMARY = `${ACTION} bg-(--color-primary) text-(--color-primary-foreground) hover:bg-(--color-primary-hover) active:bg-(--color-primary-active)`;

function RailItem({
  step,
  previous,
  isLast,
  position,
  navigation,
}: {
  readonly step: PreviewRailStep;
  readonly previous: PreviewRailStep | undefined;
  readonly isLast: boolean;
  readonly position: number;
  readonly navigation: RailNavigation;
}) {
  const track = <Track step={step} previous={previous} isLast={isLast} position={position} />;
  if (step.state === "completed" && step.cursor !== null) {
    const cursor = step.cursor;
    return (
      <button
        type="button"
        data-rail-state="completed"
        className={`${ROW} group/row text-(--color-text) hover:bg-(--color-ghost-hover) ${BUTTON_RESET}`}
        onClick={() => {
          navigation.onJump(cursor);
        }}
      >
        {track}
        <span className={`${LABEL} underline-offset-4 group-hover/row:underline`}>
          {step.label}
          <span className="sr-only">{`, ${t("builder.preview.portal.done")}`}</span>
        </span>
      </button>
    );
  }
  if (step.state === "current") {
    return (
      <div
        aria-current="step"
        data-rail-state="current"
        className={`${ROW} bg-(--color-ghost-active) font-semibold text-(--color-text) before:absolute before:inset-y-2 before:start-0 before:border-s-[3px] before:border-(--color-focus-ring)`}
      >
        {track}
        <span className={LABEL}>{step.label}</span>
      </div>
    );
  }
  return (
    <div data-rail-state={step.state} className={`${ROW} text-(--color-text-muted)`}>
      {track}
      <span className={LABEL}>
        {step.label}
        {step.state === "notNeeded" ? (
          <span className="block text-xs">{t("builder.preview.portal.notNeeded")}</span>
        ) : null}
      </span>
    </div>
  );
}

/** A list with nothing to scroll is no tab stop, as on the portal once its script runs. */
function useOverflows(steps: readonly PreviewRailStep[]) {
  const list = useRef<HTMLOListElement>(null);
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const element = list.current;
    if (element === null) return;
    const measure = (): void => {
      setOverflows(element.scrollHeight > element.clientHeight);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [steps]);
  return { list, overflows };
}

function StepList({
  steps,
  navigation,
  className,
}: {
  readonly steps: readonly PreviewRailStep[];
  readonly navigation: RailNavigation;
  readonly className: string;
}) {
  const linked = steps.some((step) => step.state === "completed" && step.cursor !== null);
  const { list, overflows } = useOverflows(steps);
  return (
    <ol
      ref={list}
      tabIndex={linked || !overflows ? undefined : 0}
      className={`overflow-y-auto [scrollbar-color:var(--color-border-strong)_transparent] [scrollbar-width:thin] focus-visible:outline-offset-[-2px] ${className}`}
    >
      {steps.map((step, index) => (
        <li key={step.stepId}>
          <RailItem
            step={step}
            previous={steps[index - 1]}
            isLast={index === steps.length - 1}
            position={index + 1}
            navigation={navigation}
          />
        </li>
      ))}
    </ol>
  );
}

/** The portal's expanded rail and its head, without the collapse or the column that stays in view. */
function SideRail({
  steps,
  navigation,
  position,
  progress,
}: {
  readonly steps: readonly PreviewRailStep[];
  readonly navigation: RailNavigation;
  readonly position: PreviewPosition | undefined;
  /** The top indicator's own wording, which names a repeating group's entry. */
  readonly progress: string | undefined;
}) {
  const current = steps.findIndex((step) => step.state === "current");
  const shown = position ?? { current: Math.max(current, 0) + 1, total: steps.length };
  return (
    <div className="hidden w-(--qcms-rail-w) flex-none border-e border-(--color-border) bg-(--color-surface) qcms-cq-lg-block">
      <nav
        aria-label={t("builder.preview.portal.rail")}
        data-testid="qcms-preview-step-rail"
        className="flex flex-col overflow-hidden"
      >
        <div className="flex min-h-0 w-(--qcms-rail-w) flex-1 flex-col">
          <div className="flex flex-none items-center gap-2 border-b border-(--color-border) py-1.5 ps-5 pe-2">
            <p className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
              <span className="text-sm font-semibold whitespace-nowrap text-(--color-text)">
                {t("builder.preview.portal.rail")}
              </span>
              <span
                className="min-w-0 text-xs [overflow-wrap:break-word] text-(--color-text-muted)"
                data-testid="qcms-preview-rail-count"
              >
                {progress ??
                  t("builder.preview.portal.step", { current: shown.current, total: shown.total })}
              </span>
            </p>
            {/* The collapse control's place, so the head keeps the portal's height. */}
            <span aria-hidden="true" className="size-11 flex-none" />
          </div>
          <StepList steps={steps} navigation={navigation} className="min-h-0 flex-1 p-2" />
        </div>
      </nav>
    </div>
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
      <summary className="mx-auto flex min-h-14 w-full max-w-2xl cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-[min(100%,10rem)] flex-1 flex-col">
          <span className="text-xs text-(--color-text-muted)">{summary}</span>
          {current === undefined ? null : (
            <span className="text-sm font-semibold text-(--color-text) [overflow-wrap:break-word]">
              {current.label}
            </span>
          )}
        </span>
        <span className="ms-auto flex items-center gap-3">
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
        </span>
      </summary>
      <nav
        aria-label={t("builder.preview.portal.rail")}
        className="mx-auto w-full max-w-2xl px-1 pb-3"
      >
        <StepList
          steps={steps}
          navigation={navigation}
          className="max-h-[min(calc(55*var(--qcms-frame-dvh,1dvh)),28rem)] overscroll-contain py-1"
        />
      </nav>
    </details>
  );
}

const SHIFTED_HEADER = "qcms-cq-lg-rail-inset";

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
  position,
  steps,
  nav,
  onJump,
  children,
}: {
  readonly brand: PreviewBrand;
  readonly mode: PreviewProgressMode;
  /** `undefined` while no step is shown. */
  readonly progress: string | undefined;
  /** `undefined` while no step is shown. */
  readonly position?: PreviewPosition | undefined;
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
      <div
        className={`border-b border-(--color-border) bg-(--color-surface) ${sideRail ? SHIFTED_HEADER : ""}`}
      >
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
                {...brand.formLanguage}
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
          <div className="flex flex-1">
            <SideRail
              steps={steps}
              navigation={navigation}
              position={position}
              progress={progress}
            />
            <div className="min-w-0 flex-1 px-4 py-6 qcms-cq-sm-py-10">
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
