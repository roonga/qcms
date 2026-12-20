import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { AppearanceImage } from "./appearance-image";

/* The browser reads the image, so a refusal arrives as a rejected promise and has to reach the
   person rather than the console. This environment has no image decoder, which is the refusal
   driven here. */

function host(onPalette = vi.fn()) {
  render(
    <AppearanceImage
      locked={false}
      alone={false}
      describedBy={undefined}
      busy={false}
      onPalette={onPalette}
    />,
  );
  return {
    onPalette,
    field: screen.getByTestId<HTMLInputElement>("qcms-appearance-image-file"),
    section: screen.getByTestId("qcms-appearance-image"),
  };
}

function file(name: string, type: string): File {
  return new File([new Uint8Array([1, 2, 3, 4])], name, { type });
}

describe("a screenshot the browser cannot read", () => {
  it("says so when the decode itself fails, and offers no colours", async () => {
    const { field, onPalette } = host();
    await userEvent.upload(field, file("site.png", "image/png"));
    await waitFor(() => {
      expect(screen.getByTestId("qcms-appearance-image-error").textContent).toContain(
        "could not be read",
      );
    });
    expect(onPalette).not.toHaveBeenCalled();
  });

  it("says the same of a dropped image it cannot decode", async () => {
    const { section, onPalette } = host();
    fireEvent.drop(section, { dataTransfer: { files: [file("site.jpg", "image/jpeg")] } });
    await waitFor(() => {
      expect(screen.getByTestId("qcms-appearance-image-error")).toBeTruthy();
    });
    expect(onPalette).not.toHaveBeenCalled();
  });

  it("ignores a paste that carries no image at all", async () => {
    const { section, onPalette } = host();
    fireEvent.paste(section, { clipboardData: { files: [file("notes.txt", "text/plain")] } });
    await waitFor(() => {
      expect(screen.queryByTestId("qcms-appearance-image-error")).toBeNull();
    });
    expect(onPalette).not.toHaveBeenCalled();
  });
});
