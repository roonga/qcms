import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { usePublishBuilderAssist } from "@/lib/agent/builder-assist-bridge";
import type { AgentDraftProposal } from "@/lib/forms/assist-stream";
import { acceptedDraft } from "@/lib/forms/assist-diff";
import { ruleSentence, sentenceText } from "@/lib/forms/rule-sentence";
import type { DraftForm, PinnableQuestion } from "@/lib/forms/types";
import { t, tPlural } from "@/lib/i18n/en";
import type { ReadState } from "@/lib/read-state";

import { ApplyDraftDetail } from "./apply-draft-detail";

const CURRENT: DraftForm = {
  formId: "frm_quote",
  defaultLocale: "en",
  title: { en: "Vehicle insurance quote" },
  steps: [
    {
      stepId: "stp_basics",
      title: { en: "Basics" },
      items: [{ questionId: "q_name", version: 1 }],
    },
  ],
  rules: [],
};

function held(questionId: string, label: string): PinnableQuestion {
  const definition = { questionId, type: "shortText" as const, label: { en: label } };
  return {
    questionId,
    slug: questionId,
    label: definition.label,
    type: "shortText",
    versions: [{ version: 1, status: "published", definition }],
  };
}

const LIBRARY: ReadState<readonly PinnableQuestion[]> = {
  ok: true,
  data: [held("q_name", "Full name"), held("q_accident", "Any accidents")],
};

function outline(): readonly { head: string; body: string }[] {
  return [...screen.getByTestId("qcms-acard-diff").querySelectorAll("li")].map((row) => ({
    head: [...(row.querySelector(".qcms-acard__outline-head")?.children ?? [])]
      .map((part) => part.textContent)
      .join(" | "),
    body: row.querySelector(".qcms-acard__outline-body")?.textContent ?? "",
  }));
}

function WithBuilder({
  draft,
  current,
  library,
}: {
  readonly draft: AgentDraftProposal;
  readonly current: DraftForm | undefined;
  readonly library?: ReadState<readonly PinnableQuestion[]>;
}) {
  usePublishBuilderAssist(
    current === undefined
      ? undefined
      : {
          endpoint: "/forms/frm_quote/assist",
          canPropose: true,
          draft: current,
          draftUpdatedAt: undefined,
          ...(library === undefined ? {} : { library }),
          accept: () => Promise.resolve({ saved: true as const }),
        },
  );
  return <ApplyDraftDetail draft={draft} id="card-0" />;
}

const PROPOSED: DraftForm = {
  formId: "frm_quote",
  defaultLocale: "en",
  title: { en: "Vehicle insurance quote" },
  steps: [
    {
      stepId: "stp_basics",
      title: { en: "Basics" },
      items: [{ questionId: "q_name", version: 1 }],
    },
    {
      stepId: "stp_history",
      title: { en: "Driving history" },
      items: [{ questionId: "q_accident", version: 1 }],
    },
  ],
  rules: [],
};

function proposed(overrides: Partial<AgentDraftProposal> = {}): AgentDraftProposal {
  return {
    definition: PROPOSED,
    newQuestions: [],
    issues: [],
    warnings: [],
    ...overrides,
  };
}

describe("the apply-draft step's detail", () => {
  it("outlines each new or changed step with the questions it asks, by label", () => {
    render(<WithBuilder draft={proposed()} current={CURRENT} library={LIBRARY} />);
    expect(outline()).toEqual([{ head: "Driving history | New", body: "Any accidents" }]);
  });

  it("leaves an untouched step out and marks a changed one Changed", () => {
    const definition = {
      ...PROPOSED,
      steps: [{ ...PROPOSED.steps[0], items: PROPOSED.steps.flatMap((step) => step.items) }],
    };
    render(<WithBuilder draft={proposed({ definition })} current={CURRENT} library={LIBRARY} />);
    expect(outline()).toEqual([
      { head: "Basics | Changed", body: "Full name \u00b7 Any accidents" },
    ]);
  });

  it("names a group with the questions inside it, and says so when a step asks nothing", () => {
    const definition = {
      ...PROPOSED,
      steps: [
        {
          stepId: "stp_drivers",
          title: { en: "Drivers" },
          items: [
            {
              groupId: "grp_driver",
              label: { en: "Each driver" },
              instanceLabel: { en: "Driver" },
              count: { source: "fixed", count: 2 },
              items: [{ questionId: "q_name", version: 1 }],
            },
          ],
        },
        { stepId: "stp_blank", title: { en: "Anything else" }, items: [] },
      ],
    };
    render(<WithBuilder draft={proposed({ definition })} current={CURRENT} library={LIBRARY} />);
    expect(outline()).toEqual([
      { head: "Drivers | New", body: "Each driver: Full name" },
      { head: "Anything else | New", body: t("forms.assist.diffStepEmpty") },
    ]);
  });

  it("reads a rule as its sentence rather than as its id", () => {
    const definition = {
      ...PROPOSED,
      rules: [
        {
          ruleId: "rul_history",
          when: { op: "answered", questionId: "q_name" },
          show: ["stp_history"],
        },
      ],
    };
    render(<WithBuilder draft={proposed({ definition })} current={CURRENT} library={LIBRARY} />);
    const after = acceptedDraft(CURRENT, definition);
    const sentence = sentenceText(ruleSentence(after.rules[0] as never, LIBRARY, after));
    expect(sentence).not.toBe("");
    expect(outline().at(-1)).toEqual({
      head: `${t("forms.assist.kind.rule")} | New`,
      body: sentence,
    });
    expect(screen.getByTestId("qcms-acard-diff").textContent).not.toContain("rul_history");
  });

  it("says a label is not known rather than showing an id, when no library was read", () => {
    render(<WithBuilder draft={proposed()} current={CURRENT} />);
    expect(outline()).toEqual([
      { head: "Driving history | New", body: t("forms.step.labelUnknown") },
    ]);
  });

  it("says so when the draft changes nothing, rather than showing an empty list", () => {
    render(
      <WithBuilder
        draft={proposed({ definition: { ...CURRENT } as unknown as Record<string, unknown> })}
        current={CURRENT}
      />,
    );
    expect(screen.getByText(t("forms.assist.diffEmpty"))).toBeTruthy();
  });

  it("reads a clean verdict as a sentence, not as an empty issue list", () => {
    render(<WithBuilder draft={proposed()} current={CURRENT} />);
    expect(screen.getByText(t("forms.assist.validationClean"))).toBeTruthy();
    expect(screen.queryByTestId("qcms-acard-warnings")).toBeNull();
  });

  it("keeps the two advisory lists apart, each with its own count", () => {
    render(
      <WithBuilder
        draft={proposed({
          issues: [{ code: "DANGLING_STEP_REF", message: "No such step." }],
          warnings: [{ code: "MULTICHOICE_SAME_STEP_TARGET", message: "Reveals on its own step." }],
        })}
        current={CURRENT}
      />,
    );
    expect(screen.queryByText(t("forms.assist.validationClean"))).toBeNull();
    expect(
      screen.getByText(tPlural("forms.validation.countOne", "forms.validation.count", 1)),
    ).toBeTruthy();
    const warnings = screen.getByTestId("qcms-acard-warnings");
    expect(warnings.textContent).toContain(t("forms.warning.heading"));
    expect(warnings.textContent).toContain(
      tPlural("forms.warning.countOne", "forms.warning.count", 1),
    );
  });

  it("explains a pin on a question the draft itself invents", () => {
    const definition = {
      formId: "frm_quote",
      defaultLocale: "en",
      title: { en: "Vehicle insurance quote" },
      steps: [
        {
          stepId: "stp_new",
          title: { en: "About you" },
          items: [{ questionId: "q_preferred_name", version: 1 }],
        },
      ],
      rules: [],
    };
    render(
      <WithBuilder
        draft={proposed({
          definition,
          newQuestions: [
            { questionId: "q_preferred_name", type: "shortText", label: { en: "Preferred name" } },
          ],
          issues: [
            {
              code: "DANGLING_QUESTION_REF",
              message: "Pin a question that exists.",
              path: { step: "stp_new", question: "q_preferred_name" },
            },
          ],
        })}
        current={CURRENT}
      />,
    );
    expect(
      screen.getByText(t("forms.assist.newQuestionPending", { question: "Preferred name" })),
    ).toBeTruthy();
    expect(outline()).toEqual([{ head: "About you | New", body: "Preferred name" }]);
    expect(screen.queryByTestId("qcms-acard-new-questions")).toBeNull();
  });

  it("says once what to publish first when several questions are not published yet", () => {
    const pin = (question: string) => ({
      code: "UNPUBLISHED_QUESTION_PIN",
      message: "Publish the question first.",
      path: { step: "stp_new", question },
    });
    render(
      <WithBuilder
        draft={proposed({
          definition: {
            ...PROPOSED,
            steps: [
              {
                stepId: "stp_new",
                title: { en: "About you" },
                items: [
                  { questionId: "q_preferred_name", version: 1 },
                  { questionId: "q_accident", version: 1 },
                ],
              },
            ],
          },
          newQuestions: [
            { questionId: "q_preferred_name", type: "shortText", label: { en: "Preferred name" } },
          ],
          issues: [
            pin("q_preferred_name"),
            pin("q_accident"),
            { code: "DANGLING_STEP_REF", message: "No such step." },
          ],
        })}
        current={CURRENT}
        library={LIBRARY}
      />,
    );
    const note = screen.getByTestId("qcms-acard-new-questions");
    expect(note.textContent).toBe(
      `${t("forms.assist.beforePublish")} ${t("forms.assist.newQuestionsGroup.other", { count: 2 })} Any accidents`,
    );
    const issues = screen.getByTestId("qcms-acard-issues");
    expect(issues.getAttribute("data-clean")).toBe("false");
    expect(issues.querySelectorAll(".qcms-acard__advisory > li")).toHaveLength(1);
    expect(issues.textContent).toContain(
      tPlural("forms.validation.countOne", "forms.validation.count", 1),
    );
  });

  it("names one question in the singular when two issues are about it", () => {
    const pin = (question: string) => ({
      code: "UNPUBLISHED_QUESTION_PIN",
      message: "Publish the question first.",
      path: { step: "stp_new", question },
    });
    render(
      <WithBuilder
        draft={proposed({
          definition: {
            ...PROPOSED,
            steps: [
              {
                stepId: "stp_new",
                title: { en: "About you" },
                items: [
                  { questionId: "q_preferred_name", version: 1 },
                  { questionId: "q_accident", version: 1 },
                ],
              },
            ],
          },
          newQuestions: [
            { questionId: "q_preferred_name", type: "shortText", label: { en: "Preferred name" } },
          ],
          issues: [
            pin("q_accident"),
            { ...pin("q_accident"), message: "Publish it before the form." },
            { code: "DANGLING_STEP_REF", message: "No such step." },
          ],
        })}
        current={CURRENT}
        library={LIBRARY}
      />,
    );
    const note = screen.getByTestId("qcms-acard-new-questions");
    expect(note.textContent).toBe(
      `${t("forms.assist.beforePublish")} ${t("forms.assist.newQuestionsGroup.one")} Any accidents`,
    );
    const issues = screen.getByTestId("qcms-acard-issues");
    expect(issues.getAttribute("data-clean")).toBe("false");
    expect(issues.querySelectorAll(".qcms-acard__advisory > li")).toHaveLength(1);
    expect(issues.textContent).toContain(
      tPlural("forms.validation.countOne", "forms.validation.count", 1),
    );
  });

  it("still shows both lists with no builder mounted, and no diff it cannot compute", () => {
    render(
      <WithBuilder
        draft={proposed({ warnings: [{ code: "MULTICHOICE_SAME_STEP_TARGET", message: "Hmm." }] })}
        current={undefined}
      />,
    );
    expect(screen.queryByTestId("qcms-acard-diff")).toBeNull();
    expect(screen.getByTestId("qcms-acard-warnings")).toBeTruthy();
  });
});
