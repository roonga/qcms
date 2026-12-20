import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { assistantMarks, PublishChanges } from "./publish-changes.tsx";
import type { DraftForm } from "../../lib/forms/types.ts";
import { t } from "../../lib/i18n/en.ts";

const BASE: DraftForm = {
  formId: "frm_intake",
  defaultLocale: "en",
  title: { en: "Intake" },
  steps: [{ stepId: "stp_about", title: { en: "About you" }, items: [] }],
  rules: [],
};

const DRAFT: DraftForm = {
  ...BASE,
  steps: [
    { stepId: "stp_about", title: { en: "About you, again" }, items: [] },
    { stepId: "stp_vehicle", title: { en: "Your vehicle" }, items: [] },
  ],
};

function rowFor(text: string): HTMLElement {
  const row = screen.getByText(text, { exact: false }).closest("li");
  if (row === null) throw new Error(`no row for ${text}`);
  return row;
}

describe("assistantMarks", () => {
  const ROWS = [{ kind: "step", id: "stp_vehicle" }] as const;

  it("marks a step whose ids match a row shown and does not list it", () => {
    const { marked, unmarked } = assistantMarks(
      [{ kind: "draft.step", revision: 1, touched: [{ kind: "step", id: "stp_vehicle" }] }],
      ROWS,
    );
    expect([...marked]).toEqual(["step:stp_vehicle"]);
    expect(unmarked).toEqual([]);
  });

  it("lists an edit and its Undo whose element nets to no row", () => {
    const edit = {
      kind: "draft.copy",
      revision: 1,
      touched: [{ kind: "step", id: "stp_about" }],
    } as const;
    const undo = {
      kind: "draft.undo",
      revision: 2,
      touched: [{ kind: "step", id: "stp_about" }],
    } as const;
    const { marked, unmarked } = assistantMarks([edit, undo], ROWS);
    expect(marked.size).toBe(0);
    expect(unmarked).toEqual([edit, undo]);
  });

  it("marks the matching steps and lists the rest, ids or none", () => {
    const appearance = { kind: "draft.appearance", revision: 2, touched: [] };
    const legacy = { kind: "draft.copy", revision: 3, touched: null };
    const undone = {
      kind: "draft.undo",
      revision: 4,
      touched: [{ kind: "rule", id: "rul_gone" }],
    } as const;
    const { marked, unmarked } = assistantMarks(
      [
        {
          kind: "draft.step",
          revision: 1,
          touched: [
            { kind: "step", id: "stp_vehicle" },
            { kind: "rule", id: "rul_gone" },
          ],
        },
        appearance,
        legacy,
        undone,
      ],
      ROWS,
    );
    expect([...marked]).toEqual(["step:stp_vehicle"]);
    expect(unmarked).toEqual([appearance, legacy, undone]);
  });
});

describe("PublishChanges", () => {
  it("marks the rows the assistant touched and no others, with no separate step list", () => {
    render(
      <PublishChanges
        read={{
          status: "read",
          base: BASE,
          draft: DRAFT,
          steps: [
            { kind: "draft.step", revision: 1, touched: [{ kind: "step", id: "stp_vehicle" }] },
          ],
        }}
      />,
    );
    const added = rowFor("Your vehicle");
    expect(added.dataset["assistant"]).toBe("true");
    expect(within(added).getByText(t("forms.publish.changes.mark"))).toBeTruthy();
    const edited = rowFor("About you, again");
    expect(edited.dataset["assistant"]).toBeUndefined();
    expect(screen.getAllByTestId("qcms-publish-assistant-mark")).toHaveLength(1);
    expect(screen.getByText(t("forms.publish.changes.markNote"))).toBeTruthy();
    expect(screen.queryByTestId("qcms-publish-assistant-steps")).toBeNull();
  });

  it("lists an appearance edit and its Undo, which change no row the comparison shows", () => {
    render(
      <PublishChanges
        read={{
          status: "read",
          base: BASE,
          draft: DRAFT,
          steps: [
            { kind: "draft.appearance", revision: 2, touched: [] },
            { kind: "draft.undo", revision: 3, touched: [] },
          ],
        }}
      />,
    );
    expect(screen.queryByTestId("qcms-publish-assistant-mark")).toBeNull();
    const steps = within(screen.getByTestId("qcms-publish-assistant-steps")).getAllByRole(
      "listitem",
    );
    expect(steps.map((step) => step.dataset["kind"])).toEqual(["draft.appearance", "draft.undo"]);
    expect(steps[0]?.textContent).toBe(
      t("forms.publish.changes.atRevision", {
        kind: t("forms.publish.changes.step.draft.appearance"),
        revision: "2",
      }),
    );
  });

  it("lists an edit and its Undo when the draft is back where it was published", () => {
    render(
      <PublishChanges
        read={{
          status: "read",
          base: BASE,
          draft: BASE,
          steps: [
            { kind: "draft.copy", revision: 1, touched: [{ kind: "step", id: "stp_about" }] },
            { kind: "draft.undo", revision: 2, touched: [{ kind: "step", id: "stp_about" }] },
          ],
        }}
      />,
    );
    expect(screen.getByText(t("forms.publish.changes.none"))).toBeTruthy();
    const steps = within(screen.getByTestId("qcms-publish-assistant-steps")).getAllByRole(
      "listitem",
    );
    expect(steps.map((step) => step.dataset["kind"])).toEqual(["draft.copy", "draft.undo"]);
  });

  it("reads the mark apart from the row's label", () => {
    render(
      <PublishChanges
        read={{
          status: "read",
          base: BASE,
          draft: DRAFT,
          steps: [
            { kind: "draft.step", revision: 1, touched: [{ kind: "step", id: "stp_vehicle" }] },
          ],
        }}
      />,
    );
    expect(rowFor("Your vehicle").textContent).toBe(
      `Added: Step Your vehicle, ${t("forms.publish.changes.mark")}`,
    );
  });

  it("lists a step recorded before marks, since no row can be marked for it", () => {
    render(
      <PublishChanges
        read={{
          status: "read",
          base: BASE,
          draft: DRAFT,
          steps: [{ kind: "draft.copy", revision: 4, touched: null }],
        }}
      />,
    );
    expect(screen.queryByTestId("qcms-publish-assistant-mark")).toBeNull();
    expect(screen.queryByText(t("forms.publish.changes.markNote"))).toBeNull();
    const steps = within(screen.getByTestId("qcms-publish-assistant-steps")).getAllByRole(
      "listitem",
    );
    expect(steps).toHaveLength(1);
    expect(steps[0]?.textContent).toBe(
      t("forms.publish.changes.atRevision", {
        kind: t("forms.publish.changes.step.draft.copy"),
        revision: "4",
      }),
    );
  });
});
