import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AgentTurnRecord, ConversationHandle } from "@/lib/agent/conversation";
import type { AgentProposal } from "@/lib/forms/assist-stream";
import type { ResolvedScreen } from "@/lib/agent/screens";
import { t } from "@/lib/i18n/en";

vi.mock("@/lib/agent/builder-assist-bridge", () => ({
  builderAssistSnapshot: () => undefined,
  nextDraftSaved: (): Promise<string | undefined> => Promise.resolve(undefined),
  recordDraftSaved: () => undefined,
  useBuilderAssist: () => undefined,
  usePublishBuilderAssist: () => undefined,
}));

const { AssistantConversation } = await import("./assistant-conversation");

const SCREEN: ResolvedScreen = { screen: "/forms", params: {} };

const PROPOSAL: AgentProposal = {
  proposalId: "prp_publish",
  token: "tok",
  steps: [
    {
      kind: "form.publish",
      screen: "/forms/[formId]",
      args: { formId: "frm_quote" },
      environment: "test",
      handOff: false,
      local: false,
      card: { titleKey: "agent.card.form.publish.title", consequenceKeys: [] },
      resultAllowlist: ["version", "environment"],
    },
  ],
  proposedAt: "2026-11-02T10:00:00.000Z",
  expiresAt: "2026-11-02T10:10:00.000Z",
  formId: "frm_quote",
  currentEnvironment: "test",
};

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

function stream(body: string): Response {
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

function textStream(text: string): Response {
  return stream(`event: text\ndata: ${JSON.stringify({ type: "text", delta: text })}\n\n`);
}

function planStream(): Response {
  return stream(`event: plan\ndata: ${JSON.stringify({ type: "plan", proposal: PROPOSAL })}\n\n`);
}

function say(message: string): void {
  const composer = screen.getByTestId("qcms-assistant-composer");
  fireEvent.change(composer, { target: { value: message } });
  fireEvent.keyDown(composer, { key: "Enter" });
}

const LIST_HEIGHT = 900;
const VIEW_HEIGHT = 300;

/* jsdom lays nothing out, so the list is given the heights a tall conversation would have. */
function mount(fetchMock: ReturnType<typeof vi.fn>): HTMLElement {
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
  const list = screen.getByTestId("qcms-assistant-turns");
  Object.defineProperty(list, "scrollHeight", { configurable: true, value: LIST_HEIGHT });
  Object.defineProperty(list, "clientHeight", { configurable: true, value: VIEW_HEIGHT });
  return list;
}

function scrollTo(list: HTMLElement, top: number): void {
  list.scrollTop = top;
  fireEvent.scroll(list);
}

async function answered(text: string): Promise<void> {
  await vi.waitFor(() => {
    expect(screen.queryByTestId("qcms-assistant-streaming")).toBeNull();
    expect(screen.getByTestId("qcms-assistant-turns").textContent).toContain(text);
  });
}

function fetchDouble(): ReturnType<
  typeof vi.fn<(input: unknown, init?: unknown) => Promise<Response>>
> {
  return vi.fn<(input: unknown, init?: unknown) => Promise<Response>>();
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("where the assistant panel leaves the reader", () => {
  it("holds the reader at the foot as each reply lands", async () => {
    const fetchMock = fetchDouble();
    fetchMock.mockResolvedValue(textStream("Nothing needs changing."));
    const list = mount(fetchMock);

    say("anything to do?");
    await answered("Nothing needs changing.");

    expect(list.scrollTop).toBe(LIST_HEIGHT);
    expect(screen.queryByTestId("qcms-assistant-jump")).toBeNull();
  });

  it("offers the way back to the newest message only while the reader is away from it", async () => {
    const fetchMock = fetchDouble();
    fetchMock.mockResolvedValue(textStream("Nothing needs changing."));
    const list = mount(fetchMock);
    say("anything to do?");
    await answered("Nothing needs changing.");

    scrollTo(list, 120);
    const jump = screen.getByRole("button", { name: t("agent.jumpToNewest") });
    expect(jump.getAttribute("data-testid")).toBe("qcms-assistant-jump");

    scrollTo(list, LIST_HEIGHT - VIEW_HEIGHT - 8);
    expect(screen.queryByTestId("qcms-assistant-jump")).toBeNull();
  });

  it("goes back to the newest message from the button, and takes the button away", async () => {
    const fetchMock = fetchDouble();
    fetchMock.mockResolvedValue(textStream("Nothing needs changing."));
    const list = mount(fetchMock);
    say("anything to do?");
    await answered("Nothing needs changing.");
    scrollTo(list, 120);

    fireEvent.click(screen.getByTestId("qcms-assistant-jump"));

    expect(list.scrollTop).toBe(LIST_HEIGHT);
    expect(screen.queryByTestId("qcms-assistant-jump")).toBeNull();
  });

  it("follows the newest again once the reader asks for something", async () => {
    const fetchMock = fetchDouble();
    fetchMock.mockResolvedValueOnce(textStream("Nothing needs changing."));
    fetchMock.mockResolvedValue(textStream("Still nothing."));
    const list = mount(fetchMock);
    say("anything to do?");
    await answered("Nothing needs changing.");
    scrollTo(list, 120);

    say("and now?");
    await answered("Still nothing.");

    expect(list.scrollTop).toBe(LIST_HEIGHT);
  });
});

describe("where a card sits in the conversation", () => {
  it("keeps the place it was proposed in, above whatever is said next", async () => {
    const fetchMock = fetchDouble();
    fetchMock.mockResolvedValueOnce(planStream());
    fetchMock.mockResolvedValue(textStream("Nothing needs changing."));
    const list = mount(fetchMock);

    say("put it on test");
    await vi.waitFor(() => {
      expect(screen.getByRole("button", { name: t("agent.card.confirm") })).toBeTruthy();
    });
    say("anything else?");
    await answered("Nothing needs changing.");

    const rows = [...list.children].map((row) =>
      row.querySelector(".qcms-acard") === null ? row.getAttribute("data-role") : "card",
    );
    expect(rows).toEqual(["user", "card", "user", "assistant"]);
    expect(list.lastElementChild?.textContent).toContain("Nothing needs changing.");
    expect(list.querySelectorAll(".qcms-acard")).toHaveLength(1);
  });
});
