import { afterEach, describe, expect, it } from "vitest";

import { measureStep, QUESTION_ATTRIBUTE, undrawn } from "./layout-collector.ts";

interface Geometry {
  readonly rect?: readonly [left: number, top: number, width: number, height: number];
  readonly scroll?: readonly [scrollWidth: number, clientWidth: number];
  readonly scrollY?: readonly [scrollHeight: number, clientHeight: number];
}

function place<T extends Element>(element: T, geometry: Geometry): T {
  const [left, top, width, height] = geometry.rect ?? [0, 0, 0, 0];
  element.getBoundingClientRect = () => new DOMRect(left, top, width, height);
  const [scrollWidth, clientWidth] = geometry.scroll ?? [width, width];
  const [scrollHeight, clientHeight] = geometry.scrollY ?? [height, height];
  Object.defineProperties(element, {
    scrollWidth: { value: scrollWidth, configurable: true },
    clientWidth: { value: clientWidth, configurable: true },
    scrollHeight: { value: scrollHeight, configurable: true },
    clientHeight: { value: clientHeight, configurable: true },
  });
  return element;
}

function html(markup: string): HTMLElement {
  const surface = document.createElement("div");
  surface.innerHTML = markup;
  document.body.append(surface);
  return place(surface, { rect: [0, 0, 400, 600] });
}

function pick(surface: HTMLElement, selector: string): Element {
  const found = surface.querySelector(selector);
  if (found === null) throw new Error(`no ${selector}`);
  return found;
}

/* react-aria keeps a native date input for form posts inside a box it clips down to a pixel. */
const HIDDEN_DATE = `<div data-hidden style="border:0;clip:rect(0 0 0 0);clip-path:inset(50%);height:1px;margin:-1px;overflow:hidden;padding:0;position:fixed;width:1px;white-space:nowrap"><input type="date" name="q_dob" tabindex="-1" /></div>`;

function dateQuestion(): HTMLElement {
  const surface = html(
    `<div ${QUESTION_ATTRIBUTE}="q_dob" style="display:contents">
       <div data-field><label>Date of birth</label><button type="button">Calendar</button></div>
       ${HIDDEN_DATE}
     </div>`,
  );
  place(pick(surface, "[data-field]"), { rect: [16, 40, 300, 72] });
  place(pick(surface, "label"), { rect: [16, 40, 120, 20] });
  place(pick(surface, "button"), { rect: [280, 64, 32, 32] });
  // The clipped box holds a control wider and taller than itself, at the page's corner.
  place(pick(surface, "[data-hidden]"), {
    rect: [900, 900, 1, 1],
    scroll: [140, 1],
    scrollY: [22, 1],
  });
  place(pick(surface, 'input[type="date"]'), { rect: [900, 900, 1, 1] });
  return surface;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("measureStep", () => {
  it("does not report a date question for the input kept hidden beside it", () => {
    const [question] = measureStep(dateQuestion(), 1).questions;

    expect(question).toEqual({
      questionId: "q_dob",
      box: { left: 16, top: 40, right: 316, bottom: 112 },
      overflows: false,
      clipped: false,
      labelTruncated: false,
      smallTarget: false,
    });
  });

  it("still reports a drawn block that scrolls sideways or clips its content", () => {
    const surface = html(
      `<div ${QUESTION_ATTRIBUTE}="q_wide" style="display:contents">
         <div data-field style="overflow-y:hidden"><label>Wide</label></div>
       </div>`,
    );
    place(pick(surface, "[data-field]"), {
      rect: [0, 0, 300, 40],
      scroll: [520, 300],
      scrollY: [90, 40],
    });
    place(pick(surface, "label"), { rect: [0, 0, 80, 20] });

    const [question] = measureStep(surface, 1).questions;

    expect(question?.overflows).toBe(true);
    expect(question?.clipped).toBe(true);
  });

  it("still reports a drawn target under 24 pixels, in frame pixels", () => {
    const surface = html(
      `<div ${QUESTION_ATTRIBUTE}="q_small" style="display:contents">
         <div data-field><button type="button">x</button></div>
       </div>`,
    );
    place(pick(surface, "[data-field]"), { rect: [0, 0, 150, 20] });
    place(pick(surface, "button"), { rect: [0, 0, 20, 20] });

    expect(measureStep(surface, 0.5).questions[0]?.smallTarget).toBe(false);
    expect(measureStep(surface, 1).questions[0]?.smallTarget).toBe(true);
  });

  it("skips a question that draws nothing but a hidden box", () => {
    const surface = html(
      `<div ${QUESTION_ATTRIBUTE}="q_ghost" style="display:contents">${HIDDEN_DATE}</div>`,
    );
    place(pick(surface, "[data-hidden]"), { rect: [0, 0, 1, 1] });

    expect(measureStep(surface, 1).questions).toEqual([]);
  });
});

describe("what a preview marker leaves out of a question's box", () => {
  it("drops the date question's hidden input, which sits at the page's corner, and keeps the field", () => {
    const surface = dateQuestion();
    expect(undrawn(pick(surface, "[data-hidden]"))).toBe(true);
    expect(undrawn(pick(surface, "[data-field]"))).toBe(false);
  });
});
