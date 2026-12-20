import type { ReactNode } from "react";

import { AppearanceControls } from "@/components/appearance-controls";
import { BrandMark } from "@/components/brand-mark";
import { RailFold, SideRail, type RailNavigation } from "@/components/step-rail";
import { progressText, viewProgress, type StepProgress } from "@/lib/page-title";
import { rosterMap } from "@/lib/rosters";
import type { ApiProgressMode, ApiRailStep, StepResponse } from "@/lib/server/api";

export interface StepRailProps extends RailNavigation {
  readonly mode: ApiProgressMode;
  readonly steps: readonly ApiRailStep[];
}

/** What the shell draws around a flow step: the indicator and the rail. */
export interface ShellChrome {
  readonly progress: StepProgress;
  readonly rail: StepRailProps;
}

export function stepChrome(
  step: StepResponse,
  rosters: Readonly<Record<string, readonly string[]>>,
  navigation: RailNavigation,
): ShellChrome {
  return {
    progress: viewProgress(step, rosters),
    rail: { ...navigation, mode: step.progressMode, steps: step.steps },
  };
}

/** The chrome for the server's step, which the no-JS page and the first client render share. */
export function initialChrome(
  step: StepResponse,
  sessionId: string,
  basePath: string,
): ShellChrome {
  return stepChrome(step, rosterMap(step.rosters), { stepHref: stepHref(basePath, sessionId) });
}

export function stepHref(basePath: string, sessionId: string): string {
  return `${basePath}/s/${encodeURIComponent(sessionId)}`;
}

export function PortalShell({
  progress,
  rail,
  formNameIsHeading = false,
  children,
}: {
  readonly progress?: StepProgress | undefined;
  readonly rail?: StepRailProps | undefined;
  /**
   * True where the page's own content carries no `h1`, which is every flow step: the
   * compiled document names no form, so the header names it.
   */
  readonly formNameIsHeading?: boolean;
  readonly children: ReactNode;
}) {
  const mode = rail?.mode ?? "top-indicator";
  const sideRail = mode === "side-rail" && rail !== undefined && rail.steps.length > 0;
  return (
    <div className="flex min-h-dvh flex-col">
      {/* With the side rail, the header row centres over the step rather than the page. */}
      <header
        className={`border-b border-(--color-border) bg-(--color-surface) ${sideRail ? SHIFTED_HEADER : ""}`}
      >
        {/* `relative` anchors the appearance panel below this row rather than inside
            it: a panel that expanded the header would push the first question down the
            page every time it opened. */}
        <div className="relative mx-auto flex w-full max-w-2xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <BrandMark formNameIsHeading={formNameIsHeading} />
          {progress && mode === "top-indicator" ? (
            // Not a live region: the flow's announcer is the one voice for a step change.
            <p className="text-sm text-(--color-text-muted)" data-testid="progress">
              {progressText(progress)}
            </p>
          ) : null}
          <div className="ms-auto">
            <AppearanceControls />
          </div>
        </div>
      </header>

      {sideRail ? (
        <>
          {progress ? (
            // Keyed by page, so a jump made from the open fold lands with it closed.
            <RailFold
              key={progress.current}
              steps={rail.steps}
              navigation={rail}
              summary={progressText(progress)}
            />
          ) : null}
          <div className="flex flex-1">
            <SideRail steps={rail.steps} navigation={rail} progress={progress} />
            <main id="portal-main" className="min-w-0 flex-1 px-4 py-6 sm:py-10">
              <StepCard>{children}</StepCard>
            </main>
          </div>
        </>
      ) : (
        <main id="portal-main" className="flex-1 px-4 py-6 sm:py-10">
          <StepCard>{children}</StepCard>
        </main>
      )}
    </div>
  );
}

const SHIFTED_HEADER =
  "motion-safe:transition-[padding-inline-start] motion-safe:duration-200 motion-safe:ease-out lg:ps-(--qcms-rail-w) lg:rail-hidden:ps-(--qcms-rail-strip-w)";

function StepCard({ children }: { readonly children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-2xl">
      <div
        data-testid="step-card"
        className="rounded-(--radius-card) border border-(--color-border) bg-(--color-surface) p-(--space-section-pad) shadow-sm"
      >
        {children}
      </div>
    </div>
  );
}
