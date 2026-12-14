import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { t } from "@/lib/i18n/en";

import AdminError from "../error";

import ShellScreenError from "./error";

/* The shell layout's own failure is caught one level up, so both boundaries exist and both have
   to say the same thing: a failed session read is reachable on either path. */

describe("what the admin shows when a screen throws", () => {
  for (const [name, Boundary] of [
    ["the shell's own screens", ShellScreenError],
    ["the shell layout itself", AdminError],
  ] as const) {
    it(`names the failure and offers the retry for ${name}`, () => {
      const reset = vi.fn();
      render(<Boundary reset={reset} />);

      expect(screen.getByRole("heading", { name: t("shell.error.title") })).toBeTruthy();
      expect(screen.getByText(t("shell.error.body"))).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: t("shell.error.retry") }));
      expect(reset, "the retry renders the failed segment again").toHaveBeenCalledTimes(1);
    });
  }

  it("keeps the product's own name on the page the shell could not draw", () => {
    render(<AdminError reset={vi.fn()} />);
    expect(screen.getByText(t("app.title"))).toBeTruthy();
  });
});
