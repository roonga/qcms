import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { MoreActions } from "./more-actions.tsx";

describe("a heading row's More actions", () => {
  it("draws nothing when the caller may take none of its sub-actions", () => {
    const { container } = render(<MoreActions items={[]} />);
    expect(container.innerHTML).toBe("");
  });

  it("opens a menu whose items go to their own screens", async () => {
    render(
      <MoreActions
        items={[
          {
            id: "archive",
            label: "Archive workspace",
            href: "/workspaces/ws_a/archive",
            danger: true,
          },
        ]}
      />,
    );
    await userEvent.setup().click(screen.getByRole("button", { name: "More actions" }));
    const item = await screen.findByRole("menuitem", { name: "Archive workspace" });
    expect(item.getAttribute("href")).toBe("/workspaces/ws_a/archive");
    expect(item.querySelector(".qcms-menu__item--danger")?.textContent).toBe("Archive workspace");
  });
});
