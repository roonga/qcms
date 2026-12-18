import { ChallengeSlot } from "@/components/challenge-slot";
import { HydrationMarker } from "@/components/hydration-marker";
import { PortalShell } from "@/components/portal-shell";
import { t } from "@/lib/i18n/en";
import { buttonClass } from "@/lib/ui";

/**
 * With `continueHref`, this browser's open session on the form is offered ahead of a fresh
 * start. `challenge: false` leaves the challenge widget out of the start form.
 */
export function EntryView({
  title,
  startAction,
  continueHref,
  challenge = true,
}: {
  readonly title: string;
  readonly startAction: string;
  readonly continueHref?: string | undefined;
  readonly challenge?: boolean;
}) {
  return (
    <PortalShell>
      <HydrationMarker />
      <div className="flex flex-col gap-5">
        <h1 className="qcms-step-title font-semibold tracking-tight text-(--color-text)">
          {title}
        </h1>
        <p className="text-sm leading-relaxed text-(--color-text-muted)">{t("entry.startHint")}</p>
        {continueHref !== undefined && (
          <a href={continueHref} className={buttonClass("primary")}>
            {t("entry.continue")}
          </a>
        )}
        <form action={startAction} method="post" className="flex flex-col gap-4">
          {challenge && <ChallengeSlot />}
          <button
            type="submit"
            className={buttonClass(continueHref === undefined ? "primary" : "secondary")}
          >
            {continueHref === undefined ? t("action.start") : t("entry.startAgain")}
          </button>
        </form>
      </div>
    </PortalShell>
  );
}
