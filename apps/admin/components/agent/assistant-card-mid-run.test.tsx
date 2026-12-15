import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AgentTurnRecord, ConversationHandle } from "@/lib/agent/conversation";
import type { AgentPlanStep, AgentProposal } from "@/lib/forms/assist-stream";
import type { ResolvedScreen } from "@/lib/agent/screens";
import { t } from "@/lib/i18n/en";

type ActionDouble = (...args: readonly unknown[]) => Promise<unknown>;

const reviewReleaseAction = vi.fn<ActionDouble>();
const confirmPublishAction = vi.fn<ActionDouble>();

vi.mock("@/app/(shell)/forms/actions", () => ({
  confirmPublishAction: (...args: readonly unknown[]): Promise<unknown> =>
    confirmPublishAction(...args),
  reviewReleaseAction: (...args: readonly unknown[]): Promise<unknown> =>
    reviewReleaseAction(...args),
  createFormForCardAction: vi.fn(),
  mintLinksAction: vi.fn(),
  revokeLinkAction: vi.fn(),
  setFormStatusAction: vi.fn(),
  updateSettingsAction: vi.fn(),
}));

vi.mock("@/lib/agent/builder-assist-bridge", () => ({
  builderAssistSnapshot: () => undefined,
  nextDraftSaved: (): Promise<string | undefined> => Promise.resolve(undefined),
  recordDraftSaved: () => undefined,
  useBuilderAssist: () => undefined,
  usePublishBuilderAssist: () => undefined,
}));

const { AssistantConversation } = await import("./assistant-conversation");

const SCREEN: ResolvedScreen = { screen: "/forms", params: {} };

const PUBLISH: AgentPlanStep = {
  kind: "form.publish",
  screen: "/forms/[formId]",
  args: { formId: "frm_quote" },
  environment: "test",
  handOff: false,
  local: false,
  card: { titleKey: "agent.card.form.publish.title", consequenceKeys: [] },
  resultAllowlist: ["version", "environment"],
};

function proposal(proposalId: string): AgentProposal {
  return {
    proposalId,
    token: "tok",
    steps: [PUBLISH],
    proposedAt: "2026-11-02T10:00:00.000Z",
    expiresAt: "2026-11-02T10:10:00.000Z",
    formId: "frm_quote",
    currentEnvironment: "test",
  };
}

function conversationHandle(): ConversationHandle {
  let turns: readonly AgentTurnRecord[] = [];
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

function planStream(plan: AgentProposal): Response {
  return new Response(
    `event: plan\ndata: ${JSON.stringify({ type: "plan", proposal: plan })}\n\n`,
    { status: 200, headers: { "content-type": "text/event-stream" } },
  );
}

function ask(message: string): void {
  const composer = screen.getByTestId("qcms-assistant-composer");
  fireEvent.change(composer, { target: { value: message } });
  fireEvent.keyDown(composer, { key: "Enter" });
}

function cards(): readonly Element[] {
  return [...document.querySelectorAll(".qcms-acard")];
}

beforeEach(() => {
  vi.clearAllMocks();
  reviewReleaseAction.mockResolvedValue({
    ok: true,
    data: {
      source: { kind: "draft", draftRevision: 4 },
      workflowRevision: 2,
      workflowSource: "configured",
      targets: [
        {
          environment: "test",
          currentVersion: null,
          currentSequence: 9,
          closed: false,
          evidence: [],
          blockers: [],
          twoPerson: { applies: false, refusedAsAuthor: false, heldForApproval: false },
          protected: false,
        },
      ],
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a new card arriving while the card before it is still running", () => {
  it("keeps the running card with its own outcome, and leaves the arriving one alone", async () => {
    let finishPublish: (() => void) | undefined;
    confirmPublishAction.mockImplementation(
      () =>
        new Promise((resolve) => {
          finishPublish = () => {
            resolve({ status: "done", version: 1, froze: true });
          };
        }),
    );

    const fetchMock = vi.fn<(input: unknown, init?: unknown) => Promise<Response>>();
    fetchMock.mockResolvedValueOnce(planStream(proposal("prp_publish")));
    fetchMock.mockResolvedValueOnce(planStream(proposal("prp_second")));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <AssistantConversation
        screen={SCREEN}
        environment="test"
        conversation={conversationHandle()}
        builder={undefined}
        composerRef={{ current: null }}
        onWorkingChange={() => undefined}
        onAnnounce={() => undefined}
      />,
    );

    ask("put it on test");
    await vi.waitFor(() => {
      expect(screen.getByRole("button", { name: t("agent.card.confirm") })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: t("agent.card.confirm") }));
    await vi.waitFor(() => {
      expect(confirmPublishAction).toHaveBeenCalled();
    });

    ask("and something else");
    await vi.waitFor(() => {
      expect(cards()).toHaveLength(2);
    });

    const kept = document.querySelector(".qcms-acard[data-kept]");
    expect(kept, "the run in flight stays above the arriving card").not.toBeNull();
    expect(
      document.querySelector(".qcms-acard:not([data-kept]) .qcms-acard__result"),
      "the arriving card reports nothing of the run before it",
    ).toBeNull();

    finishPublish?.();
    await vi.waitFor(() => {
      expect(
        document.querySelector(".qcms-acard[data-kept] .qcms-acard__result")?.textContent,
      ).toBe(t("agent.card.result.done.one", { count: 1 }));
    });
    expect(cards(), "settling writes no third card").toHaveLength(2);
    expect(
      document.querySelector(".qcms-acard:not([data-kept]) .qcms-acard__result"),
      "and still reports nothing on the card that replaced it",
    ).toBeNull();
  });
});
