import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { OperationsFormTabs } from "./operations-form-tabs.tsx";
import { offeredFormContexts, type FormContext } from "../../lib/ops/form-contexts.ts";

function draw(current: FormContext, held: readonly FormContext[]): HTMLElement {
  render(
    <OperationsFormTabs
      formId="frm_intake"
      current={current}
      contexts={offeredFormContexts(current, held)}
    >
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

describe("the tabs at the top of one form's operational screens", () => {
  it("offers every context an operator holds, in the order the screens are drawn", () => {
    const tabs = draw("responses", ["responses", "links", "webhooks", "availability"]);

    expect(names(tabs)).toEqual(["Responses", "Links", "Webhooks", "Availability"]);
    for (const context of ["responses", "links", "webhooks", "availability"]) {
      expect(tabs.querySelector(`[data-tab-item="section:${context}"]`)?.getAttribute("href")).toBe(
        `/operations/forms/frm_intake/${context}`,
      );
    }
  });

  it("offers a response viewer its responses and no other context", () => {
    expect(names(draw("responses", ["responses"]))).toEqual(["Responses"]);
  });

  it("offers Erase to a holder of Erase responses", () => {
    expect(names(draw("responses", ["responses", "erase"]))).toContain("Erase");
  });

  it("offers it to nobody else, whatever else they hold", () => {
    expect(names(draw("responses", ["responses", "availability"]))).not.toContain("Erase");
  });

  it("keeps the screen being served, so a refused cell read cannot empty the strip", () => {
    const tabs = draw("links", []);

    expect(names(tabs)).toEqual(["Links"]);
    expect(within(tabs).getByRole("tab", { selected: true }).textContent).toBe("Links");
  });

  it("marks one tab selected and leaves the rest reachable by the arrow keys", () => {
    const tabs = draw("webhooks", ["responses", "links", "webhooks"]);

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
    const tabs = draw("links", ["responses", "links"]);
    const selected = within(tabs).getByRole("tab", { selected: true });

    expect(screen.getByRole("tabpanel").id).toBe(selected.getAttribute("aria-controls"));
    expect(screen.getByRole("tabpanel").textContent).toBe("the screen");
  });
});
