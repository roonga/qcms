import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { OperationsFormTabs } from "./operations-form-tabs.tsx";
import { formContextOf, type FormContext } from "../../lib/ops/form-contexts.ts";

let pathname = "/operations/forms/frm_intake/responses";

vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push: vi.fn() }),
}));

function draw(path: string, held: readonly FormContext[]): HTMLElement {
  pathname = path;
  render(
    <OperationsFormTabs formId="frm_intake" held={held}>
      <p>the screen</p>
    </OperationsFormTabs>,
  );
  return screen.getByRole("tablist", { name: "Form sections" });
}

function names(tabs: HTMLElement): string[] {
  return within(tabs)
    .getAllByRole("tab")
    .map((tab) => tab.textContent ?? "");
}

const RESPONSES = "/operations/forms/frm_intake/responses";

describe("the tabs at the top of one form's operational screens", () => {
  it("offers every context an operator holds, in the order the screens are drawn", () => {
    const tabs = draw(RESPONSES, ["responses", "links", "webhooks", "availability"]);

    expect(names(tabs)).toEqual(["Responses", "Links", "Webhooks", "Availability"]);
    for (const context of ["responses", "links", "webhooks", "availability"]) {
      expect(tabs.querySelector(`[data-tab-item="section:${context}"]`)?.getAttribute("href")).toBe(
        `/operations/forms/frm_intake/${context}`,
      );
    }
  });

  it("offers a response viewer its responses and no other context", () => {
    expect(names(draw(RESPONSES, ["responses"]))).toEqual(["Responses"]);
  });

  it("offers no Erase tab, even to a holder of Erase responses", () => {
    expect(names(draw(RESPONSES, ["responses", "erase"]))).not.toContain("Erase");
  });

  it("keeps Responses current on the Erase screen, which is entered from it", () => {
    const tabs = draw("/operations/forms/frm_intake/erase", ["responses", "erase"]);

    expect(names(tabs)).toEqual(["Responses"]);
    expect(within(tabs).getByRole("tab", { selected: true }).textContent).toBe("Responses");
  });

  it("draws no strip for an eraser who may open no tab", () => {
    pathname = "/operations/forms/frm_intake/erase";
    render(
      <OperationsFormTabs formId="frm_intake" held={["erase"]}>
        <p>the screen</p>
      </OperationsFormTabs>,
    );

    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByText("the screen")).toBeTruthy();
  });

  it("keeps the screen being served, so a refused cell read cannot empty the strip", () => {
    const tabs = draw("/operations/forms/frm_intake/links", []);

    expect(names(tabs)).toEqual(["Links"]);
    expect(within(tabs).getByRole("tab", { selected: true }).textContent).toBe("Links");
  });

  it("marks one tab selected and leaves the rest reachable by the arrow keys", () => {
    const tabs = draw("/operations/forms/frm_intake/webhooks", ["responses", "links", "webhooks"]);

    expect(within(tabs).getAllByRole("tab", { selected: true })).toHaveLength(1);
    expect(within(tabs).getByRole("tab", { selected: true }).textContent).toBe("Webhooks");
    // One stop in the page's tab order; the arrow keys move between the tabs themselves.
    expect(
      within(tabs)
        .getAllByRole("tab")
        .filter((tab) => tab.getAttribute("tabindex") !== "-1"),
    ).toHaveLength(1);
  });

  it("names the screen's own panel, so the selected tab controls what is below it", () => {
    const tabs = draw("/operations/forms/frm_intake/links", ["responses", "links"]);
    const selected = within(tabs).getByRole("tab", { selected: true });

    expect(screen.getByRole("tabpanel").id).toBe(selected.getAttribute("aria-controls"));
    expect(screen.getByRole("tabpanel").textContent).toBe("the screen");
  });

  it("keeps one response's own screen under Responses, which is not a tab of its own", () => {
    const tabs = draw("/operations/forms/frm_intake/responses/ses_one", ["responses", "links"]);

    expect(within(tabs).getByRole("tab", { selected: true }).textContent).toBe("Responses");
  });

  it("draws the screen and no strip at an address that is not a form's", () => {
    pathname = "/operations";
    render(
      <OperationsFormTabs formId="frm_intake" held={["responses"]}>
        <p>the screen</p>
      </OperationsFormTabs>,
    );

    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByText("the screen")).toBeTruthy();
  });
});

describe("the context an Operations address is on", () => {
  it("reads it from the address, and names none outside one form's screens", () => {
    expect(formContextOf("/operations/forms/frm_intake/links")).toBe("links");
    expect(formContextOf("/operations/forms/frm_intake/responses/ses_one")).toBe("responses");
    expect(formContextOf("/operations/forms/frm_intake/nowhere")).toBeUndefined();
    expect(formContextOf("/operations")).toBeUndefined();
    expect(formContextOf("/forms/frm_intake/links")).toBeUndefined();
    expect(formContextOf(null)).toBeUndefined();
  });
});
