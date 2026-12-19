import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FormActions } from "./form-actions.tsx";

describe("the Form details heading row", () => {
  it("offers the two-way switch, on Edit by hand, before the one filled primary", () => {
    render(<FormActions formId="frm_intake" buildHref="/forms/frm_intake/build" />);
    const row = within(screen.getByTestId("qcms-form-actions"));

    const modes = within(row.getByRole("navigation", { name: "How to edit this form" }));
    const hand = modes.getByRole("link", { name: "Edit by hand" });
    const builder = modes.getByRole("link", { name: "Agent builder" });
    expect(hand.getAttribute("href")).toBe("/forms/frm_intake");
    expect(hand.getAttribute("aria-current")).toBe("page");
    expect(builder.getAttribute("href")).toBe("/forms/frm_intake/build");
    expect(builder.hasAttribute("aria-current")).toBe(false);

    const links = row.getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      "Edit by hand",
      "Agent builder",
      "Publish…",
    ]);
    expect(
      row.getAllByRole("link").filter((link) => link.className === "qcms-button-link"),
    ).toHaveLength(1);
  });

  it("leaves the switch out when the page gives the builder no address", () => {
    render(<FormActions formId="frm_intake" />);
    expect(screen.queryByTestId("qcms-form-mode-switch")).toBeNull();
    expect(screen.queryByRole("link", { name: "Agent builder" })).toBeNull();
  });
});
