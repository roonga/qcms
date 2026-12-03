import Link from "next/link";
import type { ReactNode } from "react";

import { RailFrame } from "@/components/rail-frame";
import {
  formDisplayName,
  formSubtreeRail,
  issueCountLabel,
  type RailCurrent,
  type RailItem,
} from "@/lib/forms/subtree-rail";
import type { DraftStep } from "@/lib/forms/types";
import { t } from "@/lib/i18n/en";

/* The form's own screens stay rail rows until they become tabs inside the screen (issue #1479, Q1),
   and its steps until the navigator moves into the builder (Q8). */
export function FormSubtreeRail({
  formId,
  slug,
  title,
  steps,
  issueCounts,
  current,
  offersMove,
  renderSteps,
}: {
  readonly formId: string;
  readonly slug: string;
  readonly title: string;
  readonly steps: readonly DraftStep[];
  readonly issueCounts: ReadonlyMap<string, number>;
  readonly current: RailCurrent;
  /** Move form is a row only where there is another workspace to move to. */
  readonly offersMove: boolean;
  readonly renderSteps?: (item: RailItem, steps: readonly RailItem[]) => ReactNode;
}) {
  const groups = formSubtreeRail({ formId, slug, title, steps, issueCounts, current, offersMove });
  const name = formDisplayName(title, slug);

  return (
    <RailFrame
      subject={t("forms.title")}
      crumbs={{ form: name }}
      sections={
        <RailGroup
          label={t("forms.rail.sections")}
          items={groups.siblings}
          kind="sections"
          steps={groups.children}
          stepsUnder="section:builder"
          {...(renderSteps === undefined ? {} : { renderSteps })}
        />
      }
    />
  );
}

/* Steps use an ordered list because document order is semantic; sibling sections have no ordinal. */
function RailGroup({
  label,
  items,
  kind,
  steps,
  stepsUnder,
  renderSteps,
}: {
  readonly label: string;
  readonly items: readonly RailItem[];
  readonly kind: "steps" | "sections";
  readonly steps?: readonly RailItem[];
  readonly stepsUnder?: string;
  readonly renderSteps?: (item: RailItem, steps: readonly RailItem[]) => ReactNode;
}) {
  const List = kind === "steps" ? "ol" : "ul";
  return (
    <List className="qcms-rail__group" aria-label={label} data-rail-group={kind}>
      {items.map((item) => (
        <li key={item.key}>
          {item.key === stepsUnder && steps !== undefined && renderSteps !== undefined ? (
            renderSteps(item, steps)
          ) : (
            <>
              <RailRow item={item} />
              {item.key === stepsUnder && steps !== undefined && steps.length > 0 && (
                <RailGroup label={t("forms.rail.steps")} items={steps} kind="steps" />
              )}
            </>
          )}
        </li>
      ))}
    </List>
  );
}

function RailRow({ item }: { readonly item: RailItem }) {
  return (
    <Link
      href={item.href}
      className="qcms-rail__link"
      data-rail-item={item.key}
      {...(item.isCurrent ? { "aria-current": "page" as const } : {})}
    >
      {item.position !== undefined && (
        <span className="qcms-rail__position" aria-hidden="true">
          {t("forms.rail.stepPosition", { position: item.position })}
        </span>
      )}
      <span>{item.label}</span>
      {item.issueCount > 0 && (
        <span className="qcms-tag qcms-tag--draft" data-rail-issues={item.issueCount}>
          {issueCountLabel(item.issueCount)}
        </span>
      )}
    </Link>
  );
}
