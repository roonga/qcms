import { act, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { useUntilHydrated } from "@/lib/hydrated";

import { Button, Menu } from "./kit";

function Triggers() {
  const untilHydrated = useUntilHydrated();
  return (
    <>
      <button type="button" {...untilHydrated} onClick={vi.fn()}>
        Reset to default
      </button>
      <Button onPress={vi.fn()}>Edit theme...</Button>
      <Menu
        triggerLabel="More actions"
        items={[{ id: "rename", label: "Rename" }]}
        onAction={vi.fn()}
      />
    </>
  );
}

describe("React-only triggers before hydration (issue #1091)", () => {
  it("are aria-disabled in the server render", () => {
    const html = renderToString(<Triggers />);
    expect(html.match(/aria-disabled="true"/gu)).toHaveLength(3);
  });

  it("enable once hydrated", async () => {
    const container = document.createElement("div");
    container.innerHTML = renderToString(<Triggers />);
    document.body.append(container);
    await act(async () => {
      render(<Triggers />, { container, hydrate: true });
      await Promise.resolve();
    });
    for (const button of screen.getAllByRole("button")) {
      expect(button.getAttribute("aria-disabled")).toBeNull();
    }
  });
});
