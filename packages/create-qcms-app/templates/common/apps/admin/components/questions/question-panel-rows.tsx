"use client";

import { t, tPlural } from "@/lib/i18n/en";
import {
  chooseQuestionPanel,
  useQuestionPanel,
  useQuestionPanels,
} from "@/lib/questions/editor-bridge";
import type { QuestionPanel, QuestionPanelId } from "@/lib/questions/panels";

/**
 * The editor's panels as navigator rows. `select` opens one panel in place and keeps focus on the
 * row; `jump` is New question's list, where every panel is drawn and a row moves to its section.
 */
export function QuestionPanelRows({
  panels,
  selected,
  mode = "select",
}: {
  readonly panels: readonly QuestionPanel[];
  readonly selected?: QuestionPanelId;
  readonly mode?: "select" | "jump";
}) {
  const live = useQuestionPanels();
  const rows = live?.panels ?? panels;
  const counts = live?.issueCounts;
  const open = useQuestionPanel(selected ?? "content");

  return (
    <ul
      className="qcms-navigator__group qcms-navigator__group--panels"
      aria-label={mode === "jump" ? undefined : t("questions.rail.panels")}
      data-nav-group="panels"
    >
      {rows.map((panel) => {
        const issueCount = counts?.get(panel.id) ?? 0;
        return (
          <li key={panel.id}>
            <a
              href={`#${panel.anchorId}`}
              className="qcms-navigator__link qcms-navigator__link--stacked"
              data-nav-item={`panel:${panel.id}`}
              // Only the open question panel is mounted, so aria-controls cannot name ids for every panel row.
              aria-current={mode === "select" && panel.id === open ? "page" : undefined}
              data-nav-panel={panel.id}
              onClick={(event) => {
                if (mode === "jump") return;
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
                // Native fragment navigation would move focus off this row onto the panel.
                event.preventDefault();
                chooseQuestionPanel(panel.id);
                const url = new URL(window.location.href);
                url.hash = panel.anchorId;
                window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
              }}
            >
              <span className="qcms-navigator__line">
                <span>{panel.label}</span>
                {issueCount > 0 && (
                  <span className="qcms-tag qcms-tag--draft" data-issues={issueCount}>
                    {tPlural("questions.rail.issuesOne", "questions.rail.issues", issueCount)}
                  </span>
                )}
              </span>
              <span className="qcms-navigator__sub">{panel.digest}</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/** New question's jump list: every panel is on the page, so a row moves there. */
export function QuestionPanelJumpList({ panels }: { readonly panels: readonly QuestionPanel[] }) {
  return (
    <nav
      className="qcms-navigator"
      aria-label={t("questions.rail.panels")}
      data-testid="qcms-question-navigator"
    >
      <QuestionPanelRows panels={panels} mode="jump" />
    </nav>
  );
}
