import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AgentTurnRecord, ConversationHandle } from "@/lib/agent/conversation";
import type { ResolvedScreen } from "@/lib/agent/screens";
import { t } from "@/lib/i18n/en";

import { AssistantConversation } from "./assistant-conversation";

/* The quote on a card belongs to the turn that proposed it. A later turn is about something
   else, so its prose must not take the card's place. */

const SCREEN: ResolvedScreen = { screen: "/forms", params: {} };

const WHY = "Three of these questions are new, so they have to be published first.";
const LATER = "The card is still waiting, so nothing has run yet.";

const PLAN = {
  proposalId: "prp_one",
  token: "tok",
  steps: [
    {
      kind: "link.mint",
      screen: "/operations/forms/[formId]/links",
      args: { formId: "frm_quote", count: 1, expiresAt: "2026-11-30T23:59:59.000Z" },
      environment: "test",
      local: false,
      handOff: false,
      card: { titleKey: "agent.card.link.mint.title", consequenceKeys: [] },
      resultAllowlist: ["count", "environment"],
    },
  ],
  proposedAt: "2026-11-02T10:00:00.000Z",
  expiresAt: "2026-11-02T10:10:00.000Z",
  formId: "frm_quote",
  currentEnvironment: "test",
};

function frame(event: string, data: Record<string, unknown>): string {
  return `event: ${event}\ndata: ${JSON.stringify({ type: event, ...data })}\n\n`;
}

/** A turn that reads something, then says why it proposes the card: the reply is more than the reason. */
function proposing(why: string, proposal: Record<string, unknown>): string {
  return (
    frame("text", { delta: "I read the form first." }) +
    frame("status", { phase: "tool", tool: "read_form", step: 1 }) +
    frame("tool-outcome", { step: 1, outcome: "done" }) +
    frame("text", { delta: why }) +
    frame("plan", { proposal })
  );
}

function stream(body: string): Response {
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

let turns: readonly AgentTurnRecord[] = [];

function handle(): ConversationHandle {
  turns = [];
  return {
    id: "cnv_1",
    visitId: "vis_1",
    subject: "Quote",
    turns,
    dropped: 0,
    current: () => turns,
    append: (next) => {
      turns = [...turns, ...next];
    },
    restart: () => undefined,
    carryTo: () => undefined,
  };
}

function say(message: string): void {
  const composer = screen.getByTestId("qcms-assistant-composer");
  fireEvent.change(composer, { target: { value: message } });
  fireEvent.keyDown(composer, { key: "Enter" });
}

function quoted(): string | undefined {
  return document.querySelector(".qcms-acard__reason q")?.textContent ?? undefined;
}

/** The card's own quote, read from the review dialog: the card itself leaves it to the reply. */
async function reviewed(): Promise<string | undefined> {
  const open = screen.getAllByTestId("qcms-acard-open").at(-1);
  if (open === undefined) throw new Error("no card to review");
  fireEvent.click(open);
  const dialog = await screen.findByRole("dialog");
  const text = dialog.querySelector(".qcms-acard__reason q")?.textContent ?? undefined;
  fireEvent.keyDown(dialog, { key: "Escape" });
  await vi.waitFor(() => {
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  return text;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the reason a card quotes", () => {
  function mount(bodies: readonly string[]): void {
    let at = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        const body = bodies[at] ?? "";
        at += 1;
        return Promise.resolve(stream(body));
      }),
    );
    render(
      <AssistantConversation
        screen={SCREEN}
        environment="test"
        conversation={handle()}
        builder={undefined}
        composerRef={{ current: null }}
        onWorkingChange={() => undefined}
        onAnnounce={() => undefined}
      />,
    );
  }

  it("leaves the reason to the reply above the card, and quotes it in the review", async () => {
    mount([proposing(WHY, PLAN)]);
    say("give me a link");
    await vi.waitFor(() => {
      expect(screen.getAllByRole("button", { name: t("agent.card.confirm") }).length).toBe(1);
    });
    expect(screen.getByTestId("qcms-assistant-turns").textContent).toContain(WHY);
    expect(quoted()).toBeUndefined();
    expect(await reviewed()).toBe(WHY);
  });

  it("keeps that sentence when a later turn proposes no card of its own", async () => {
    mount([proposing(WHY, PLAN), frame("text", { delta: LATER })]);
    say("give me a link");
    await vi.waitFor(() => {
      expect(screen.getAllByRole("button", { name: t("agent.card.confirm") }).length).toBe(1);
    });

    say("did that go through?");
    await vi.waitFor(() => {
      expect(screen.getByTestId("qcms-assistant-turns").textContent).toContain(LATER);
    });

    // The card is the same card, so it still says why it is there.
    expect(screen.getAllByRole("button", { name: t("agent.card.confirm") }).length).toBe(1);
    expect(await reviewed()).toBe(WHY);
  });

  it("takes the new turn's sentence when that turn does propose a card", async () => {
    const second = { ...PLAN, proposalId: "prp_two" };
    mount([proposing(WHY, PLAN), proposing(LATER, second)]);
    say("give me a link");
    await vi.waitFor(() => {
      expect(screen.getAllByRole("button", { name: t("agent.card.confirm") }).length).toBe(1);
    });
    expect(await reviewed()).toBe(WHY);

    say("make it two");
    await vi.waitFor(() => {
      expect(screen.getByTestId("qcms-assistant-turns").textContent).toContain(LATER);
    });
    await vi.waitFor(async () => {
      expect(await reviewed()).toBe(LATER);
    });
  });

  it("quotes nothing when the reply is the reason, word for word", async () => {
    mount([frame("text", { delta: WHY }) + frame("plan", { proposal: PLAN })]);
    say("give me a link");
    await vi.waitFor(() => {
      expect(screen.getAllByRole("button", { name: t("agent.card.confirm") }).length).toBe(1);
    });
    expect(screen.getByTestId("qcms-assistant-turns").textContent).toContain(WHY);
    expect(quoted()).toBeUndefined();
  });
});
