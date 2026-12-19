import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AgentTurnRecord, ConversationHandle } from "@/lib/agent/conversation";
import type { AgentStepResult } from "@/lib/agent/plan-state";
import type { ResolvedScreen } from "@/lib/agent/screens";
import type { AgentPlanStep, AgentProposal } from "@/lib/forms/assist-stream";
import { t } from "@/lib/i18n/en";

const runStep = vi.fn<() => Promise<AgentStepResult>>();

vi.mock("./step-actions", () => ({
  RUNNABLE_ACTION_KINDS: [],
  isRunnableKind: () => true,
  runStepAction: (): Promise<AgentStepResult> => runStep(),
}));

vi.mock("@/lib/agent/builder-assist-bridge", () => ({
  builderAssistSnapshot: () => undefined,
  nextDraftSaved: (): Promise<string | undefined> => Promise.resolve(undefined),
  recordDraftSaved: () => undefined,
  useBuilderAssist: () => undefined,
  usePublishBuilderAssist: () => undefined,
}));

vi.mock("@/app/(shell)/assist/titles", () => ({
  readSubjectTitlesAction: (): Promise<Readonly<Record<string, string>>> => Promise.resolve({}),
}));

const { AssistantConversation } = await import("./assistant-conversation");

const SCREEN: ResolvedScreen = { screen: "/forms/[formId]", params: { formId: "frm_quote" } };

function planStep(kind: string, titleKey: string): AgentPlanStep {
  return {
    kind,
    screen: "/forms/[formId]",
    args: { formId: "frm_quote" },
    environment: "test",
    handOff: false,
    local: false,
    card: { titleKey, consequenceKeys: [] },
    resultAllowlist: ["version", "environment"],
  };
}

function proposal(proposalId: string, step: AgentPlanStep): AgentProposal {
  return {
    proposalId,
    token: "tok",
    steps: [step],
    proposedAt: "2026-11-02T10:00:00.000Z",
    expiresAt: "2026-11-02T10:10:00.000Z",
    formId: "frm_quote",
    currentEnvironment: "test",
  };
}

const PUBLISH = proposal("prp_publish", planStep("form.publish", "agent.card.form.publish.title"));
const CLOSE = proposal("prp_close", planStep("form.close", "agent.card.form.close.title"));

function stream(body: string): Response {
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

function textStream(text: string): Response {
  return stream(`event: text\ndata: ${JSON.stringify({ type: "text", delta: text })}\n\n`);
}

function planStream(plan: AgentProposal): Response {
  return stream(`event: plan\ndata: ${JSON.stringify({ type: "plan", proposal: plan })}\n\n`);
}

function refusal(message: string): Response {
  return new Response(JSON.stringify({ error: { message } }), {
    status: 500,
    headers: { "content-type": "application/json" },
  });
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

function mount(): ReturnType<typeof vi.fn<(input: unknown, init?: unknown) => Promise<Response>>> {
  const fetchMock = vi.fn<(input: unknown, init?: unknown) => Promise<Response>>();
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
  return fetchMock;
}

function say(message: string): void {
  const composer = screen.getByTestId("qcms-assistant-composer");
  fireEvent.change(composer, { target: { value: message } });
  fireEvent.keyDown(composer, { key: "Enter" });
}

function rows(): readonly (string | null)[] {
  return [...screen.getByTestId("qcms-assistant-turns").children].map((row) =>
    row.querySelector(".qcms-acard") === null ? row.getAttribute("data-role") : "card",
  );
}

async function idle(): Promise<void> {
  await vi.waitFor(() => {
    expect(screen.queryByTestId("qcms-assistant-streaming")).toBeNull();
    expect(screen.queryByTestId("qcms-assistant-stop")).toBeNull();
  });
}

async function runCard(plan: AgentProposal, ask: string, fetchMock: ReturnType<typeof mount>) {
  fetchMock.mockResolvedValueOnce(planStream(plan));
  say(ask);
  await vi.waitFor(() => {
    expect(screen.getByRole("button", { name: t("agent.card.confirm") })).toBeTruthy();
  });
  fireEvent.click(screen.getByRole("button", { name: t("agent.card.confirm") }));
  await vi.waitFor(() => {
    expect(document.querySelector(".qcms-acard__result")).not.toBeNull();
  });
}

beforeEach(() => {
  runStep.mockReset();
  runStep.mockResolvedValue({ outcome: "done", result: { version: 2, environment: "test" } });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a message the assistant could not answer", () => {
  it("says why at the foot of the panel while it is the last thing that happened", async () => {
    const fetchMock = mount();
    fetchMock.mockResolvedValueOnce(refusal("The assistant is switched off."));

    say("publish it");
    await idle();

    const foot = screen.getByTestId("qcms-assistant-error");
    expect(foot.textContent).toContain("The assistant is switched off.");
    expect(rows()).toEqual(["user"]);
  });

  it("keeps the reason in the list, under the message it left unanswered, once the next one is sent", async () => {
    const fetchMock = mount();
    fetchMock.mockResolvedValueOnce(refusal("The assistant is switched off."));
    say("publish it");
    await idle();
    const reason = screen.getByTestId("qcms-assistant-error").textContent;

    fetchMock.mockResolvedValueOnce(textStream("Here now."));
    say("are you there?");
    await vi.waitFor(() => {
      expect(screen.getByTestId("qcms-assistant-turns").textContent).toContain("Here now.");
    });
    await idle();

    expect(rows()).toEqual(["user", "failed", "user", "assistant"]);
    const failed = screen.getByTestId("qcms-assistant-turns").children[1];
    expect(failed?.querySelector(".qcms-assistant__unanswered")?.textContent).toBe(reason);
    expect(screen.queryByTestId("qcms-assistant-error")).toBeNull();
  });

  it("keeps each reason with its own message when two in a row go unanswered", async () => {
    const fetchMock = mount();
    fetchMock.mockResolvedValueOnce(refusal("First refusal."));
    say("one");
    await idle();
    fetchMock.mockResolvedValueOnce(refusal("Second refusal."));
    say("two");
    await vi.waitFor(() => {
      expect(screen.getByTestId("qcms-assistant-error").textContent).toContain("Second refusal.");
    });
    await idle();

    expect(rows()).toEqual(["user", "failed", "user"]);
    const list = screen.getByTestId("qcms-assistant-turns");
    expect(list.children[1]?.textContent).toContain("First refusal.");
    expect(list.textContent).not.toContain("Second refusal.");
  });

  it("adds no failed row after a message that was answered", async () => {
    const fetchMock = mount();
    fetchMock.mockResolvedValue(textStream("Here now."));
    say("one");
    await vi.waitFor(() => {
      expect(rows()).toEqual(["user", "assistant"]);
    });
    await idle();
    say("two");
    await vi.waitFor(() => {
      expect(rows()).toEqual(["user", "assistant", "user", "assistant"]);
    });
  });
});

describe("the next steps offered once a plan has run", () => {
  it("offers what usually follows the plan that just ran cleanly", async () => {
    const fetchMock = mount();
    await runCard(PUBLISH, "publish it to test", fetchMock);

    const group = await screen.findByRole("group", { name: t("agent.followUp.label") });
    expect([...group.querySelectorAll("button")].map((button) => button.textContent)).toEqual([
      t("agent.followUp.testLink"),
      t("agent.followUp.publishToProduction"),
    ]);
  });

  it("sends a chosen step as the person's own message, and takes the offers away", async () => {
    const fetchMock = mount();
    await runCard(PUBLISH, "publish it to test", fetchMock);
    fetchMock.mockResolvedValueOnce(textStream("On it."));

    fireEvent.click(await screen.findByRole("button", { name: t("agent.followUp.testLink") }));
    await vi.waitFor(() => {
      expect(screen.getByTestId("qcms-assistant-turns").textContent).toContain("On it.");
    });
    await idle();

    const sent = JSON.parse((fetchMock.mock.calls.at(-1)?.[1] as { body: string }).body) as {
      conversation: readonly { role: string; content?: string }[];
    };
    expect(sent.conversation.filter((turn) => turn.role === "user").at(-1)?.content).toBe(
      t("agent.followUp.testLink"),
    );
    expect(rows().slice(-2)).toEqual(["user", "assistant"]);
    expect(screen.queryByTestId("qcms-assistant-followups")).toBeNull();
  });

  it("offers nothing after a plan it has no next step for", async () => {
    const fetchMock = mount();
    await runCard(CLOSE, "close it", fetchMock);
    await idle();

    expect(screen.queryByTestId("qcms-assistant-followups")).toBeNull();
  });

  it("offers nothing after a plan that failed", async () => {
    runStep.mockResolvedValue({ outcome: "failed", message: "The draft has issues." });
    const fetchMock = mount();
    await runCard(PUBLISH, "publish it to test", fetchMock);
    await idle();

    expect(screen.getByText("The draft has issues.")).toBeTruthy();
    expect(screen.queryByTestId("qcms-assistant-followups")).toBeNull();
  });
});

describe("the composer's one button", () => {
  it("is Send, named for a screen reader and disabled until there is something to send", () => {
    mount();
    const send = screen.getByRole("button", { name: t("agent.send") });
    expect(send.closest("[data-testid='qcms-assistant-send']")).not.toBeNull();
    expect(send.textContent).toBe("");
    expect(send.hasAttribute("disabled")).toBe(true);
    fireEvent.change(screen.getByTestId("qcms-assistant-composer"), { target: { value: "hi" } });
    expect(send.hasAttribute("disabled")).toBe(false);
  });

  it("is Stop for as long as a turn is running", async () => {
    const fetchMock = mount();
    const reply = Promise.withResolvers<Response>();
    fetchMock.mockReturnValueOnce(reply.promise);
    say("hello");

    const stop = await screen.findByRole("button", { name: t("agent.stop") });
    expect(stop.getAttribute("data-kind")).toBe("stop");
    expect(screen.queryByRole("button", { name: t("agent.send") })).toBeNull();

    reply.resolve(textStream("Hello."));
    await idle();
    expect(screen.getByRole("button", { name: t("agent.send") })).toBeTruthy();
  });
});
