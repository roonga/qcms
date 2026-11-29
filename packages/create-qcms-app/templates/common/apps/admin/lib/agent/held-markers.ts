import { QUESTION_ATTRIBUTE } from "../forms/layout-collector.ts";

export interface MarkerBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** One Proposed marker, drawn over a proposed question's own field wrapper. */
export interface ProposedMarker extends MarkerBox {
  readonly key: string;
  readonly label: string;
}

/**
 * The fields in the rendered preview that a held proposal writes, each with the box to mark.
 * The compiled document is left as publish would serve it; the marker is drawn beside it.
 */
export function proposedMarkers(
  frame: ParentNode,
  proposed: ReadonlySet<string>,
  boxOf: (wrapper: Element) => MarkerBox | undefined,
  labelOf: (wrapper: Element) => string,
): readonly ProposedMarker[] {
  if (proposed.size === 0) return [];
  const markers: ProposedMarker[] = [];
  for (const wrapper of frame.querySelectorAll(`[${QUESTION_ATTRIBUTE}]`)) {
    const questionId = wrapper.getAttribute(QUESTION_ATTRIBUTE) ?? "";
    if (!proposed.has(questionId)) continue;
    const box = boxOf(wrapper);
    if (box === undefined) continue;
    const key = wrapper.getAttribute("data-qcms-field") ?? questionId;
    markers.push({ ...box, key, label: labelOf(wrapper) });
  }
  return markers;
}
