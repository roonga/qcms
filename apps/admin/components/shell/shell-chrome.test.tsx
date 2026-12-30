import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ShellChrome } from "./shell-chrome.tsx";
import { t } from "../../lib/i18n/index.ts";
import { BUILDER_ACTIONS_SLOT_ID, BUILDER_RETURN_KEY } from "../../lib/forms/build-return.ts";
import { setBuilderSubjectName } from "../../lib/shell/builder-subject.ts";
import { OPERATIONS_RETURN_KEY } from "../../lib/shell/leave-operations.ts";
import type { ShellCapabilities } from "../../lib/shell/modes.ts";

const location = vi.hoisted(() => ({ pathname: "/questions", search: "" }));

vi.mock("next/navigation", () => ({
  usePathname: () => location.pathname,
  useSearchParams: () => new URLSearchParams(location.search),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const EVERYTHING: ShellCapabilities = {
  authoring: true,
  operations: true,
  workspaces: true,
  siteConfiguration: true,
};

function chrome() {
  return (
    <ShellChrome
      capabilities={EVERYTHING}
      rememberedMode={undefined}
      secureCookies={false}
      environment={<span data-testid="qcms-environment-switcher">test</span>}
      environmentName="test"
      trailing={<span data-testid="qcms-tools-stub">tools</span>}
      workspace={<span data-testid="qcms-workspace-switcher">Default</span>}
    />
  );
}

beforeEach(() => {
  window.sessionStorage.clear();
  location.pathname = "/questions";
  location.search = "";
});

afterEach(() => {
  window.sessionStorage.clear();
});

describe("the top bar", () => {
  it("folds Operations, the environment and Exit into one group in Operations only", () => {
    const view = render(chrome());
    expect(screen.getByRole("navigation", { name: "Primary" })).toBeTruthy();
    expect(screen.queryByTestId("qcms-mode-header")).toBeNull();
    expect(screen.queryByTestId("qcms-mode-exit")).toBeNull();

    location.pathname = "/operations";
    view.rerender(chrome());
    expect(screen.getByRole("navigation", { name: "Primary" })).toBeTruthy();
    expect(screen.getByTestId("qcms-mode-header").getAttribute("data-mode")).toBe("operations");
    expect(screen.getByTestId("qcms-mode-exit")).toBeTruthy();
  });

  it("names the area Workspace, however many workspaces the caller may open", () => {
    render(chrome());
    expect(screen.getByRole("link", { name: "Workspace" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Workspaces" })).toBeNull();
  });

  it("remembers a query-only change outside Operations for Exit to return to", () => {
    const view = render(chrome());
    expect(window.sessionStorage.getItem(OPERATIONS_RETURN_KEY)).toBe("/questions");

    location.search = "q=age";
    view.rerender(chrome());
    expect(window.sessionStorage.getItem(OPERATIONS_RETURN_KEY)).toBe("/questions?q=age");

    location.pathname = "/operations";
    location.search = "";
    view.rerender(chrome());
    expect(screen.getByTestId("qcms-mode-exit").getAttribute("href")).toBe("/questions?q=age");
  });
});

describe("the builder's top bar group", () => {
  function hand(): HTMLElement {
    return screen.getByRole("link", { name: t("forms.mode.hand") });
  }

  it("replaces the navigation with the two-way switch and the form's name, with no environment", () => {
    location.pathname = "/forms/frm_a/build";
    render(chrome());
    act(() => {
      setBuilderSubjectName("Patient intake");
    });
    const group = screen.getByRole("group", { name: t("shell.mode.builder.name") });
    expect(group.getAttribute("data-mode")).toBe("builder");
    expect(screen.getByTestId("qcms-builder-subject").textContent).toBe("Patient intake");
    expect(screen.queryByRole("navigation", { name: "Primary" })).toBeNull();
    expect(screen.queryByTestId("qcms-environment-switcher")).toBeNull();
    const builder = screen.getByRole("link", { name: t("forms.mode.builder") });
    expect(builder.getAttribute("aria-current")).toBe("page");
    expect(hand().hasAttribute("aria-current")).toBe(false);
    act(() => {
      setBuilderSubjectName("");
    });
  });

  it("shows the builder group alone, leaving the tools as the slot for the screen's actions", () => {
    const view = render(chrome());
    expect(screen.getByTestId("qcms-workspace-switcher")).toBeTruthy();
    expect(screen.getByTestId("qcms-tools-stub")).toBeTruthy();

    location.pathname = "/forms/frm_a/build";
    view.rerender(chrome());
    expect(screen.getByRole("group", { name: t("shell.mode.builder.name") })).toBeTruthy();
    expect(screen.queryByTestId("qcms-workspace-switcher")).toBeNull();
    expect(screen.queryByTestId("qcms-tools-stub")).toBeNull();
    const slot = view.container.querySelector(`.qcms-topbar__tools > #${BUILDER_ACTIONS_SLOT_ID}`);
    expect(slot).not.toBeNull();
    expect(slot?.childElementCount).toBe(0);
  });

  it("names a new form and offers no switch, since there is no editor to switch to yet", () => {
    location.pathname = "/forms/new/build";
    render(chrome());
    expect(screen.getByTestId("qcms-builder-subject").textContent).toBe("New form");
    expect(screen.queryByTestId("qcms-form-mode-switch")).toBeNull();
  });

  it("goes by hand back to the form screen it was entered from, recorded in this tab", () => {
    location.pathname = "/forms/frm_a/rules";
    const view = render(chrome());

    location.pathname = "/forms/frm_a/build";
    view.rerender(chrome());
    expect(hand().getAttribute("href")).toBe("/forms/frm_a/rules");
  });

  it("goes by hand to Form details when it was entered from anywhere else", () => {
    window.sessionStorage.setItem(BUILDER_RETURN_KEY, "/forms?status=open");
    location.pathname = "/forms/frm_a/build";
    render(chrome());
    expect(hand().getAttribute("href")).toBe("/forms/frm_a");
  });
});
