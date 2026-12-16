import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { UnsavedGuard } from "./unsaved-guard.tsx";

const push = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

function page({
  unload = true,
  leave = true,
  watch,
}: { unload?: boolean; leave?: boolean; watch?: readonly string[] } = {}) {
  return render(
    <>
      <a href="/forms">Forms</a>
      <a href="/questions/q_a?v=1">Version 1</a>
      <a href="/questions/q_a?v=2" aria-current="page">
        Version 2
      </a>
      <a href="/questions/q_a?panel=options">Options</a>
      <a href="#qcms-panel-content">Content</a>
      <a href="/questions" aria-current="page">
        Questions
      </a>
      <a href="/forms" target="_blank">
        New tab
      </a>
      <a href="/forms/export.csv" download>
        Download
      </a>
      <a href="https://example.com/help">Elsewhere</a>
      <UnsavedGuard
        unload={unload}
        leave={leave}
        subject="question"
        {...(watch === undefined ? {} : { watch })}
      />
    </>,
  );
}

let passed = 0;
function countPassed(event: MouseEvent): void {
  if (!event.defaultPrevented) passed += 1;
  event.preventDefault();
}

afterEach(() => {
  document.removeEventListener("click", countPassed);
});

beforeEach(() => {
  passed = 0;
  document.addEventListener("click", countPassed);
  push.mockReset();
  window.history.replaceState(null, "", "/questions/q_a");
});

describe("the unsaved-edits guard", () => {
  it("stops a link off the screen and says what is lost", async () => {
    const user = userEvent.setup();
    page();
    await user.click(screen.getByRole("link", { name: "Forms" }));

    const dialog = await screen.findByRole("alertdialog", { name: "Leave without saving?" });
    expect(dialog.textContent).toContain("This question has changes that are not saved.");
    expect(passed).toBe(0);
    expect(push).not.toHaveBeenCalled();
  });

  it("focuses Stay, and Stay returns focus to the link without navigating", async () => {
    const user = userEvent.setup();
    page();
    const link = screen.getByRole("link", { name: "Forms" });
    await user.click(link);

    const stay = await screen.findByRole("button", { name: "Stay on this page" });
    await waitFor(() => {
      expect(document.activeElement).toBe(stay);
    });
    await user.click(stay);

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(link);
    });
    expect(push).not.toHaveBeenCalled();
  });

  it("treats Escape as Stay", async () => {
    const user = userEvent.setup();
    page();
    await user.click(screen.getByRole("link", { name: "Forms" }));
    await screen.findByRole("alertdialog");
    await user.keyboard("{Escape}");

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
    expect(push).not.toHaveBeenCalled();
  });

  it("navigates on Leave without saving", async () => {
    const user = userEvent.setup();
    page();
    await user.click(screen.getByRole("link", { name: "Forms" }));
    await user.click(await screen.findByRole("button", { name: "Leave without saving" }));

    expect(push).toHaveBeenCalledWith("/forms");
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
  });

  it("lets through hash, query, new-tab, download and external links", async () => {
    const user = userEvent.setup();
    page();
    for (const name of ["Content", "Options", "Version 1", "New tab", "Download", "Elsewhere"]) {
      const before = passed;
      await user.click(screen.getByRole("link", { name }));
      expect(screen.queryByRole("alertdialog"), name).toBeNull();
      expect(passed, name).toBe(before + 1);
    }
  });

  it("lets through modified and middle clicks", async () => {
    const user = userEvent.setup();
    page();
    const link = screen.getByRole("link", { name: "Forms" });
    for (const key of ["Control", "Meta", "Shift"]) {
      await user.keyboard(`{${key}>}`);
      await user.click(link);
      await user.keyboard(`{/${key}}`);
    }
    fireEvent.click(link, { button: 1 });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(passed).toBe(4);
  });

  it("stops a change to a watched parameter, but not the link to the open version", async () => {
    const user = userEvent.setup();
    page({ watch: ["v"] });
    await user.click(screen.getByRole("link", { name: "Version 2" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();

    await user.click(screen.getByRole("link", { name: "Version 1" }));
    await screen.findByRole("alertdialog");
    expect(passed).toBe(1);
  });

  it("stops an area link marked current, because it still leaves the screen", async () => {
    const user = userEvent.setup();
    page();
    await user.click(screen.getByRole("link", { name: "Questions" }));
    expect(await screen.findByRole("alertdialog")).toBeTruthy();
    expect(passed).toBe(0);
  });

  it("does nothing while nothing is unsaved", async () => {
    const user = userEvent.setup();
    page({ unload: false, leave: false });
    await user.click(screen.getByRole("link", { name: "Forms" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(passed).toBe(1);

    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(false);
  });

  it("asks the browser to confirm an unload while armed, and stops when disarmed", () => {
    const { rerender } = page();
    const armed = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(armed);
    expect(armed.defaultPrevented).toBe(true);

    act(() => {
      rerender(<UnsavedGuard unload={false} leave={false} subject="question" />);
    });
    const disarmed = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(disarmed);
    expect(disarmed.defaultPrevented).toBe(false);
  });
});
