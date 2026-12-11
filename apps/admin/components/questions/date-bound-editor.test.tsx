import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { t } from "../../lib/i18n/en.ts";
import type { ConstraintsView, DefinitionIssue, QuestionType } from "../../lib/questions/types.ts";

import { ConstraintsEditor } from "./constraints-editor.tsx";

const NO_ISSUES: ReadonlyMap<string, DefinitionIssue[]> = new Map();

// A fixed server day: every resolved date below is arithmetic on this, never on the host clock.
const TODAY = "2026-12-04";

function markup(constraints: ConstraintsView, options: { readonly noDay?: true } = {}): string {
  const today = options.noDay === true ? undefined : TODAY;
  return renderToStaticMarkup(
    <ConstraintsEditor
      type="date"
      constraints={constraints}
      onChange={() => undefined}
      issues={NO_ISSUES}
      isFrozen={false}
      today={today}
    />,
  );
}

function resolvedLines(html: string): readonly string[] {
  return [...html.matchAll(/data-testid="qcms-bound-resolved"[^>]*>([^<]*)</gu)].map(
    (match) => match[1] ?? "",
  );
}

function withIssue(
  constraints: ConstraintsView,
  path: readonly string[],
  message: string,
  options: { readonly code?: string; readonly type?: QuestionType } = {},
): void {
  const code = options.code ?? "MIN_ABOVE_MAX";
  render(
    <ConstraintsEditor
      type={options.type ?? "date"}
      constraints={constraints}
      onChange={() => undefined}
      issues={new Map([[path.join("."), [{ code, message, path }]]])}
      isFrozen={false}
      today={TODAY}
    />,
  );
}

describe("an engine refusal is shown in the catalog's words, per question type", () => {
  const RAW = "constraints.min must not exceed constraints.max";
  const INTERVAL = { relativeTo: "today", offset: { unit: "days", amount: 1 } } as const;

  // The engine names its own field paths, which no author set and none of them can read.
  const cases = [
    {
      code: "MIN_ABOVE_MAX",
      type: "date" as QuestionType,
      constraints: { min: INTERVAL, max: INTERVAL } as ConstraintsView,
      path: ["constraints", "min"],
      reads: t("questions.issue.dateMinAboveMax"),
    },
    {
      code: "MIN_ABOVE_MAX",
      type: "number" as QuestionType,
      constraints: { min: 9, max: 1 } as ConstraintsView,
      path: ["constraints", "min"],
      reads: t("questions.issue.numberMinAboveMax"),
    },
    {
      code: "DATE_OFFSET_AMOUNT_ZERO",
      type: "date" as QuestionType,
      constraints: { min: INTERVAL } as ConstraintsView,
      path: ["constraints", "min", "offset", "amount"],
      reads: t("questions.issue.dateOffsetZero"),
    },
    {
      code: "DATE_OFFSET_ABOVE_CAP",
      type: "date" as QuestionType,
      constraints: { min: INTERVAL } as ConstraintsView,
      path: ["constraints", "min", "offset", "amount"],
      reads: t("questions.issue.dateOffsetAboveCap"),
    },
  ];

  for (const { code, type, constraints, path, reads } of cases) {
    it(`says ${code} on a ${type} question in the catalog's words`, () => {
      withIssue(constraints, path, RAW, { code, type });

      expect(screen.getByText(reads)).toBeTruthy();
      expect(screen.queryByText(RAW)).toBeNull();
    });
  }

  it("keeps the engine's own string for a code this build does not know", () => {
    withIssue({ min: INTERVAL, max: INTERVAL }, ["constraints", "min"], RAW, {
      code: "A_REFUSAL_FROM_A_NEWER_KERNEL",
    });

    expect(screen.getByText(RAW)).toBeTruthy();
  });
});

describe("one refusal, on one control", () => {
  const INTERVAL = { relativeTo: "today", offset: { unit: "days", amount: 1 } } as const;

  // The group owns the bound's refusal in every mode, so the fixed-date control must not
  // also claim it: two marked controls and two copies of one message read as two problems.
  it("leaves the fixed-date control un-invalid while the group carries the refusal", () => {
    withIssue({ min: "2030-01-01", max: INTERVAL }, ["constraints", "min"], "raw");

    const group = screen.getByRole("group", { name: t("questions.constraint.earliest") });
    expect(group.getAttribute("aria-invalid")).toBe("true");

    const picker = screen.getByRole("group", {
      name: t("questions.constraint.boundControl", {
        bound: t("questions.constraint.earliest"),
        control: t("questions.constraint.boundFixedDate"),
      }),
    });
    expect(picker.getAttribute("aria-invalid")).not.toBe("true");
    expect(picker.getAttribute("data-invalid")).toBeNull();
    expect(screen.getAllByTestId("qcms-bound-error")).toHaveLength(1);
  });
});

describe("an issue naming a bound is shown on the control that sets it", () => {
  const MESSAGE = t("questions.issue.dateMinAboveMax");
  const INTERVAL = { relativeTo: "today", offset: { unit: "days", amount: 1 } } as const;

  // The refusal an inverted window raises names the bound, not the amount, so in every
  // mode but the fixed date some control has to carry it or it is shown nowhere at all.
  const modes = [
    { name: "an interval from today", min: INTERVAL },
    { name: "today itself", min: { relativeTo: "today" } as const },
    { name: "a fixed date", min: "2026-12-31" },
    { name: "no bound at all", min: undefined },
  ];

  for (const { name, min } of modes) {
    it(`marks and describes the earliest end set to ${name}`, () => {
      withIssue({ min, max: INTERVAL }, ["constraints", "min"], MESSAGE);

      const group = screen.getByRole("group", { name: t("questions.constraint.earliest") });
      expect(group.getAttribute("aria-invalid"), `${name} marks the group invalid`).toBe("true");

      const described = group.getAttribute("aria-describedby");
      expect(described, `${name} describes the group`).not.toBeNull();
      expect(document.getElementById(described ?? "")?.textContent).toBe(MESSAGE);
    });
  }
});

describe("a date bound offers a fixed date, today, or an interval from today", () => {
  it("draws no resolved line for a fixed date, which needs no resolving", () => {
    const html = markup({ min: "2026-01-01" });

    expect(html).toContain(t("questions.constraint.boundModeFixed"));
    expect(resolvedLines(html)).toEqual([]);
  });

  it("draws no resolved line when no bound is set at all", () => {
    expect(resolvedLines(markup({}))).toEqual([]);
  });

  it("resolves a bare today to the server's own day", () => {
    const lines = resolvedLines(markup({ min: { relativeTo: "today" } }));

    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("4 Dec 2026");
  });

  it("resolves an interval before today, counting back over a year boundary", () => {
    const lines = resolvedLines(
      markup({ max: { relativeTo: "today", offset: { unit: "years", amount: -18 } } }),
    );

    expect(lines[0]).toContain("4 Dec 2008");
  });

  it("resolves an interval after today, clamping a month end the way the kernel does", () => {
    const lines = resolvedLines(
      markup({
        min: { relativeTo: "today", offset: { unit: "months", amount: 3 } },
      }),
    );

    expect(lines[0]).toContain("4 Mar 2027");
  });

  it("resolves both bounds independently when a question carries two", () => {
    const lines = resolvedLines(
      markup({
        min: { relativeTo: "today" },
        max: { relativeTo: "today", offset: { unit: "days", amount: 90 } },
      }),
    );

    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("4 Dec 2026");
    expect(lines[1]).toContain("4 Mar 2027");
  });

  it("says nothing resolved when no response carried a server day", () => {
    expect(resolvedLines(markup({ min: { relativeTo: "today" } }, { noDay: true }))).toEqual([]);
  });
});

describe("choosing a mode writes the bound the API will store", { timeout: 30_000 }, () => {
  function editor(constraints: ConstraintsView): {
    readonly user: ReturnType<typeof userEvent.setup>;
    readonly onChange: ReturnType<typeof vi.fn>;
  } {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <ConstraintsEditor
        type="date"
        constraints={constraints}
        onChange={onChange}
        issues={NO_ISSUES}
        isFrozen={false}
        today={TODAY}
      />,
    );
    return { user, onChange };
  }

  async function chooseMode(
    user: ReturnType<typeof userEvent.setup>,
    bound: "earliest" | "latest",
    option: string,
  ): Promise<void> {
    const label =
      bound === "earliest" ? t("questions.constraint.earliest") : t("questions.constraint.latest");
    await user.click(
      screen.getByRole("button", {
        name: new RegExp(`${label}: ${t("questions.constraint.boundMode")}$`, "u"),
      }),
    );
    await user.click(screen.getByRole("option", { name: option }));
  }

  it("writes a bare today when today is chosen", async () => {
    const { user, onChange } = editor({});

    await chooseMode(user, "earliest", t("questions.constraint.boundModeToday"));

    expect(onChange).toHaveBeenCalledWith({ min: { relativeTo: "today" } });
  });

  it("writes an interval with a usable default when an interval is chosen", async () => {
    const { user, onChange } = editor({});

    await chooseMode(user, "latest", t("questions.constraint.boundModeOffset"));

    expect(onChange).toHaveBeenCalledWith({
      max: { relativeTo: "today", offset: { unit: "years", amount: -1 } },
    });
  });

  it("draws no resolved line when the served day is not a day", () => {
    // Rather than a line that cannot name a date: the author would have no way to tell
    // a bound that resolves to nothing from one that resolves to the wrong day.
    render(
      <ConstraintsEditor
        type="date"
        constraints={{ min: { relativeTo: "today" } }}
        onChange={vi.fn()}
        issues={NO_ISSUES}
        isFrozen={false}
        today="not-a-day"
      />,
    );

    expect(screen.queryAllByTestId("qcms-bound-resolved")).toHaveLength(0);
  });

  it("stores the interval the boxes are showing, and never a bound they are not", async () => {
    // Clearing the amount leaves the stored bound alone: a bare today reads back as the
    // default one year before, and dropping it silently widens the author's window. Zero
    // clamps to the field's minimum, so the store takes that, not an unshown bound.
    const STORED = { relativeTo: "today", offset: { unit: "days", amount: 90 } } as const;
    const bound = (amount: number) =>
      ({ relativeTo: "today", offset: { unit: "days", amount } }) as const;

    const cases = [
      { typed: "", expected: STORED },
      { typed: "0", expected: bound(1) },
      { typed: "45", expected: bound(45) },
    ];

    const { user, onChange } = editor({ max: STORED });
    const amount = screen.getByRole("textbox", {
      name: t("questions.constraint.boundControl", {
        bound: t("questions.constraint.latest"),
        control: t("questions.constraint.boundAmount"),
      }),
    });

    // The field commits on blur, so each case is cleared, typed and then left.
    for (const { typed, expected } of cases) {
      onChange.mockClear();
      await user.clear(amount);
      if (typed !== "") await user.type(amount, typed);
      await user.tab();

      expect(
        onChange.mock.calls.length,
        `wrote nothing for ${JSON.stringify(typed)}`,
      ).toBeGreaterThan(0);

      // What a store applying every patch in order would hold afterwards.
      let stored: unknown = STORED;
      for (const [patch] of onChange.mock.calls as [Partial<ConstraintsView>][]) {
        if ("max" in patch) stored = patch.max;
      }
      expect(stored, `for ${JSON.stringify(typed)}`).toEqual(expected);
    }
  });

  it("clears the bound when no bound is chosen, leaving no empty object behind", async () => {
    const { user, onChange } = editor({ min: { relativeTo: "today" } });

    await chooseMode(user, "earliest", t("questions.constraint.boundModeNone"));

    expect(onChange).toHaveBeenCalledWith({ min: undefined });
  });

  it("keeps the other bound untouched while one is changed", async () => {
    const { user, onChange } = editor({ min: "2026-01-01" });

    await chooseMode(user, "latest", t("questions.constraint.boundModeToday"));

    expect(onChange).toHaveBeenCalledWith({ min: "2026-01-01", max: { relativeTo: "today" } });
  });

  it("flips the sign when the direction changes, keeping the unit and the amount", async () => {
    const { user, onChange } = editor({
      max: { relativeTo: "today", offset: { unit: "months", amount: -6 } },
    });

    await user.click(
      screen.getByRole("button", {
        name: new RegExp(`${t("questions.constraint.boundDirection")}$`, "u"),
      }),
    );
    await user.click(
      screen.getByRole("option", { name: t("questions.constraint.boundDirectionAfter") }),
    );

    expect(onChange).toHaveBeenCalledWith({
      max: { relativeTo: "today", offset: { unit: "months", amount: 6 } },
    });
  });

  it("changes the unit while keeping how far and which way", async () => {
    const { user, onChange } = editor({
      min: { relativeTo: "today", offset: { unit: "days", amount: -30 } },
    });

    await user.click(
      screen.getByRole("button", {
        name: new RegExp(`${t("questions.constraint.boundUnit")}$`, "u"),
      }),
    );
    await user.click(
      screen.getByRole("option", { name: t("questions.constraint.boundUnitMonths") }),
    );

    expect(onChange).toHaveBeenCalledWith({
      min: { relativeTo: "today", offset: { unit: "months", amount: -30 } },
    });
  });
});
