import { t } from "../i18n/en.ts";
import { describeChange, type AccessDelta } from "./access-patterns.ts";

const ERASER = "responses.eraser";

/**
 * The Preview block's sentences: what the people in a group would be able to do, what they would
 * lose, whether erasure is among it, and how many of them the change reaches.
 */
export function groupPreviewLines(input: {
  readonly delta: AccessDelta;
  /** How many people are in the group; a group being created has none. */
  readonly people: number;
  /** A group that exists already, whose people gain the change on top of what they hold. */
  readonly editing: boolean;
  readonly locale: string;
}): readonly string[] {
  const { delta, people, editing, locale } = input;
  const gains = delta.gains.map((change) => describeChange(change, locale));
  const losses = delta.losses.map((change) => describeChange(change, locale));
  const lines: string[] = [];

  if (gains.length > 0) {
    lines.push(
      t(editing ? "membership.groups.previewGainsMore" : "membership.groups.previewGains", {
        changes: gains.join("; "),
      }),
    );
  }
  if (losses.length > 0) {
    lines.push(t("membership.groups.previewLosses", { changes: losses.join("; ") }));
  }
  if (gains.length === 0 && losses.length === 0) lines.push(t("access.preview.noChange"));
  if (delta.gains.some((change) => change.role === ERASER)) {
    lines.push(t("membership.groups.previewErase"));
  }
  if (people === 0) lines.push(t("membership.groups.previewNobody"));
  else if (gains.length > 0) {
    lines.push(
      people === 1
        ? t("membership.groups.previewPeopleOne")
        : t("membership.groups.previewPeople", { count: String(people) }),
    );
  }
  return lines;
}
