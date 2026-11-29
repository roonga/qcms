import { describe, expect, it } from "vitest";

import { proposedMarkers } from "@/lib/agent/held-markers";
import { QUESTION_ATTRIBUTE } from "@/lib/forms/layout-collector";
import { t } from "@/lib/i18n/en";

function frame(): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = [
    `<div ${QUESTION_ATTRIBUTE}="q_stored" data-qcms-field="q_stored"><label>Stored</label></div>`,
    `<div ${QUESTION_ATTRIBUTE}="q_new" data-qcms-field="q_new"><label>Proposed one</label></div>`,
    `<div ${QUESTION_ATTRIBUTE}="q_hidden" data-qcms-field="q_hidden"><label>Hidden</label></div>`,
  ].join("");
  return root;
}

const box = { left: 1, top: 2, width: 3, height: 4 };
const label = (wrapper: Element): string => wrapper.querySelector("label")?.textContent ?? "";

describe("the Proposed marker", () => {
  it("marks each proposed field the preview renders and no stored one", () => {
    const markers = proposedMarkers(frame(), new Set(["q_new"]), () => box, label);
    expect(markers).toEqual([{ ...box, key: "q_new", label: "Proposed one" }]);
  });

  it("skips a proposed field that takes no room, and marks nothing with nothing proposed", () => {
    const root = frame();
    const unmeasured = (wrapper: Element) =>
      wrapper.getAttribute(QUESTION_ATTRIBUTE) === "q_hidden" ? undefined : box;
    expect(proposedMarkers(root, new Set(["q_hidden", "q_new"]), unmeasured, label)).toHaveLength(
      1,
    );
    expect(proposedMarkers(root, new Set(), () => box, label)).toEqual([]);
  });

  it("says Proposed in words", () => {
    expect(t("builder.held.badge")).toBe("Proposed");
  });
});
