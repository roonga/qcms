import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import type { DraftForm } from "@/lib/forms/types";
import { t } from "@/lib/i18n/en";

import { RulesEditor } from "./rules-editor.tsx";

const DRAFT: DraftForm = {
  formId: "frm_life",
  defaultLocale: "en",
  title: { en: "Life cover" },
  steps: [
    {
      stepId: "stp_about",
      title: { en: "About you" },
      items: [
        { questionId: "q_age", version: 1 },
        { questionId: "q_smoker", version: 1 },
      ],
    },
  ],
  rules: [
    { ruleId: "rul_one", when: { op: "answered", questionId: "q_age" }, show: ["q_smoker"] },
    { ruleId: "rul_two", when: { op: "answered", questionId: "q_smoker" }, show: ["q_age"] },
  ],
};

function Harness({ initial }: { readonly initial: DraftForm }) {
  const [draft, setDraft] = useState(initial);
  return (
    <RulesEditor
      draft={draft}
      library={{ ok: true, data: [] }}
      issues={[]}
      previewCondition={() => Promise.resolve({ status: "idle" } as never)}
      onChange={setDraft}
    />
  );
}

function rows(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>("tr[data-rule-id]")];
}

describe("removing a rule", () => {
  it("asks first, naming the rule, and Cancel keeps it", async () => {
    const user = userEvent.setup();
    render(<Harness initial={DRAFT} />);
    const first = rows()[0] as HTMLElement;
    const remove = within(first).getByRole("button", { name: /^Remove rule: /u });
    const named = (remove.textContent ?? "").replace(/^Remove rule: /u, "").replace(/Remove$/u, "");
    await user.click(remove);

    const dialog = await screen.findByRole("alertdialog");
    expect(
      within(dialog).getByRole("heading", {
        name: t("forms.rules.confirmRemoveTitle", { rule: named }),
      }),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: t("forms.action.cancel") }));
    expect(rows()).toHaveLength(2);
  });

  it("removes on confirm and moves focus to the next row, then to Add when none remain", async () => {
    const user = userEvent.setup();
    render(<Harness initial={DRAFT} />);

    await user.click(
      within(rows()[0] as HTMLElement).getByRole("button", { name: /^Remove rule/u }),
    );
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: t("forms.rules.confirmRemove"),
      }),
    );
    expect(rows().map((row) => row.dataset["ruleId"])).toEqual(["rul_two"]);
    expect(document.activeElement).toBe(rows()[0]);

    await user.click(
      within(rows()[0] as HTMLElement).getByRole("button", { name: /^Remove rule/u }),
    );
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: t("forms.rules.confirmRemove"),
      }),
    );
    expect(rows()).toHaveLength(0);
    expect(screen.getByTestId("qcms-rules-empty").textContent).toContain(
      t("forms.rules.emptyTitle"),
    );
    expect(document.activeElement).toBe(screen.getByRole("button", { name: t("forms.rules.add") }));
  });
});
