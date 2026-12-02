import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { PANEL_MAX_WIDTH } from "@/lib/agent/panel";
import { t } from "@/lib/i18n/en";

import { PaneWidthMenu } from "./pane-width-menu";

const SHORTCUT = "Alt+Shift+A opens or focuses the assistant.";

function menu(header?: string, limit = PANEL_MAX_WIDTH) {
  return (
    <PaneWidthMenu
      menuLabel="Panel width"
      width={400}
      limit={limit}
      testId="qcms-help"
      onResize={() => undefined}
      {...(header === undefined ? {} : { header })}
    />
  );
}

describe("the assistant's Help control", () => {
  it("shows the same hover tip as its icon-button siblings", async () => {
    const user = userEvent.setup();
    render(menu());
    expect(screen.queryByTestId("qcms-assist-tip")).toBeNull();

    await user.hover(screen.getByRole("button", { name: t("agent.help") }));
    expect(screen.getByTestId("qcms-assist-tip").textContent).toBe(t("agent.help"));
  });

  it("shows the tip on keyboard focus, and drops it while the menu is open", async () => {
    const user = userEvent.setup();
    render(menu(SHORTCUT));

    await user.tab();
    expect(screen.getByTestId("qcms-assist-tip")).toBeTruthy();

    await user.keyboard("{Enter}");
    await screen.findByRole("menu");
    expect(screen.queryByTestId("qcms-assist-tip")).toBeNull();
  });

  it("ties the shortcut sentence to the menu, so it is announced with it", async () => {
    const user = userEvent.setup();
    render(menu(SHORTCUT));

    await user.click(screen.getByRole("button", { name: t("agent.help") }));
    const opened = await screen.findByRole("menu");
    await waitFor(() => {
      expect(opened.getAttribute("aria-describedby")).not.toBeNull();
    });
    const note = document.getElementById(opened.getAttribute("aria-describedby") ?? "");
    expect(note?.textContent).toBe(SHORTCUT);
    expect(opened.contains(note)).toBe(false);
  });

  it("describes nothing when there is no sentence to tie", async () => {
    const user = userEvent.setup();
    render(menu());

    await user.click(screen.getByRole("button", { name: t("agent.help") }));
    expect((await screen.findByRole("menu")).hasAttribute("aria-describedby")).toBe(false);
  });

  it("keeps a width this window has no room for, as a row that says why", async () => {
    const user = userEvent.setup();
    render(menu(undefined, 400));

    await user.click(screen.getByRole("button", { name: t("agent.help") }));
    await screen.findByRole("menu");
    const wide = screen.getByRole("menuitemradio", {
      name: t("agent.width.tooWide", { label: t("agent.width.560") }),
    });
    expect(wide.getAttribute("aria-disabled")).toBe("true");
    expect(
      screen
        .getByRole("menuitemradio", { name: t("agent.width.400") })
        .getAttribute("aria-disabled"),
    ).not.toBe("true");
  });
});
