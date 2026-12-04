import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { t } from "../../lib/i18n/en.ts";
import type { ConstraintsView, DefinitionIssue } from "../../lib/questions/types.ts";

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
  async function editor(constraints: ConstraintsView): Promise<{
    readonly user: ReturnType<typeof userEvent.setup>;
    readonly onChange: ReturnType<typeof vi.fn>;
  }> {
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
    const label = bound === "earliest" ? t("questions.constraint.earliest") : t("questions.constraint.latest");
    await user.click(
      screen.getByRole("button", {
        name: new RegExp(`${label}: ${t("questions.constraint.boundMode")}$`, "u"),
      }),
    );
    await user.click(screen.getByRole("option", { name: option }));
  }

  it("writes a bare today when today is chosen", async () => {
    const { user, onChange } = await editor({});

    await chooseMode(user, "earliest", t("questions.constraint.boundModeToday"));

    expect(onChange).toHaveBeenCalledWith({ min: { relativeTo: "today" } });
  });

  it("writes an interval with a usable default when an interval is chosen", async () => {
    const { user, onChange } = await editor({});

    await chooseMode(user, "latest", t("questions.constraint.boundModeOffset"));

    expect(onChange).toHaveBeenCalledWith({
      max: { relativeTo: "today", offset: { unit: "years", amount: -1 } },
    });
  });

  it("clears the bound when no bound is chosen, leaving no empty object behind", async () => {
    const { user, onChange } = await editor({ min: { relativeTo: "today" } });

    await chooseMode(user, "earliest", t("questions.constraint.boundModeNone"));

    expect(onChange).toHaveBeenCalledWith({ min: undefined });
  });

  it("keeps the other bound untouched while one is changed", async () => {
    const { user, onChange } = await editor({ min: "2026-01-01" });

    await chooseMode(user, "latest", t("questions.constraint.boundModeToday"));

    expect(onChange).toHaveBeenCalledWith({ min: "2026-01-01", max: { relativeTo: "today" } });
  });

  it("flips the sign when the direction changes, keeping the unit and the amount", async () => {
    const { user, onChange } = await editor({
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
    const { user, onChange } = await editor({
      min: { relativeTo: "today", offset: { unit: "days", amount: -30 } },
    });

    await user.click(
      screen.getByRole("button", {
        name: new RegExp(`${t("questions.constraint.boundUnit")}$`, "u"),
      }),
    );
    await user.click(screen.getByRole("option", { name: t("questions.constraint.boundUnitMonths") }));

    expect(onChange).toHaveBeenCalledWith({
      min: { relativeTo: "today", offset: { unit: "months", amount: -30 } },
    });
  });
});
