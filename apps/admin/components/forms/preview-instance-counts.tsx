"use client";

import type { Dispatch, SetStateAction } from "react";

import { FieldRow } from "@/components/field-row";
import { NumberField } from "@/components/kit";
import { PREVIEW_INSTANCE_CAP } from "@/lib/forms/builder-state";
import { countBounds } from "@/lib/forms/draft";
import type { DraftForm, DraftGroup } from "@/lib/forms/types";
import { t } from "@/lib/i18n";

function groupDisplayName(group: DraftGroup, draft: DraftForm | null): string {
  const label = group.label[draft?.defaultLocale ?? ""] ?? Object.values(group.label)[0] ?? "";
  return label === "" ? group.groupId : label;
}

/** One field per repeating group: how many instances the preview shows of each. */
export function PreviewInstanceCounts({
  groups,
  draft,
  counts,
  setCounts,
}: {
  readonly groups: readonly DraftGroup[];
  readonly draft: DraftForm | null;
  readonly counts: Readonly<Record<string, number>>;
  readonly setCounts: Dispatch<SetStateAction<Readonly<Record<string, number>>>>;
}) {
  if (groups.length === 0) return null;
  return (
    <FieldRow data-testid="qcms-preview-instances">
      {groups.map((group) => (
        <NumberField
          key={group.groupId}
          label={t("forms.preview.instances", { group: groupDisplayName(group, draft) })}
          value={counts[group.groupId] ?? countBounds(group.count).min}
          minValue={0}
          /* Bound roster counts before allocation so a typed huge number cannot exhaust the browser before the API
             truncates it. */
          maxValue={countBounds(group.count).max ?? PREVIEW_INSTANCE_CAP}
          onChange={(next) => {
            setCounts((current) => ({
              ...current,
              [group.groupId]: Number.isFinite(next) ? Math.max(0, Math.trunc(next)) : 0,
            }));
          }}
        />
      ))}
    </FieldRow>
  );
}
