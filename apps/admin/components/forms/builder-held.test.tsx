import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { HeldCardState } from "@/lib/forms/builder-state";
import { heldStorageKey, serializeHeld, type HeldState } from "@/lib/agent/held-proposal";
import { currentHeld, publishHeld } from "@/lib/agent/held-store";
import type { DraftForm } from "@/lib/forms/types";

import { HeldProposalCard, HeldProvider, useHeldController } from "./builder-held";

const push = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => "/forms/frm_a/build",
  useRouter: () => ({ push, refresh: vi.fn() }),
}));

const DRAFT: DraftForm = {
  formId: "frm_a",
  defaultLocale: "en",
  title: { en: "Quote" },
  steps: [{ stepId: "stp_a", title: { en: "A" }, items: [] }],
  rules: [],
};

function held(steps: number): HeldState {
  const all = Array.from({ length: steps }, (_, n) => ({
    n,
    kind: "question.create" as const,
    args: {
      slug: `q${String(n)}`,
      definition: {
        questionId: `q_${String(n)}`,
        type: "shortText",
        label: { en: `Q ${String(n)}` },
      },
    },
    placement: { stepId: n === 2 ? "stp_gone" : "stp_a" },
  }));
  return {
    formId: "frm_a",
    proposal: { holdId: "hld_abcdefgh", token: "body.mac", steps: all },
    targets: all.map((step) => ({
      n: step.n,
      kind: step.kind,
      questionId: `q_${String(step.n)}`,
      version: 1,
    })),
  };
}

function Publish() {
  const controller = useHeldController();
  return (
    <button type="button" onClick={() => controller?.publish()}>
      open publish
    </button>
  );
}

function renderHeld(card?: (proposed: unknown) => Promise<HeldCardState>) {
  return render(
    <HeldProvider
      formId="frm_a"
      userId="usr_a"
      draft={DRAFT}
      card={card}
      builderPath="/forms/frm_a/build"
      publishHref="/forms/frm_a/publish"
      onShowAssistant={() => undefined}
    >
      <ol>
        <HeldProposalCard draft={DRAFT} />
      </ol>
      <Publish />
    </HeldProvider>,
  );
}

function disabled(button: HTMLElement): boolean {
  return button.hasAttribute("disabled") || button.getAttribute("aria-disabled") === "true";
}

beforeEach(() => {
  window.sessionStorage.clear();
  push.mockReset();
});

afterEach(() => {
  cleanup();
  publishHeld(undefined);
});

describe("the held proposal's card", () => {
  it("restores a held proposal from tab storage, read once on first mount, as one card", () => {
    window.sessionStorage.setItem(
      heldStorageKey("usr_a", "frm_a"),
      serializeHeld(held(2), "usr_a"),
    );
    renderHeld(() => Promise.resolve({ status: "error", code: "X", message: "no" }));
    const card = screen.getByTestId("qcms-builder-held");
    expect(
      within(card).getByRole("heading", {
        name: "Add 2 questions to the question library and place them in step A",
      }).isConnected,
    ).toBe(true);
    expect(disabled(within(card).getByRole("button", { name: "Confirm" }))).toBe(false);
    expect(screen.getAllByTestId("qcms-builder-held-row")).toHaveLength(2);
  });

  it("names a draft rewrite by what it changes: made optional, else a changed question", () => {
    const rewrite = (n: number, label: string) => ({
      n,
      kind: "question.saveDraft" as const,
      args: {
        questionId: `q_${String(n)}`,
        version: 1,
        definition: { questionId: `q_${String(n)}`, type: "date", label: { en: label } },
      },
    });
    act(() => {
      publishHeld({
        formId: "frm_a",
        proposal: {
          holdId: "hld_abcdefgh",
          token: "body.mac",
          steps: [rewrite(0, "Date of birth"), rewrite(1, "Email")],
        },
        targets: [
          { n: 0, kind: "question.saveDraft", questionId: "q_0", version: 1, change: "optional" },
          { n: 1, kind: "question.saveDraft", questionId: "q_1", version: 1 },
        ],
      });
    });
    renderHeld();
    const [first, second] = screen.getAllByTestId("qcms-builder-held-row");
    expect(first?.textContent).toContain("Made optional");
    expect(first?.textContent).not.toContain("Changed");
    expect(second?.textContent).toContain("Changed question");
  });

  it("shows nothing while nothing is proposed", () => {
    renderHeld();
    expect(screen.queryByTestId("qcms-builder-held")).toBeNull();
  });

  it("turns Confirm off while a question's step is gone, and Discard takes that one away", async () => {
    act(() => {
      publishHeld(held(3));
    });
    renderHeld(() => Promise.resolve({ status: "error", code: "X", message: "no" }));
    const card = screen.getByTestId("qcms-builder-held");
    expect(disabled(within(card).getByRole("button", { name: "Confirm" }))).toBe(true);
    expect(screen.getByText("Its step is gone").isConnected).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Discard, Discard Q 2" }));
    expect(currentHeld()?.proposal.steps.map((step) => step.n)).toEqual([0, 1]);
    expect(
      disabled(
        within(screen.getByTestId("qcms-builder-held")).getByRole("button", { name: "Confirm" }),
      ),
    ).toBe(false);
  });

  it("marks the hold refused when the API refuses its token, leaving Discard all", async () => {
    act(() => {
      publishHeld(held(1));
    });
    renderHeld(() =>
      Promise.resolve({ status: "error", code: "AGENT_HOLD_EXPIRED", message: "expired" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect((await screen.findByText(/can no longer be saved/u)).isConnected).toBe(true);
    expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Discard all" }));
    expect(currentHeld()).toBeUndefined();
  });

  it("keeps the hold and shows the reason when a check fails that may pass later", async () => {
    act(() => {
      publishHeld(held(1));
    });
    renderHeld(() =>
      Promise.resolve({ status: "error", code: "HELD_PROPOSAL_REFUSED", message: "id taken" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect((await screen.findByRole("alert")).textContent).toContain("id taken");
    expect(currentHeld()?.refused).toBeUndefined();
  });

  it("discards the whole proposal on Cancel", async () => {
    act(() => {
      publishHeld(held(2));
    });
    renderHeld(() => Promise.resolve({ status: "error", code: "X", message: "no" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(currentHeld()).toBeUndefined();
    expect(screen.queryByTestId("qcms-builder-held")).toBeNull();
  });
});

describe("the publish question", () => {
  it("goes straight to the publish screen with nothing proposed", async () => {
    renderHeld();
    await userEvent.click(screen.getByRole("button", { name: "open publish" }));
    expect(push).toHaveBeenCalledWith("/forms/frm_a/publish");
  });

  it("asks first with questions proposed, and Discard all goes on to publish", async () => {
    act(() => {
      publishHeld(held(1));
    });
    renderHeld(() => Promise.resolve({ status: "error", code: "X", message: "no" }));
    await userEvent.click(screen.getByRole("button", { name: "open publish" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("Save the proposed questions first?");
    expect(push).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Discard all" }));
    expect(currentHeld()).toBeUndefined();
    expect(push).toHaveBeenCalledWith("/forms/frm_a/publish");
  });

  it("asks before a link out, and Keep for later leaves the proposal held", async () => {
    act(() => {
      publishHeld(held(1));
    });
    renderHeld(() => Promise.resolve({ status: "error", code: "X", message: "no" }));
    const link = document.createElement("a");
    link.href = "/forms/frm_a";
    link.textContent = "Edit by hand";
    document.body.append(link);
    await userEvent.click(link);
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("Leave with proposed questions?");
    await userEvent.click(within(dialog).getByRole("button", { name: "Keep in this tab" }));
    expect(push).toHaveBeenCalledWith("/forms/frm_a");
    expect(currentHeld()?.proposal.steps).toHaveLength(1);
    link.remove();
  });
});
