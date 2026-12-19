import Link from "next/link";

import { PublishedOnDay } from "@/components/questions/published-on-day";
import { QuestionPanelRows } from "@/components/questions/question-panel-rows";
import { StatusTag } from "@/components/questions/status-tag";
import { t } from "@/lib/i18n/en";
import type { QuestionPanel, QuestionPanelId } from "@/lib/questions/panels";
import type { QuestionVersion } from "@/lib/questions/types";
import { versionRailItems } from "@/lib/questions/version-rail";

/** A question's rail: the selected version's editor panels, then its versions. */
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
    <div className="qcms-item-rail" data-testid="qcms-question-navigator">
      {panels.length > 0 && (
        <>
          <p className="qcms-rail__heading">{t("questions.rail.question")}</p>
          <QuestionPanelRows panels={panels} selected={panel} />
        </>
      )}
      <p className="qcms-rail__heading" id="qcms-question-rail-versions">
        {t("questions.detail.versions")}
      </p>
      <ul
        className="qcms-navigator__group"
        aria-labelledby="qcms-question-rail-versions"
        data-nav-group="versions"
      >
        {items.map((item) => (
          <li key={item.key}>
            <Link
              href={item.href}
              className="qcms-navigator__link"
              data-nav-item={item.key}
              data-nav-version={item.version}
              {...(item.isCurrent ? { "aria-current": "true" as const } : {})}
            >
              <span className="qcms-navigator__text">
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
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
