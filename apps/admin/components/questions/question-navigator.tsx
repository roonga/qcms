import Link from "next/link";

import { PublishedOnDay } from "@/components/questions/published-on-day";
import { QuestionPanelRows } from "@/components/questions/question-panel-rows";
import { StatusTag } from "@/components/questions/status-tag";
import { t } from "@/lib/i18n/en";
import type { QuestionPanel, QuestionPanelId } from "@/lib/questions/panels";
import type { QuestionVersion } from "@/lib/questions/types";
import { versionRailItems } from "@/lib/questions/version-rail";

/** A question's versions, with the selected version's editor panels beneath it, at the start of its screen. */
export function QuestionNavigator({
  questionId,
  versions,
  selected,
  panels,
  panel,
}: {
  readonly questionId: string;
  readonly versions: readonly QuestionVersion[];
  readonly selected: number;
  readonly panels: readonly QuestionPanel[];
  readonly panel: QuestionPanelId;
}) {
  const items = versionRailItems(questionId, versions, selected);

  return (
    <nav
      className="qcms-navigator"
      aria-label={t("questions.detail.versions")}
      data-testid="qcms-question-navigator"
    >
      <ul className="qcms-navigator__group" data-nav-group="versions">
        {items.map((item) => (
          <li key={item.key}>
            <Link
              href={item.href}
              className="qcms-navigator__link qcms-navigator__link--stacked"
              data-nav-item={item.key}
              data-nav-version={item.version}
              {...(item.isCurrent ? { "aria-current": "page" as const } : {})}
            >
              <span className="qcms-navigator__line">
                <span>{t("questions.detail.version", { version: item.version })}</span>
                <StatusTag status={item.status} />
              </span>
              <span className="qcms-navigator__sub">
                {item.publishedAt === null ? (
                  t("questions.detail.unpublished")
                ) : (
                  <PublishedOnDay iso={item.publishedAt} />
                )}
              </span>
            </Link>
            {item.isCurrent && panels.length > 0 && (
              <QuestionPanelRows panels={panels} selected={panel} />
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
