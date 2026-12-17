import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { computeAccessibleName } from "dom-accessibility-api";
import { describe, expect, it, vi } from "vitest";

import { A2UIStepRenderer, type A2UIStepDocument } from "./A2UIStepRenderer.tsx";
import type { A2UIValues } from "./field-context.tsx";
import {
  instanceHoldsAnswers,
  parseRosterOpValue,
  qualifiedFieldName,
  removeButtonId,
  removeCancelId,
  ROSTER_OP_FIELD,
  rosterOpValue,
} from "./repeat/repeat-node.ts";
import { axeViolations } from "./test-support/a11y.ts";
import { loadGoldenForms } from "./test-support/golden.ts";

const GROUP = "grp_vehicles";
const FILLED = "ins_a1";
const EMPTY = "ins_a2";
const ROSTERS = { [GROUP]: [FILLED, EMPTY] };
const VALUES: A2UIValues = { [qualifiedFieldName(FILLED, "q_rep_plate")]: "ABC123" };

function goldenStep(form: string, stepId: string): { document: A2UIStepDocument; spec: string } {
  const golden = loadGoldenForms().find((entry) => entry.version === "v4" && entry.form === form);
  if (golden === undefined) throw new Error(`no v4 golden for ${form}`);
  const document = golden.compiled.documents.find((doc) => doc.stepId === stepId);
  if (document === undefined) throw new Error(`no step ${stepId} in ${form}`);
  return { document, spec: golden.compiled.a2uiSpecVersion };
}

const PRESENTATIONS = [
  { name: "stacked", form: "repeat-open-group", step: "stp_fleet" },
  { name: "table", form: "repeat-table-group", step: "stp_fleet_table" },
] as const;

function removeOf(container: HTMLElement, instanceId: string): HTMLButtonElement {
  const button = container.querySelector<HTMLButtonElement>(`#${removeButtonId(instanceId)}`);
  if (button === null) throw new Error(`no Remove for ${instanceId}`);
  return button;
}

describe("whether an instance holds answers", () => {
  it("counts any non-empty value of the instance's own fields", () => {
    const at = (question: string) => qualifiedFieldName(FILLED, question);
    expect(instanceHoldsAnswers({ [at("q_a")]: "x" }, FILLED)).toBe(true);
    expect(instanceHoldsAnswers({ [at("q_a")]: 0 }, FILLED)).toBe(true);
    expect(instanceHoldsAnswers({ [at("q_a")]: false }, FILLED)).toBe(true);
    expect(instanceHoldsAnswers({ [at("q_a")]: ["opt_x"] }, FILLED)).toBe(true);
  });

  it("does not count cleared values, other instances or unqualified questions", () => {
    const at = (question: string) => qualifiedFieldName(FILLED, question);
    expect(
      instanceHoldsAnswers(
        { [at("q_a")]: "", [at("q_b")]: [], [at("q_c")]: undefined, [at("q_d")]: null },
        FILLED,
      ),
    ).toBe(false);
    expect(instanceHoldsAnswers({ [qualifiedFieldName(EMPTY, "q_a")]: "x" }, FILLED)).toBe(false);
    expect(instanceHoldsAnswers({ q_a: "x" }, FILLED)).toBe(false);
  });
});

describe("the remove stages on the wire", () => {
  it("round-trips the confirm and the cancel", () => {
    for (const stage of ["confirm", "cancel"] as const) {
      const request = {
        op: "remove",
        groupId: GROUP,
        instanceId: FILLED,
        token: "op_1",
        stage,
      } as const;
      expect(parseRosterOpValue(rosterOpValue(request))).toEqual(request);
    }
    expect(
      rosterOpValue({
        op: "remove",
        groupId: GROUP,
        instanceId: FILLED,
        token: "op_1",
        stage: "confirm",
      }),
    ).toBe(`confirmRemove:${GROUP}:${FILLED}:op_1`);
  });

  it("refuses a malformed stage", () => {
    for (const hostile of [
      `confirmRemove:${GROUP}:op_1`,
      `cancelRemove:${GROUP}:${FILLED}:op_1:extra`,
      `confirmRemove::${FILLED}:op_1`,
      `confirmAdd:${GROUP}:op_1`,
    ]) {
      expect(parseRosterOpValue(hostile), hostile).toBeUndefined();
    }
  });
});

describe.each(PRESENTATIONS)("removing an instance, $name, with scripting", ({ form, step }) => {
  function renderStep(onRemove = vi.fn()) {
    const { document, spec } = goldenStep(form, step);
    const view = render(
      <A2UIStepRenderer
        document={document}
        specVersion={spec}
        values={VALUES}
        repeat={{ rosters: ROSTERS, onRemove }}
      />,
    );
    return { ...view, onRemove };
  }

  it("removes an empty instance at once", async () => {
    const user = userEvent.setup();
    const { container, onRemove } = renderStep();
    await user.click(removeOf(container, EMPTY));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onRemove).toHaveBeenCalledWith(GROUP, EMPTY);
  });

  it("asks before removing a filled one, and Cancel keeps it and returns focus", async () => {
    const user = userEvent.setup();
    const { container, onRemove } = renderStep();
    const remove = removeOf(container, FILLED);
    await user.click(remove);
    const dialog = await screen.findByRole("alertdialog");
    expect(computeAccessibleName(dialog)).toBe("Remove Vehicle 1 and its answers?");
    const cancel = within(dialog).getByRole("button", { name: "Cancel" });
    await waitFor(() => {
      expect(document.activeElement).toBe(cancel);
    });
    expect(await axeViolations(dialog)).toEqual([]);
    await user.click(cancel);
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
    expect(onRemove).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(document.activeElement).toBe(remove);
    });
  });

  it("closes on Escape without removing and returns focus to Remove", async () => {
    const user = userEvent.setup();
    const { container, onRemove } = renderStep();
    const remove = removeOf(container, FILLED);
    await user.click(remove);
    await screen.findByRole("alertdialog");
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
    expect(onRemove).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(document.activeElement).toBe(remove);
    });
  });

  it("removes once confirmed", async () => {
    const user = userEvent.setup();
    const { container, onRemove } = renderStep();
    await user.click(removeOf(container, FILLED));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Remove" }));
    expect(onRemove).toHaveBeenCalledExactlyOnceWith(GROUP, FILLED);
  });

  it("speaks the host catalog's words", async () => {
    const user = userEvent.setup();
    const { document, spec } = goldenStep(form, step);
    const { container } = render(
      <A2UIStepRenderer
        document={document}
        specVersion={spec}
        values={VALUES}
        repeat={{ rosters: ROSTERS, onRemove: vi.fn() }}
        messages={{ repeatRemoveConfirm: "Delete {label}?", repeatRemoveCancel: "Keep" }}
      />,
    );
    await user.click(removeOf(container, FILLED));
    const dialog = await screen.findByRole("alertdialog");
    expect(computeAccessibleName(dialog)).toBe("Delete Vehicle 1?");
    expect(within(dialog).getByRole("button", { name: "Keep" })).toBeDefined();
  });
});

describe.each(PRESENTATIONS)("removing an instance, $name, without scripting", ({ form, step }) => {
  function renderNative(pendingRemoveId?: string, autofocusId?: string) {
    const { document, spec } = goldenStep(form, step);
    return render(
      <A2UIStepRenderer
        document={document}
        specVersion={spec}
        values={VALUES}
        nativeSubmit={{ action: "/s/ses_1/step", submitLabel: "Continue" }}
        repeat={{
          rosters: ROSTERS,
          opToken: "op_7f3",
          ...(pendingRemoveId === undefined ? {} : { pendingRemoveId }),
          ...(autofocusId === undefined ? {} : { autofocusId }),
        }}
      />,
    );
  }

  it("posts a plain remove from the first press", () => {
    const { container } = renderNative();
    const remove = removeOf(container, FILLED);
    expect(remove.type).toBe("submit");
    expect(remove.name).toBe(ROSTER_OP_FIELD);
    expect(remove.value).toBe(`remove:${GROUP}:${FILLED}:op_7f3`);
    expect(remove.formNoValidate).toBe(true);
  });

  it("renders the question and a cancel and confirm pair for the pending instance", async () => {
    const { container } = renderNative(FILLED, removeCancelId(FILLED));
    expect(container.querySelector(`#${removeButtonId(FILLED)}`)).toBeNull();
    const group = screen.getByRole("group", { name: "Remove Vehicle 1 and its answers?" });
    const cancel = within(group).getByRole("button", { name: "Cancel" });
    const confirm = within(group).getByRole("button", { name: "Remove" });
    expect(document.activeElement).toBe(cancel);
    for (const [button, word] of [
      [cancel, "cancelRemove"],
      [confirm, "confirmRemove"],
    ] as const) {
      const element = button as HTMLButtonElement;
      expect(element.type).toBe("submit");
      expect(element.name).toBe(ROSTER_OP_FIELD);
      expect(element.value).toBe(`${word}:${GROUP}:${FILLED}:op_7f3`);
      expect(element.formNoValidate).toBe(true);
    }
    // The other instance keeps its ordinary Remove.
    expect(removeOf(container, EMPTY).value).toBe(`remove:${GROUP}:${EMPTY}:op_7f3`);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("lands focus on the Remove a cancel returns to", () => {
    const { container } = renderNative(undefined, removeButtonId(FILLED));
    expect(document.activeElement).toBe(removeOf(container, FILLED));
  });
});

describe("the table's required columns", () => {
  it("marks a required member's header and leaves an optional one unmarked", () => {
    const { document, spec } = goldenStep("repeat-table-group", "stp_fleet_table");
    const { container } = render(
      <A2UIStepRenderer document={document} specVersion={spec} repeat={{ rosters: ROSTERS }} />,
    );
    const header = (questionId: string): HTMLElement => {
      const th = container.querySelector<HTMLElement>(`th[data-qcms-column="${questionId}"]`);
      if (th === null) throw new Error(`no header for ${questionId}`);
      return th;
    };
    const plate = header("q_rep_plate");
    const mark = plate.querySelector(".qcms-repeat-table__required");
    expect(mark?.getAttribute("aria-hidden")).toBe("true");
    expect(computeAccessibleName(plate)).not.toContain("*");
    expect(header("q_rep_service_date").querySelector(".qcms-repeat-table__required")).toBeNull();
  });
});
