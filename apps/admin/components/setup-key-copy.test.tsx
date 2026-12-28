import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CopyButton } from "./copy-button.tsx";
import { t } from "../lib/i18n/index.ts";
import { groupSetupKey } from "../lib/setup-key.ts";

/**
 * The enrolment screen's copy control, wired as `app/two-factor/enroll/page.tsx` wires it.
 * The key is shown grouped and copied ungrouped: a grouped key pasted into an authenticator
 * is not the secret (issue 1088, A24).
 */

const SECRET = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";

function setupKeyCopy(clipboard: Partial<Clipboard> | undefined): void {
  Object.defineProperty(navigator, "clipboard", {
    value: clipboard,
    configurable: true,
    writable: true,
  });
  render(
    <CopyButton
      value={SECRET}
      action="enroll.copyKey"
      copied="enroll.keyCopied"
      failed="enroll.keyCopyFailed"
      statusTestId="qcms-setup-key-copy-status"
    />,
  );
}

const control = () => screen.getByRole("button", { name: t("enroll.copyKey") });
const status = () => screen.getByTestId("qcms-setup-key-copy-status");

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the setup-key copy control", () => {
  it("mounts its status region empty and polite, so nothing is announced before a press", () => {
    setupKeyCopy({ writeText: vi.fn().mockResolvedValue(undefined) });
    expect(control()).not.toBeNull();
    expect(status().getAttribute("aria-live")).toBe("polite");
    expect(status().textContent).toBe("");
  });

  it("copies the key the authenticator wants, not the spaced one on screen", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setupKeyCopy({ writeText });

    fireEvent.click(control());
    await vi.waitFor(() => {
      expect(status().textContent).toBe(t("enroll.keyCopied"));
    });

    expect(writeText).toHaveBeenCalledExactlyOnceWith(SECRET);
    expect(SECRET).not.toBe(groupSetupKey(SECRET));
    expect(writeText).not.toHaveBeenCalledWith(groupSetupKey(SECRET));
  });

  it("says so when the clipboard refuses, rather than looking as though it worked", async () => {
    setupKeyCopy({ writeText: vi.fn().mockRejectedValue(new Error("denied")) });

    fireEvent.click(control());
    await vi.waitFor(() => {
      expect(status().textContent).toBe(t("enroll.keyCopyFailed"));
    });
  });

  it("says so where there is no clipboard at all, as an insecure origin has none", async () => {
    setupKeyCopy(undefined);

    fireEvent.click(control());
    await vi.waitFor(() => {
      expect(status().textContent).toBe(t("enroll.keyCopyFailed"));
    });
  });

  it("tells the operator what to do instead when the copy fails", () => {
    expect(t("enroll.keyCopyFailed")).toContain("Select the key above");
  });
});
