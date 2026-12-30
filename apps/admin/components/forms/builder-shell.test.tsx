import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CONVERSATION_STORAGE_KEY,
  builderConversationKey,
} from "../../lib/agent/conversation-state.ts";
import { BUILDER_ACTIONS_SLOT_ID } from "../../lib/forms/build-return.ts";
import { t } from "../../lib/i18n/index.ts";
import { builderSubjectName } from "../../lib/shell/builder-subject.ts";

import { BuilderShell } from "./builder-shell.tsx";

const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => "/forms/frm_a/build",
  useRouter: () => ({
    push: vi.fn(),
    refresh: () => {
      refresh();
    },
  }),
}));

const original = Object.getOwnPropertyDescriptor(window, "matchMedia");

function viewport(narrow: boolean): void {
  window.matchMedia = (query: string): MediaQueryList => ({
    matches: narrow,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
}

beforeEach(() => {
  viewport(false);
  refresh.mockReset();
  window.sessionStorage.clear();
  window.localStorage.clear();
});

afterEach(() => {
  if (original !== undefined) Object.defineProperty(window, "matchMedia", original);
  vi.restoreAllMocks();
});

function shell(props: Partial<Parameters<typeof BuilderShell>[0]> = {}) {
  return (
    <BuilderShell
      formId="frm_a"
      name="Patient intake"
      userId="usr_1"
      workspaceId="ws_a"
      canPublish
      {...props}
    />
  );
}

describe("the builder's heading row", () => {
  it("holds Publish, named by what it shows", () => {
    render(shell());
    expect(
      screen.getByRole("link", { name: t("forms.versions.publishEntry") }).getAttribute("href"),
    ).toBe("/forms/frm_a/publish?returnTo=%2Fforms%2Ffrm_a%2Fbuild");
  });

  it("offers Publish to a Publish forms holder only", () => {
    render(shell({ canPublish: false }));
    expect(screen.queryByRole("link", { name: t("forms.versions.publishEntry") })).toBeNull();
    const publish = screen.getByRole("button", { name: t("forms.versions.publishEntry") });
    expect(publish.getAttribute("aria-disabled")).toBe("true");
    expect(publish.getAttribute("aria-describedby")).toBe(
      screen.getByTestId("qcms-builder-publish-reason").id,
    );
  });

  it("draws no action and no preview until a new form exists, only the conversation sheet", () => {
    render(shell({ formId: null, name: "New form", canPublish: false }));
    expect(screen.queryByTestId("qcms-builder-actions")).toBeNull();
    expect(screen.queryByRole("region", { name: "Preview" })).toBeNull();
    expect(screen.queryByRole("tablist")).toBeNull();
    const sheet = screen.getByRole("region", { name: t("builder.new.title") });
    expect(sheet.querySelector('[data-testid="qcms-assistant-composer"]')).not.toBeNull();
    expect(screen.getByRole("link", { name: t("builder.new.close") }).getAttribute("href")).toBe(
      "/forms/new",
    );
  });

  it("keeps the sheet below 64rem too, with no tabs", () => {
    viewport(true);
    render(shell({ formId: null, name: "New form", canPublish: false }));
    expect(screen.getByRole("region", { name: t("builder.new.title") })).toBeTruthy();
    expect(screen.queryByRole("tablist")).toBeNull();
  });

  it("draws its actions in the top bar's slot when the shell leaves one", () => {
    const slot = document.createElement("div");
    slot.id = BUILDER_ACTIONS_SLOT_ID;
    document.body.append(slot);
    try {
      render(shell());
      expect(slot.querySelector('[data-testid="qcms-builder-publish"]')).not.toBeNull();
    } finally {
      slot.remove();
    }
  });

  it("names the form for the top bar group while it is on screen", () => {
    const view = render(shell());
    expect(builderSubjectName()).toBe("Patient intake");
    view.unmount();
    expect(builderSubjectName()).toBe("");
  });
});

describe("the two panes", () => {
  it("sit side by side at 64rem and above, with no tabs", () => {
    render(shell());
    expect(screen.getByRole("region", { name: "Assistant" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Preview" })).toBeTruthy();
    expect(screen.queryByRole("tablist")).toBeNull();
  });

  it("become two tabs below 64rem, the assistant first", async () => {
    viewport(true);
    const user = userEvent.setup();
    render(shell());
    const tabs = screen.getByRole("tablist", { name: "Builder panes" });
    expect(tabs).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Assistant" }).getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(screen.getByTestId("qcms-builder-assistant")).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Preview" }));
    expect(screen.getByRole("tab", { name: "Preview" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByTestId("qcms-builder-preview")).toBeTruthy();
  });
});

describe("the builder's conversation store", () => {
  it("lives in this tab under its own key, never the dock's, and never reaches the server", async () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    render(shell());
    const key = builderConversationKey("usr_1", "ws_a", "frm_a");
    await waitFor(() => {
      expect(window.sessionStorage.getItem(key)).not.toBeNull();
    });
    expect(window.sessionStorage.getItem(CONVERSATION_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.length).toBe(0);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("a form with no open draft", () => {
  it("offers Start a new draft before any pane, then reloads onto the draft", async () => {
    const user = userEvent.setup();
    const start = vi.fn(() => Promise.resolve({ status: "started" as const }));
    render(shell({ startDraft: start }));
    expect(screen.queryByRole("region", { name: "Assistant" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Start a new draft" }));
    expect(start).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(refresh).toHaveBeenCalled();
    });
  });

  it("starts a draft from the version it shows on opening, once (issue #1579)", async () => {
    const start = vi.fn(() => Promise.resolve({ status: "started" as const }));
    render(shell({ startDraft: start, shownVersion: 3 }));
    expect(screen.getByRole("region", { name: "Assistant" })).toBeTruthy();
    expect(screen.getByTestId("qcms-builder-nodraft").textContent).toBe(
      "Starting a new draft from version 3.",
    );
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("Starting a new draft from version 3.");
    await waitFor(() => {
      expect(refresh).toHaveBeenCalled();
    });
    expect(start).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toBe(status);
    expect(status.textContent).toBe("Started a new draft from version 3.");
  });

  it("starts no second draft when a later version is shown on the open page", async () => {
    const start = vi.fn(() => Promise.resolve({ status: "started" as const }));
    const { rerender } = render(shell({ startDraft: start, shownVersion: 3 }));
    await waitFor(() => {
      expect(refresh).toHaveBeenCalled();
    });
    rerender(shell({ startDraft: start, shownVersion: 4 }));
    expect(screen.getByTestId("qcms-builder-nodraft").textContent).toContain(
      "No open draft. Showing version 4.",
    );
    expect(screen.getByRole("button", { name: "Start a new draft" })).toBeTruthy();
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("keeps the version and the button when the start on opening is refused", async () => {
    render(
      shell({
        startDraft: () => Promise.resolve({ status: "error" as const, message: "Refused." }),
        shownVersion: 3,
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("qcms-builder-nodraft").textContent).toContain(
        "Could not start the draft. Refused.",
      );
    });
    expect(screen.getByTestId("qcms-builder-draft-status").textContent).toBe("");
    expect(screen.getByTestId("qcms-builder-nodraft").textContent).toContain(
      "No open draft. Showing version 3.",
    );
    expect(screen.getByTestId("qcms-builder-nodraft").textContent).toContain(
      "Could not start the draft. Refused.",
    );
    expect(screen.getByRole("button", { name: "Start a new draft" })).toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("says why when the draft was not started", async () => {
    const user = userEvent.setup();
    render(
      shell({
        startDraft: () => Promise.resolve({ status: "error" as const, message: "Refused." }),
      }),
    );
    await user.click(screen.getByRole("button", { name: "Start a new draft" }));
    expect(await screen.findByText("Could not start the draft. Refused.")).toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();
  });
});
