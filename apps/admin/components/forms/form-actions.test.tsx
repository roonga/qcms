import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FormActions } from "./form-actions.tsx";

describe("the Form details heading row", () => {
  it("offers the agent builder as a secondary link before the one filled primary", () => {
    render(<FormActions formId="frm_intake" buildHref="/forms/frm_intake/build" />);
    const row = within(screen.getByTestId("qcms-form-actions"));

    const entry = row.getByRole("link", { name: "Edit with the agent builder" });
    expect(entry.getAttribute("href")).toBe("/forms/frm_intake/build");
    expect(entry.className).toContain("qcms-button-link--secondary");

    const links = row.getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      "Edit with the agent builder",
      "Publish…",
    ]);
    const filled = links.filter((link) => !link.className.includes("--secondary"));
    expect(filled).toHaveLength(1);
  });

  it("leaves the agent builder out when the page gives it no address", () => {
    render(<FormActions formId="frm_intake" />);
    expect(screen.queryByRole("link", { name: "Edit with the agent builder" })).toBeNull();
    expect(screen.queryByTestId("qcms-agent-builder-entry")).toBeNull();
  });
});
