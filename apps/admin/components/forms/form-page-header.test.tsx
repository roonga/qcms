import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FormPageHeader } from "./form-page-header.tsx";

describe("a form screen's heading row", () => {
  it.each([
    ["rules", "/forms/frm_one/rules"],
    ["preview", "/forms/frm_one/preview"],
    ["versions", "/forms/frm_one/versions"],
  ] as const)("offers the two-way switch on %s, current on Edit by hand", (section, here) => {
    render(
      <FormPageHeader formId="frm_one" section={section} builderHref="/forms/frm_one/build" />,
    );
    const modes = within(screen.getByRole("navigation", { name: "How to edit this form" }));
    const hand = modes.getByRole("link", { name: "Edit by hand" });
    expect(hand.getAttribute("href")).toBe(here);
    expect(hand.getAttribute("aria-current")).toBe("page");
    expect(modes.getByRole("link", { name: "Agent builder" }).getAttribute("href")).toBe(
      "/forms/frm_one/build",
    );
  });

  it("leaves the switch out where the page gives the builder no address", () => {
    render(<FormPageHeader formId="frm_one" section="rules" />);
    expect(screen.queryByTestId("qcms-form-mode-switch")).toBeNull();
  });
});
