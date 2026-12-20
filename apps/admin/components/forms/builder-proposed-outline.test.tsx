import { act, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { AgentProposal } from "../../lib/forms/assist-stream.ts";
import { proposedFormOutline } from "../../lib/agent/proposed-form.ts";
import { publishProposedForm } from "../../lib/agent/proposed-form-store.ts";

import { ProposedOutline } from "./builder-proposed-outline.tsx";

function createPlan(): AgentProposal {
  return {
    proposalId: "prp_new",
    steps: [
      { kind: "form.create", args: { slug: "intake" } },
      {
        kind: "form.saveDraft",
        args: {},
        draft: {
          definition: {
            title: { en: "Volunteer intake" },
            steps: [
              {
                stepId: "stp_you",
                title: { en: "About you" },
                items: [
                  { questionId: "q_name", version: 1 },
                  { questionId: "q_email", version: 4 },
                ],
              },
            ],
          },
          newQuestions: [
            { questionId: "q_name", type: "shortText", label: { en: "Your name" }, required: true },
          ],
        },
      },
    ],
  } as unknown as AgentProposal;
}

afterEach(() => {
  act(() => {
    publishProposedForm(undefined);
  });
});

describe("the new form's preview while its create card waits", () => {
  it("reads the plan's own draft: title, steps, and which questions the plan makes", () => {
    const outline = proposedFormOutline(createPlan(), new Map([["q_email", "Email"]]));
    expect(outline).toEqual({
      proposalId: "prp_new",
      title: "Volunteer intake",
      steps: [
        {
          stepId: "stp_you",
          title: "About you",
          items: [
            {
              kind: "question",
              questionId: "q_name",
              label: "Your name",
              type: "shortText",
              required: true,
              proposed: true,
            },
            {
              kind: "question",
              questionId: "q_email",
              label: "Email",
              required: false,
              proposed: false,
            },
          ],
        },
      ],
    });
  });

  it("is no outline for a plan that creates no form", () => {
    const plan = createPlan();
    expect(proposedFormOutline({ ...plan, steps: plan.steps.slice(1) })).toBeUndefined();
  });

  it("shows the outline in the preview pane, and the pane's own sentence once the card is gone", () => {
    render(<ProposedOutline fallback={<p>Nothing yet</p>} />);
    expect(screen.getByText("Nothing yet")).toBeTruthy();

    act(() => {
      publishProposedForm(proposedFormOutline(createPlan()));
    });
    const outline = within(screen.getByTestId("qcms-builder-proposed-outline"));
    expect(outline.getByRole("heading", { name: "Volunteer intake" })).toBeTruthy();
    expect(outline.getByText("Your name")).toBeTruthy();

    act(() => {
      publishProposedForm(undefined);
    });
    expect(screen.queryByTestId("qcms-builder-proposed-outline")).toBeNull();
    expect(screen.getByText("Nothing yet")).toBeTruthy();
  });
});
