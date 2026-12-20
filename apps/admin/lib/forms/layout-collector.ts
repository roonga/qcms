import type { Box, MeasuredQuestion } from "../agent/builder-facts";

export const QUESTION_ATTRIBUTE = "data-qcms-question-id";

const TARGET_MIN = 24;

const TARGETS = [
  "button",
  "select",
  "textarea",
  '[role="button"]',
  'input:not([type="radio"], [type="checkbox"], [type="hidden"])',
].join(",");

function emptyBox(): Box {
  return { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
}

const HIDDEN_EDGE = 1;

function pixels(value: string): number {
  return value.endsWith("px") ? Number.parseFloat(value) : Number.NaN;
}

function clippedAway(style: CSSStyleDeclaration): boolean {
  const clip = style.getPropertyValue("clip").replaceAll(/\s+/gu, "");
  if (/^rect\(0(?:px)?,?0(?:px)?,?0(?:px)?,?0(?:px)?\)$/u.test(clip)) return true;
  return style.clipPath.replaceAll(/\s+/gu, "") === "inset(50%)";
}

/**
 * A box kept for assistive technology or a native form post and drawn for nobody: not displayed,
 * invisible, or clipped down to a pixel. It is no part of what a sighted person sees overflow.
 */
export function undrawn(element: Element): boolean {
  const style = getComputedStyle(element);
  if (style.display === "none" || style.visibility === "hidden") return true;
  const collapsed =
    pixels(style.width) <= HIDDEN_EDGE &&
    pixels(style.height) <= HIDDEN_EDGE &&
    (style.overflow === "hidden" || style.overflow === "clip");
  const outOfFlow = style.position === "absolute" || style.position === "fixed";
  return collapsed || (outOfFlow && clippedAway(style));
}

function drawnWithin(wrapper: Element, element: Element): boolean {
  for (let node: Element | null = element; node !== null && node !== wrapper;) {
    if (undrawn(node)) return false;
    node = node.parentElement;
  }
  return true;
}

/** The wrapper draws no box of its own (`display: contents`), so its box is its children's. */
function unionBox(blocks: readonly Element[], origin: DOMRect, scale: number): Box | undefined {
  let box = emptyBox();
  for (const child of blocks) {
    const rect = child.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;
    box = {
      left: Math.min(box.left, (rect.left - origin.left) / scale),
      top: Math.min(box.top, (rect.top - origin.top) / scale),
      right: Math.max(box.right, (rect.right - origin.left) / scale),
      bottom: Math.max(box.bottom, (rect.bottom - origin.top) / scale),
    };
  }
  return box.left === Infinity ? undefined : box;
}

function scrollsPast(element: Element): boolean {
  return element.scrollWidth > element.clientWidth + 1;
}

function clips(element: Element): boolean {
  const style = getComputedStyle(element);
  const hides = style.overflowY === "hidden" || style.overflowY === "clip";
  return hides && element.scrollHeight > element.clientHeight + 1;
}

/** Reads every question on the drawn step, in frame pixels; `scale` is the frame's zoom. */
export function measureStep(
  surface: HTMLElement,
  scale: number,
): { readonly questions: MeasuredQuestion[]; readonly pageHeight: number } {
  const origin = surface.getBoundingClientRect();
  const questions: MeasuredQuestion[] = [];
  for (const wrapper of Array.from(surface.querySelectorAll(`[${QUESTION_ATTRIBUTE}]`))) {
    const questionId = wrapper.getAttribute(QUESTION_ATTRIBUTE) ?? "";
    const blocks = Array.from(wrapper.children).filter((child) => !undrawn(child));
    const box = unionBox(blocks, origin, scale);
    if (questionId === "" || box === undefined) continue;
    const drawn = (element: Element): boolean => drawnWithin(wrapper, element);
    const labels = Array.from(wrapper.querySelectorAll("label, legend")).filter(drawn);
    const targets = Array.from(wrapper.querySelectorAll(TARGETS)).filter(drawn);
    questions.push({
      questionId,
      box,
      overflows: blocks.some(scrollsPast),
      clipped: [...blocks, ...labels].some(clips),
      labelTruncated: labels.some(scrollsPast),
      smallTarget: targets.some((target) => {
        const rect = target.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return false;
        return rect.width / scale < TARGET_MIN || rect.height / scale < TARGET_MIN;
      }),
    });
  }
  return { questions, pageHeight: Math.round(surface.scrollHeight) };
}
