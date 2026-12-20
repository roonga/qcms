"use client";

import { useEffect, useRef, useState, type MouseEvent, type RefObject } from "react";

import { useAppearance } from "@/components/appearance-context";
import { useReturnTo } from "@/components/use-return-to";
import { RETURN_FIELD } from "@/lib/appearance";
import { t } from "@/lib/i18n/en";
import type { StepProgress } from "@/lib/page-title";
import {
  RAIL_ATTRIBUTE,
  RAIL_COLLAPSE_ID,
  RAIL_EXPAND_ID,
  RAIL_FIELD,
  RAIL_LIST_ID,
  RAIL_PANEL_ID,
  RAIL_ROUTE,
  railCookie,
  type RailSetting,
} from "@/lib/rail";
import type { ApiRailStep } from "@/lib/server/api";

export interface RailNavigation {
  /** The flow page's address; a completed step links to it with its cursor. */
  readonly stepHref: string;
  /** The scripted flow takes the jump itself; without it the link is a plain page load. */
  readonly onJump?: ((cursor: number) => void) | undefined;
}

function isPlainClick(event: MouseEvent<HTMLAnchorElement>): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

function prefersReducedMotion(): boolean {
  return globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Scrolls the list's own box and never the page, which `scrollIntoView` would also move. */
function revealCurrent(list: HTMLElement | null, behavior: ScrollBehavior): void {
  const current = list?.querySelector<HTMLElement>('[aria-current="step"]');
  if (list === null || current === undefined || current === null) return;
  const offset =
    current.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
  const top = offset - (list.clientHeight - current.offsetHeight) / 2;
  list.scrollTo({ top: Math.max(0, top), behavior });
}

function useCurrentInView(list: RefObject<HTMLOListElement | null>, current: number): void {
  const first = useRef(true);
  useEffect(() => {
    const behavior = first.current || prefersReducedMotion() ? "auto" : "smooth";
    first.current = false;
    revealCurrent(list.current, behavior);
  }, [list, current]);
}

const MARKER =
  "flex size-7 flex-none items-center justify-center rounded-full border-2 text-xs font-semibold tracking-normal tabular-nums";

function Marker({ step, position }: { readonly step: ApiRailStep; readonly position: number }) {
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

function connector(from: ApiRailStep | undefined): string {
  if (from === undefined) return "invisible";
  return from.state === "completed" ? "bg-(--color-primary)" : "bg-(--color-border)";
}

/**
 * The marker and the line to its neighbours, drawn inside each row so the rows' own
 * backgrounds never cover it. The top piece puts the marker's centre on the label's first
 * line, so a wrapped label hangs below it.
 */
function Track({
  step,
  previous,
  isLast,
  position,
}: {
  readonly step: ApiRailStep;
  readonly previous: ApiRailStep | undefined;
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

function RailItem({
  step,
  previous,
  isLast,
  position,
  navigation,
}: {
  readonly step: ApiRailStep;
  readonly previous: ApiRailStep | undefined;
  readonly isLast: boolean;
  readonly position: number;
  readonly navigation: RailNavigation;
}) {
  const track = <Track step={step} previous={previous} isLast={isLast} position={position} />;
  if (step.state === "completed" && step.cursor !== null) {
    const cursor = step.cursor;
    const { onJump } = navigation;
    return (
      <a
        href={`${navigation.stepHref}?step=${String(cursor)}`}
        data-rail-state="completed"
        className={`${ROW} group/row text-(--color-text) hover:bg-(--color-ghost-hover)`}
        onClick={
          onJump === undefined
            ? undefined
            : (event) => {
                if (!isPlainClick(event)) return;
                event.preventDefault();
                onJump(cursor);
              }
        }
      >
        {track}
        <span className={`${LABEL} underline-offset-4 group-hover/row:underline`}>
          {step.label}
          <span className="sr-only">{`, ${t("rail.done")}`}</span>
        </span>
      </a>
    );
  }
  if (step.state === "current") {
    return (
      <div
        aria-current="step"
        data-rail-state="current"
        // The edge is a border rather than a fill, so forced colours keep it.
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
          <span className="block text-xs">{t("rail.notNeeded")}</span>
        ) : null}
      </span>
    </div>
  );
}

/** Starts as the server rendered it, which has no layout to measure. */
function useOverflows(list: RefObject<HTMLOListElement | null>, steps: readonly ApiRailStep[]) {
  const [overflows, setOverflows] = useState(true);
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
  }, [list, steps]);
  return overflows;
}

/**
 * Its own scroll box. With no completed step there is nothing in it to tab to, so a list that
 * overflows takes the tab stop itself and the keyboard can still scroll it.
 */
export function StepList({
  steps,
  navigation,
  className,
  listRef,
  id,
  testId,
}: {
  readonly steps: readonly ApiRailStep[];
  readonly navigation: RailNavigation;
  readonly className: string;
  readonly listRef: RefObject<HTMLOListElement | null>;
  readonly id?: string;
  readonly testId: string;
}) {
  const linked = steps.some((step) => step.state === "completed" && step.cursor !== null);
  const overflows = useOverflows(listRef, steps);
  return (
    <ol
      ref={listRef}
      id={id}
      data-testid={testId}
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

/**
 * A form post without scripting, and with it an attribute and a cookie and nothing else, so
 * the change is instant and the next server render already matches it.
 */
function RailToggle({ to }: { readonly to: RailSetting }) {
  const secure = useAppearance()?.secureCookies ?? false;
  const returnTo = useReturnTo();
  const label = t(to === "hidden" ? "rail.hide" : "rail.show");

  const toggle = (event: { preventDefault: () => void }): void => {
    event.preventDefault();
    document.documentElement.setAttribute(RAIL_ATTRIBUTE, to);
    try {
      document.cookie = railCookie(to, secure);
    } catch {
      // Without the cookie the choice lasts until the next full load.
    }
    // The pressed control has just been hidden, so focus moves to the one that undoes it.
    document.getElementById(to === "hidden" ? RAIL_EXPAND_ID : RAIL_COLLAPSE_ID)?.focus();
    if (to === "shown") revealCurrent(document.getElementById(RAIL_LIST_ID), "auto");
  };

  return (
    <form method="post" action={RAIL_ROUTE} onSubmit={toggle} className="flex flex-none">
      <input type="hidden" name={RETURN_FIELD} value={returnTo} />
      <button
        type="submit"
        id={to === "hidden" ? RAIL_COLLAPSE_ID : RAIL_EXPAND_ID}
        name={RAIL_FIELD}
        value={to}
        title={label}
        aria-expanded={to === "hidden"}
        aria-controls={RAIL_PANEL_ID}
        data-testid={to === "hidden" ? "rail-collapse" : "rail-expand"}
        className="inline-flex size-11 cursor-pointer items-center justify-center rounded-(--radius-control) text-(--color-text-muted) hover:bg-(--color-ghost-hover) hover:text-(--color-text) focus-visible:outline-offset-[-2px]"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="size-5 fill-none stroke-current stroke-2 rtl:-scale-x-100"
        >
          <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
          <path d="M9 4.5v15" />
          <path d={to === "hidden" ? "M15.5 10l-2 2 2 2" : "M13.5 10l2 2-2 2"} />
        </svg>
        <span className="sr-only">{label}</span>
      </button>
    </form>
  );
}

/** The collapsed rail: the way back and a count. */
function RailStrip({ position }: { readonly position: StepProgress }) {
  return (
    <div className="hidden flex-col items-center gap-1 py-1.5 rail-hidden:flex">
      <RailToggle to="shown" />
      <p className="text-xs text-(--color-text-muted) tabular-nums" data-testid="rail-compact">
        <span aria-hidden="true">
          {t("rail.compact", { current: position.current, total: position.total })}
        </span>
        <span className="sr-only">
          {t("progress.step", { current: position.current, total: position.total })}
        </span>
      </p>
    </div>
  );
}

/**
 * At the wide layout the rail is a column on the page's start edge that stays in view and
 * scrolls in its own box. Its size containment keeps the step alone deciding the page's
 * height. Collapsed, it is a strip, and everything else in it leaves the tab order and the
 * accessibility tree.
 */
export function SideRail({
  steps,
  navigation,
  progress,
}: {
  readonly steps: readonly ApiRailStep[];
  readonly navigation: RailNavigation;
  readonly progress: StepProgress | undefined;
}) {
  const list = useRef<HTMLOListElement>(null);
  const current = steps.findIndex((step) => step.state === "current");
  useCurrentInView(list, current);
  const position = progress ?? { current: current + 1, total: steps.length };
  return (
    <div
      data-testid="step-rail-column"
      className="hidden w-(--qcms-rail-w) flex-none border-e border-(--color-border) bg-(--color-surface) [contain:size] motion-safe:transition-[width] motion-safe:duration-200 motion-safe:ease-out lg:block rail-hidden:w-(--qcms-rail-strip-w)"
    >
      <nav
        aria-label={t("rail.label")}
        data-testid="step-rail"
        className="sticky top-0 flex h-full max-h-dvh flex-col overflow-hidden"
      >
        <div
          id={RAIL_PANEL_ID}
          className="flex min-h-0 w-(--qcms-rail-w) flex-1 flex-col rail-hidden:hidden"
        >
          <div className="flex flex-none items-center gap-2 border-b border-(--color-border) py-1.5 ps-5 pe-2">
            <p className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
              <span className="text-sm font-semibold whitespace-nowrap text-(--color-text)">
                {t("rail.label")}
              </span>
              <span
                className="text-xs whitespace-nowrap text-(--color-text-muted)"
                data-testid="rail-count"
              >
                {t("progress.step", { current: position.current, total: position.total })}
              </span>
            </p>
            <RailToggle to="hidden" />
          </div>
          <StepList
            steps={steps}
            navigation={navigation}
            listRef={list}
            id={RAIL_LIST_ID}
            testId="step-rail-list"
            className="min-h-0 flex-1 p-2"
          />
        </div>
        <RailStrip position={position} />
      </nav>
    </div>
  );
}

/**
 * Below the breakpoint the rail folds into a top indicator. A native disclosure, so it
 * opens without script and the keyboard and screen-reader semantics come with it. Its list
 * is capped and scrolls on its own, so a long form never pushes the step off the screen.
 */
export function RailFold({
  steps,
  navigation,
  summary,
}: {
  readonly steps: readonly ApiRailStep[];
  readonly navigation: RailNavigation;
  readonly summary: string;
}) {
  const list = useRef<HTMLOListElement>(null);
  const current = steps.find((step) => step.state === "current");
  return (
    <details
      data-testid="step-rail-fold"
      className="group border-b border-(--color-border) bg-(--color-surface) lg:hidden"
      onToggle={(event) => {
        if (event.currentTarget.open) revealCurrent(list.current, "auto");
      }}
    >
      <summary className="mx-auto flex min-h-14 w-full max-w-2xl cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-[min(100%,10rem)] flex-1 flex-col">
          <span className="text-xs text-(--color-text-muted)" data-testid="progress-fold">
            {summary}
          </span>
          {current === undefined ? null : (
            <span className="text-sm font-semibold text-(--color-text) [overflow-wrap:break-word]">
              {current.label}
            </span>
          )}
        </span>
        <span className="ms-auto flex items-center gap-3">
          <span className="text-xs text-(--color-text-muted)">{t("rail.toggle")}</span>
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-5 flex-none fill-none stroke-current stroke-2 text-(--color-text-muted) group-open:rotate-180 motion-safe:transition-transform"
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </span>
      </summary>
      <nav aria-label={t("rail.label")} className="mx-auto w-full max-w-2xl px-1 pb-3">
        <StepList
          steps={steps}
          navigation={navigation}
          listRef={list}
          testId="step-rail-fold-list"
          className="max-h-[min(55dvh,28rem)] overscroll-contain py-1"
        />
      </nav>
    </details>
  );
}
