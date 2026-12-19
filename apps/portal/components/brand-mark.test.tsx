import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AppearanceProvider, type AppearanceState } from "@/components/appearance-context";
import { BrandMark } from "@/components/brand-mark";

const BASE: AppearanceState = {
  mode: "light",
  font: "system",
  textScale: "100",
  fonts: [{ key: "system", label: "System", group: "System" }],
  brandName: undefined,
  formName: undefined,
  titleBrand: "Questionnaire",
  brandLogoSrc: undefined,
  secureCookies: false,
  basePath: "",
};

function mark(state: Partial<AppearanceState>, formNameIsHeading = false): HTMLElement {
  const { container } = render(
    <AppearanceProvider value={{ ...BASE, ...state }}>
      <BrandMark formNameIsHeading={formNameIsHeading} />
    </AppearanceProvider>,
  );
  return container;
}

describe("the respondent header's names (issue #1571)", () => {
  it("shows the brand name, then the form name, in that order", () => {
    const container = mark({
      brandName: "Northfield Clinic",
      formName: "Vehicle insurance quote",
      titleBrand: "Northfield Clinic - Vehicle insurance quote",
    });
    expect(
      [...(container.querySelector(".qcms-brand")?.children ?? [])].map(
        (child) => child.textContent,
      ),
    ).toEqual(["Northfield Clinic", "Vehicle insurance quote"]);
  });

  it("shows a form name on its own as the first name, not as a second one", () => {
    mark({ formName: "Vehicle insurance quote", titleBrand: "Vehicle insurance quote" });
    expect(screen.queryByTestId("brand-name")).toBeNull();
    expect(screen.getByTestId("form-name").className).toContain("qcms-brand__name");
  });

  it("separates a form name that follows a brand name", () => {
    mark({ brandName: "Northfield Clinic", formName: "Vehicle insurance quote" });
    expect(screen.getByTestId("form-name").className).toContain("qcms-brand__form");
  });

  it("names the page off a form, with no form name beside it", () => {
    mark({ brandName: "Questionnaire" });
    expect(screen.getByTestId("brand-name").textContent).toBe("Questionnaire");
    expect(screen.queryByTestId("form-name")).toBeNull();
  });

  it("makes the form name the page heading where the page carries no other h1", () => {
    mark({ brandName: "Northfield Clinic", formName: "Vehicle insurance quote" }, true);
    const heading = screen.getByTestId("form-name");
    expect(heading.tagName).toBe("H1");
    expect(screen.getByTestId("brand-name").tagName).toBe("SPAN");
  });

  it("is a span on a page that carries its own h1, so the page spends it once", () => {
    mark({ brandName: "Northfield Clinic", formName: "Vehicle insurance quote" });
    expect(screen.getByTestId("form-name").tagName).toBe("SPAN");
  });

  it("shows the logo without alt text, the names beside it carrying the meaning", () => {
    mark({ brandLogoSrc: "/logo/abc", brandName: "Northfield Clinic" });
    const logo = document.querySelector(".qcms-brand__logo");
    expect(logo?.getAttribute("alt")).toBe("");
    expect(logo?.getAttribute("src")).toBe("/logo/abc");
  });

  it("renders nothing without a provider, rather than failing a respondent mid-form", () => {
    const { container } = render(<BrandMark />);
    expect(container.innerHTML).toBe("");
  });
});
