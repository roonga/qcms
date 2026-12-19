import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { FormsAreaRail, QuestionsAreaRail } from "./area-rails.tsx";
import { FormsListFilters } from "./forms/forms-list-filters.tsx";
import { WorkspacesRail } from "./membership/workspaces-rail.tsx";
import { OperationsRail } from "./ops/operations-rail.tsx";
import { QuestionsListFilters } from "./questions/questions-list-filters.tsx";
import { RailCrumbsOnly, RailFrame, RailTree } from "./rail-frame.tsx";
import { AccountRail } from "./shell/account-rail.tsx";
import { SiteRail } from "./site/site-rail.tsx";
import { readFormListFilters } from "../lib/forms/list-filters.ts";
import { readQuestionListFilters } from "../lib/questions/list-filters.ts";
import { operationsRailItems } from "../lib/shell/area-rails.ts";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => null,
}));

const formFilters = readFormListFilters({});

const questionFilters = readQuestionListFilters({});

function itemKeys(items: readonly { readonly key: string }[]): string[] {
  return items.map((item) => item.key);
}

function railRows(testId: string): (string | null)[] {
  return [...screen.getByTestId(testId).querySelectorAll("a")].map((link) =>
    link.getAttribute("data-rail-item"),
  );
}

describe("an area's rail", () => {
  it("keeps its top-level items whichever of them is current", () => {
    expect(itemKeys(operationsRailItems("forms", true))).toEqual(
      itemKeys(operationsRailItems("erasure-log", true)),
    );
  });

  it("is Forms, then the installation queues a caller who may open them sees", () => {
    expect(itemKeys(operationsRailItems("forms", true))).toEqual([
      "section:forms",
      "queue:delivery-failures",
      "queue:erasure-log",
    ]);
    expect(itemKeys(operationsRailItems("forms", false))).toEqual(["section:forms"]);
    expect(itemKeys(operationsRailItems("delivery-failures", false))).toEqual([
      "section:forms",
      "queue:delivery-failures",
    ]);
  });

  it("marks Forms inside one form, because the forms table is the picker", () => {
    const { unmount } = render(<OperationsRail current="forms" showQueues form="auto" />);
    const inside = railRows("qcms-operations-rail");
    expect(
      within(screen.getByTestId("qcms-operations-rail")).getByRole("link", { current: "page" })
        .textContent,
    ).toBe("Forms");
    expect(inside.some((key) => key?.startsWith("form:") === true)).toBe(false);
    unmount();

    render(<OperationsRail current="erasure-log" showQueues />);
    expect(railRows("qcms-operations-rail")).toEqual(inside);
  });

  it("is a tree: the current item marked, an expandable one saying whether it is open", () => {
    render(
      <RailFrame
        subject="Operations"
        sections={
          <RailTree
            items={operationsRailItems("delivery-failures", true).map((item) =>
              item.current
                ? { ...item, expanded: true, children: <ul data-testid="sub-items" /> }
                : item,
            )}
          />
        }
      />,
    );
    const rail = screen.getByRole("complementary", { name: "Operations" });
    const current = within(rail).getByRole("link", { current: "page" });
    expect(current.textContent).toBe("Delivery failures");
    expect(current.getAttribute("aria-expanded")).toBe("true");
    expect(
      within(rail).getByRole("link", { name: "Erasure log" }).hasAttribute("aria-expanded"),
    ).toBe(false);
    expect(screen.getByTestId("sub-items")).toBeTruthy();
    expect(rail.querySelector("a:not([data-rail-item])")).toBeNull();
  });

  it("carries no title of its own, so it never repeats the page's heading", () => {
    render(
      <RailFrame
        subject="Operations"
        sections={<RailTree items={operationsRailItems("forms", true)} />}
      />,
    );
    const summary = screen.getByTestId("qcms-rail-label");
    expect(summary.textContent).toBe("Menu");
    expect(summary.closest("summary")?.className).toContain("qcms-rail__summary--area");
  });

  it("holds no filters, no actions and no back row outside Forms and Questions", () => {
    render(
      <RailFrame
        subject="Operations"
        sections={<RailTree items={operationsRailItems("forms", true)} />}
      />,
    );
    const rail = screen.getByTestId("qcms-rail");
    expect(rail.querySelector("form")).toBeNull();
    expect(rail.querySelector("button:not([data-testid='qcms-rail-expand'])")).toBeNull();
    expect(rail.querySelector("a:not([data-rail-item])")).toBeNull();
  });

  it("gives Forms and Questions their list filters and no rows, the one rail exception", () => {
    const { unmount } = render(
      <QuestionsAreaRail filters={<QuestionsListFilters filters={questionFilters} />} />,
    );
    const questions = screen.getByTestId("qcms-questions-rail");
    expect(railRows("qcms-questions-rail")).toEqual([]);
    expect(questions.querySelector("nav")).toBeNull();
    expect(within(questions).getByRole("search", { name: "Filters" }).getAttribute("method")).toBe(
      "get",
    );
    expect(within(questions).getByLabelText("Search")).toBeTruthy();
    expect(within(questions).getByRole("button", { name: "Apply" })).toBeTruthy();
    unmount();

    render(<FormsAreaRail filters={<FormsListFilters filters={formFilters} />} />);
    const forms = screen.getByTestId("qcms-forms-rail");
    expect(railRows("qcms-forms-rail")).toEqual([]);
    expect(forms.querySelector("nav")).toBeNull();
    expect(within(forms).getByRole("search", { name: "Filters" })).toBeTruthy();
  });

  it("names the Forms and Questions disclosure for what it holds, not for a menu", () => {
    render(<FormsAreaRail filters={<FormsListFilters filters={formFilters} />} />);
    expect(screen.getByTestId("qcms-rail-label").textContent).toBe("Filters");
  });

  it("draws the breadcrumb and no rail where the area has nothing to show", () => {
    render(<RailCrumbsOnly />);
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(document.querySelector(".qcms-crumbs")).toBeTruthy();
  });

  it("lists the workspaces under Site configuration, with the same rows on every screen", () => {
    const { unmount } = render(<SiteRail current="workspaces" offersLibrary={false} />);
    const onTheList = railRows("qcms-site-rail");
    expect(onTheList).toEqual([
      "section:workspaces",
      "section:accounts",
      "section:administrators",
      "section:approval-requests",
      "section:audit",
    ]);
    expect(
      screen
        .getByTestId("qcms-site-rail")
        .querySelector('[data-rail-item="section:workspaces"]')
        ?.getAttribute("href"),
    ).toBe("/site/workspaces");
    unmount();

    render(<SiteRail current="siteAudit" offersLibrary={false} />);
    expect(railRows("qcms-site-rail")).toEqual(onTheList);
  });

  it("keeps New workspace on the Workspaces row rather than giving it one", () => {
    render(<SiteRail current="newWorkspace" offersLibrary={false} />);
    const rail = screen.getByTestId("qcms-site-rail");
    expect(within(rail).getByRole("link", { current: "page" }).textContent).toBe("Workspaces");
    expect(rail.querySelectorAll('[data-rail-item$=":new"]')).toHaveLength(0);
  });

  it("draws the current workspace's sections, named nowhere but the switcher", () => {
    render(<WorkspacesRail workspace={{ workspaceId: "org_a", name: "Alpha" }} section="audit" />);
    const rail = screen.getByTestId("qcms-workspaces-rail");
    expect(screen.getByTestId("qcms-rail-label").textContent).toBe("Menu");
    expect(rail.textContent).not.toContain("Alpha");
    expect(within(rail).getByRole("link", { current: "page" }).textContent).toBe("Audit");
    expect(railRows("qcms-workspaces-rail")).toEqual([
      "section:members",
      "section:access-groups",
      "section:settings",
      "section:audit",
    ]);
  });

  it("lists the area's own screens, so a creating screen marks the section it belongs to", () => {
    render(
      <WorkspacesRail
        workspace={{ workspaceId: "org_a", name: "Alpha" }}
        section="access-groups"
        sub="new"
      />,
    );
    const rail = screen.getByTestId("qcms-workspaces-rail");
    expect(rail.querySelectorAll('[data-rail-item$=":new"]')).toHaveLength(0);
    expect(rail.querySelectorAll('[data-rail-item$=":grant"]')).toHaveLength(0);
    expect(within(rail).getByRole("link", { current: "page" }).textContent).toBe("Access groups");
  });

  it("names the area Workspace and offers no way to the full list", () => {
    render(<WorkspacesRail workspace={{ workspaceId: "org_a", name: "Alpha" }} section="audit" />);
    expect(screen.getByTestId("qcms-workspaces-rail").getAttribute("aria-label")).toBe("Workspace");
    expect(screen.queryByTestId("qcms-rail-context")).toBeNull();
  });

  it("offers no Archive row, keeping Settings current on the Archive workspace screen", () => {
    render(
      <WorkspacesRail workspace={{ workspaceId: "org_a", name: "Alpha" }} section="archive" />,
    );
    const rail = screen.getByTestId("qcms-workspaces-rail");
    expect(rail.querySelector('[data-rail-item="section:archive"]')).toBeNull();
    expect(within(rail).getByRole("link", { current: "page" }).textContent).toBe("Settings");
  });
});

describe("the Account rail", () => {
  it("holds My account and My access on both screens, marking the one served", () => {
    for (const [current, marked] of [
      ["account", "My account"],
      ["access", "My access"],
    ] as const) {
      const { unmount } = render(<AccountRail current={current} />);
      const rail = screen.getByTestId("qcms-account-rail");
      expect(railRows("qcms-account-rail")).toStrictEqual(["section:account", "section:access"]);
      expect(within(rail).getByRole("link", { current: "page" }).textContent).toBe(marked);
      unmount();
    }
  });
});
