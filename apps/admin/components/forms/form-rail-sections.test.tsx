import { fireEvent, render, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { usePublishBuilderRail, type BuilderRailSnapshot } from "@/lib/forms/builder-bridge";
import type { DraftForm } from "@/lib/forms/types";

import { FormRailSections, type FormRailStep } from "./form-rail-sections.tsx";

let pathname = "/forms/frm_life";

vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: { children: ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const STEPS: readonly FormRailStep[] = [
  { stepId: "stp_consent", title: "Consent", issueCount: 0, groups: [] },
  {
    stepId: "stp_health",
    title: "Health",
    issueCount: 2,
    groups: [{ groupId: "grp_condition", label: "Each condition" }],
  },
];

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

function snapshot(overrides: Partial<BuilderRailSnapshot> = {}): BuilderRailSnapshot {
  return {
    draft: DRAFT,
    issueCounts: new Map(),
    formIssueCount: 0,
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
    ...overrides,
  };
}

function WithBuilder({
  builder,
  children,
}: {
  readonly builder: BuilderRailSnapshot;
  readonly children: ReactNode;
}) {
  usePublishBuilderRail(builder);
  return <>{children}</>;
}

function renderRail(served: { formIssueCount?: number; steps?: readonly FormRailStep[] } = {}) {
  return render(
    <FormRailSections
      formId="frm_life"
      steps={served.steps ?? STEPS}
      formIssueCount={served.formIssueCount ?? 0}
    />,
  );
}

function renderWithBuilder(builder: BuilderRailSnapshot, formIssueCount = 0) {
  return render(
    <WithBuilder builder={builder}>
      <FormRailSections formId="frm_life" steps={STEPS} formIssueCount={formIssueCount} />
    </WithBuilder>,
  );
}

function sectionRows(container: HTMLElement): readonly HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>('[data-rail-group="sections"] > li > *')];
}

beforeEach(() => {
  pathname = "/forms/frm_life";
});

describe("a form's authoring screens in its rail", () => {
  it("lists the four screens as rows, in order, each going to its own address", () => {
    pathname = "/forms/frm_life/rules";
    const rows = sectionRows(renderRail().container);
    expect(rows.map((row) => [row.textContent, row.getAttribute("href")])).toEqual([
      ["Form details", "/forms/frm_life"],
      ["Rules", "/forms/frm_life/rules"],
      ["Preview", "/forms/frm_life/preview"],
      ["Versions", "/forms/frm_life/versions"],
    ]);
    expect(rows.map((row) => row.getAttribute("data-rail-item"))).toEqual([
      "section:builder",
      "section:rules",
      "section:preview",
      "section:versions",
    ]);
  });

  it("names the group for the form rather than drawing a tab list", () => {
    const { container } = renderRail();
    const group = container.querySelector('[data-rail-group="sections"]');
    expect(group?.getAttribute("aria-labelledby")).toBe("qcms-item-rail-screens");
    expect(container.querySelector("#qcms-item-rail-screens")?.textContent).toBe("Form");
    expect(container.querySelector('[role="tablist"], [role="tab"]')).toBeNull();
  });

  it.each([
    ["/forms/frm_life", "Form details"],
    ["/forms/frm_life/rules", "Rules"],
    ["/forms/frm_life/preview", "Preview"],
    ["/forms/frm_life/versions", "Versions"],
    ["/forms/frm_life/versions/3", "Versions"],
    ["/forms/frm_life/publish", "Form details"],
    ["/forms/frm_life/move", "Form details"],
  ])("marks one row current at %s", (address, row) => {
    pathname = address;
    const current = sectionRows(renderRail().container).filter(
      (candidate) => candidate.getAttribute("aria-current") === "page",
    );
    expect(current.map((candidate) => candidate.textContent)).toEqual([row]);
  });

  it("gives every row an icon a screen reader does not read", () => {
    for (const row of sectionRows(renderRail().container)) {
      expect(row.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    }
  });
});

describe("a form's steps under its screens, away from Form details", () => {
  beforeEach(() => {
    pathname = "/forms/frm_life/rules";
  });

  it("links each step to its place on Form details, with its ordinal and its issues", () => {
    const scope = within(renderRail().container);
    const consent = scope.getByRole("link", { name: /Consent/u });
    expect(consent.getAttribute("href")).toMatch(/^\/forms\/frm_life#.+/u);
    expect(consent.querySelector("[data-issues]")).toBeNull();
    const health = scope.getByRole("link", { name: /Health/u });
    expect(health.getAttribute("href")).not.toBe(consent.getAttribute("href"));
    expect(health.querySelector("[data-issues]")?.textContent).toBe("2 issues");
    expect(health.querySelector(".qcms-navigator__position")?.textContent).toBe("2.");
  });

  it("lists a step's groups beneath it", () => {
    const { container } = renderRail();
    const groups = container.querySelector('[data-nav-group="groups"]');
    expect(groups?.closest("li")?.textContent).toContain("Health");
    const group = within(groups as HTMLElement).getByRole("link", { name: "Each condition" });
    expect(group.getAttribute("href")).toMatch(/^\/forms\/frm_life#.+/u);
  });

  it("says so when the form has no steps yet", () => {
    const { container } = renderRail({ steps: [] });
    expect(container.querySelector(".qcms-rail__empty")?.textContent).toBe("No steps yet");
    expect(container.querySelector('[data-nav-group="steps"]')).toBeNull();
  });

  it("badges Form details with the issues no step or rule owns, as the server counted them", () => {
    const [details] = sectionRows(renderRail({ formIssueCount: 1 }).container);
    expect(details?.querySelector("[data-issues]")?.getAttribute("data-issues")).toBe("1");
  });

  it("shows no badge on a clean form", () => {
    const [details] = sectionRows(renderRail().container);
    expect(details?.querySelector("[data-issues]")).toBeNull();
  });
});

describe("the rail while Form details is open", () => {
  it("turns the Form details row into the control that shows the form's own settings", () => {
    const chooseForm = vi.fn();
    const { container } = renderWithBuilder(
      snapshot({ chooseForm, selection: { kind: "step", stepId: "stp_health" } }),
    );
    const [details, rules] = sectionRows(container);
    expect(details?.tagName).toBe("BUTTON");
    expect(details?.getAttribute("data-nav-item")).toBe("form");
    expect(details?.hasAttribute("aria-current")).toBe(false);
    expect(details?.getAttribute("data-open")).toBe("true");
    expect(rules?.tagName).toBe("A");
    fireEvent.click(details as HTMLElement);
    expect(chooseForm).toHaveBeenCalledTimes(1);
  });

  it("marks Form details current only while the form itself is what is selected", () => {
    const [details] = sectionRows(renderWithBuilder(snapshot()).container);
    expect(details?.getAttribute("aria-current")).toBe("page");
    expect(details?.hasAttribute("data-open")).toBe(false);
  });

  it("counts the open draft's issues rather than the ones the server last counted", () => {
    const [details] = sectionRows(renderWithBuilder(snapshot({ formIssueCount: 3 }), 1).container);
    expect(details?.querySelector("[data-issues]")?.getAttribute("data-issues")).toBe("3");
    const [clean] = sectionRows(renderWithBuilder(snapshot({ formIssueCount: 0 }), 1).container);
    expect(clean?.querySelector("[data-issues]")).toBeNull();
  });

  it("swaps the step links for the navigator that selects steps in place", () => {
    const { container } = renderWithBuilder(snapshot());
    expect(container.querySelector('[data-testid="qcms-step-navigator"]')).not.toBeNull();
    expect(container.querySelector("[data-step-link]")).toBeNull();
  });
});
