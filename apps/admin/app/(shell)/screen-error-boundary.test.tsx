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
      const retry = vi.fn();
      render(<Boundary retry={retry} />);

      expect(screen.getByRole("heading", { name: t("shell.error.title") })).toBeTruthy();
      expect(screen.getByText(t("shell.error.body"))).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: t("shell.error.retry") }));
      expect(retry, "the retry re-fetches the failed segment").toHaveBeenCalledTimes(1);
    });

    /* `reset` re-renders what already failed; only `retry` re-fetches it, and the read these
       boundaries catch fails on the server. Taking the wrong prop leaves the button inert, which
       the case above cannot see on its own because the boundary is handed both. */
    it(`takes retry, not reset, for ${name}`, () => {
      const reset = vi.fn();
      const props = { reset } as unknown as { readonly retry: () => void };
      render(<Boundary {...props} />);

      fireEvent.click(screen.getByRole("button", { name: t("shell.error.retry") }));
      expect(reset, "reset cannot recover a failed server read").not.toHaveBeenCalled();
    });
  }

  it("keeps the product's own name on the page the shell could not draw", () => {
    render(<AdminError retry={vi.fn()} />);
    expect(screen.getByText(t("app.title"))).toBeTruthy();
  });

  it("names the tab itself, because the failed route's own title would stand", () => {
    render(<AdminError retry={vi.fn()} />);
    expect(document.title).toBe(t("app.pageTitle", { page: t("shell.error.title") }));
  });
});
