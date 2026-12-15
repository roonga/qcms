import { render, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { BuilderRailSnapshot } from "@/lib/forms/builder-bridge";
import type { DraftForm } from "@/lib/forms/types";
import { t } from "@/lib/i18n/en";

import { StepNavigator } from "./step-navigator.tsx";

const DRAFT: DraftForm = {
  formId: "frm_life",
  defaultLocale: "en",
  title: { en: "Life cover" },
  steps: [
    { stepId: "stp_consent", title: { en: "Consent" }, items: [] },
    { stepId: "stp_health", title: { en: "Health" }, items: [] },
  ],
  rules: [],
};

const noop = () => undefined;

function renderNavigator(counts: { steps?: Map<string, number>; form?: number } = {}) {
  const builder: BuilderRailSnapshot = {
    draft: DRAFT,
    issueCounts: counts.steps ?? new Map(),
    formIssueCount: counts.form ?? 0,
    selection: { kind: "form" },
    chooseForm: noop,
    choose: noop,
    add: noop,
    rename: noop,
    move: noop,
    remove: noop,
    chooseGroup: noop,
    addGroup: noop,
    renameGroup: noop,
    moveGroup: noop,
    removeGroup: noop,
  };
  return within(render(<StepNavigator formName="Life cover" builder={builder} />).container);
}

/** The text each painted part of a row shows, read off the rendered node, in order. */
function paintedParts(element: HTMLElement): string[] {
  return [...element.children]
    .filter((child) => !child.matches(".qcms-visually-hidden"))
    .map((child) => (child.textContent ?? "").trim())
    .filter((text) => text !== "");
}

describe("the step navigator's rows satisfy label-in-name (WCAG 2.5.3)", () => {
  it("names each step row with the ordinal and title it paints, ordinal first", () => {
    const scope = renderNavigator();
    for (const [index, title] of ["Consent", "Health"].entries()) {
      const row = scope.getByRole("button", {
        name: `${t("forms.rail.stepPosition", { position: index + 1 })} ${title}`,
      });
      const painted = paintedParts(row);
      expect(painted).toEqual([`${String(index + 1)}.`, title]);
      expect(row.textContent).toContain(painted.join(""));
    }
  });

  it("keeps the issue badge in the step row's name", () => {
    const scope = renderNavigator({ steps: new Map([["stp_health", 2]]) });
    const row = scope.getByRole("button", { name: /^2\. Health/u });
    expect(row.querySelector("[data-issues]")?.textContent).toBe("2 issues");
  });
});

describe("the Form details row's issue badge", () => {
  it("shows the issues no step or rule owns", () => {
    const scope = renderNavigator({ form: 1 });
    const row = scope.getByRole("button", { name: /^Life cover/u });
    expect(row.querySelector("[data-issues]")?.getAttribute("data-issues")).toBe("1");
  });

  it("shows no badge on a clean form", () => {
    const scope = renderNavigator();
    expect(scope.getByRole("button", { name: "Life cover" }).querySelector("[data-issues]")).toBe(
      null,
    );
  });
});
