import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { A2UIStepRenderer, type A2UIStepDocument } from "./A2UIStepRenderer.tsx";
import { resolveRelativeDateBound, type DateBounds } from "./date-bounds.ts";
import { loadGoldenForms } from "./test-support/golden.ts";

// The browser clock is never read: every bound below comes from the day the host passes
// in, and the stored document carries the bound unresolved (ADR-45).

const golden = loadGoldenForms().find(
  (form) => form.version === "v5" && form.form === "relative-date-bounds",
);
if (!golden) throw new Error("relative-date-bounds v5 golden not found");
const stepDates = golden.compiled.documents.find((document) => document.stepId === "stp_dates");
if (!stepDates) throw new Error("stp_dates not found");
const step: A2UIStepDocument = stepDates;
const specVersion = golden.compiled.a2uiSpecVersion;

const TODAY = "2026-12-04";

function renderStep(options: { today?: string; values?: Record<string, string> } = {}) {
  render(
    <A2UIStepRenderer
      document={step}
      specVersion={specVersion}
      {...(options.today === undefined ? {} : { today: options.today })}
      values={options.values ?? {}}
      onChange={vi.fn()}
    />,
  );
}

/**
 * The calendar's own view of the bound: a day outside it is `aria-disabled`, which is
 * what a respondent actually meets.
 */
async function offeredDays(label: string): Promise<Record<string, boolean>> {
  const group = screen.getByRole("group", { name: new RegExp(label, "iu") });
  const trigger = group.querySelector("button");
  if (trigger === null) throw new Error(`no calendar trigger beside "${label}"`);
  await userEvent.click(trigger);
  const offered: Record<string, boolean> = {};
  for (const cell of screen.getAllByRole("gridcell")) {
    const day = cell.textContent ?? "";
    // The grid pads with neighbouring months; the first reading of a day wins.
    offered[day] ??= cell.getAttribute("aria-disabled") !== "true";
  }
  return offered;
}

/* Opening a react-aria calendar renders a whole month grid beside four other date fields, which
   under a loaded jsdom run sits near the default five seconds. */
describe("the renderer resolves a date bound from the served day", { timeout: 30_000 }, () => {
  it("offers the last day of the resolved window and refuses the day after", async () => {
    renderStep({ today: TODAY, values: { q_rdb_collection_date: "2027-03-01" } });
    const offered = await offeredDays("Collection date");
    expect(offered["4"]).toBe(true);
    expect(offered["5"]).toBe(false);
  });

  it("moves with the served day rather than with any clock the browser carries", async () => {
    renderStep({ today: "2026-12-05", values: { q_rdb_collection_date: "2027-03-01" } });
    const offered = await offeredDays("Collection date");
    expect(offered["5"]).toBe(true);
    expect(offered["6"]).toBe(false);
  });

  it("draws no bound at all when the host served no day", async () => {
    renderStep({ values: { q_rdb_collection_date: "2027-03-01" } });
    const offered = await offeredDays("Collection date");
    expect(offered["5"]).toBe(true);
    expect(offered["31"]).toBe(true);
  });

  it("keeps a literal bound and a relative one on the same question", async () => {
    renderStep({ today: TODAY, values: { q_rdb_last_service_date: "2026-12-01" } });
    const offered = await offeredDays("Last service date");
    expect(offered["4"]).toBe(true);
    expect(offered["5"]).toBe(false);
  });
});

describe("the renderer's arithmetic agrees with the kernel's", () => {
  // The same cases `packages/core/src/date-bound.test.ts` pins, resolved through
  // `@internationalized/date` here, which is what lets the two agree without sharing
  // code (ADR-45).
  it.each([
    [{ relativeTo: "today" } as const, "2026-12-04", "2026-12-04"],
    [
      { relativeTo: "today", offset: { unit: "days", amount: 90 } } as const,
      "2026-12-04",
      "2027-03-04",
    ],
    [
      { relativeTo: "today", offset: { unit: "months", amount: -1 } } as const,
      "2026-03-31",
      "2026-02-28",
    ],
    [
      { relativeTo: "today", offset: { unit: "years", amount: -18 } } as const,
      "2028-02-29",
      "2010-02-28",
    ],
    [
      { relativeTo: "today", offset: { unit: "months", amount: 1 } } as const,
      "2026-08-31",
      "2026-09-30",
    ],
  ])("resolves %j on %s to %s", (bound, today, expected) => {
    expect(resolveRelativeDateBound(bound, today)).toBe(expected);
  });

  it("resolves to nothing rather than throwing on an unusable day", () => {
    expect(resolveRelativeDateBound({ relativeTo: "today" }, "not-a-day")).toBeUndefined();
  });
});

describe("the no-JS date field carries no native bound (ADR-27's amendment)", () => {
  function renderNative() {
    render(
      <A2UIStepRenderer
        document={step}
        specVersion={specVersion}
        today={TODAY}
        nativeSubmit={{ action: "/step", submitLabel: "Continue" }}
        onChange={vi.fn()}
      />,
    );
  }

  it("puts no min, max or pattern on any of the three boxes", () => {
    renderNative();
    const boxes = [...document.querySelectorAll("input[data-qcms-date-part]")];
    expect(boxes.length).toBeGreaterThan(0);
    for (const box of boxes) {
      expect(box.hasAttribute("min")).toBe(false);
      expect(box.hasAttribute("max")).toBe(false);
      expect(box.hasAttribute("pattern")).toBe(false);
    }
  });

  it("still draws the three boxes, so the whole-step POST is the enforcement there", () => {
    renderNative();
    const collection = screen.getByRole("group", { name: /Collection date/iu });
    expect(collection.querySelectorAll("[data-qcms-date-part]")).toHaveLength(3);
  });
});

describe("a frozen version names a relative bound as written", () => {
  const asWritten = (bounds: DateBounds): string => `Bound as written: ${JSON.stringify(bounds)}`;

  it("adds the host wording to the field when the host served no day", () => {
    const describe = vi.fn(asWritten);
    render(
      <A2UIStepRenderer
        document={step}
        specVersion={specVersion}
        describeDateBounds={describe}
        onChange={vi.fn()}
      />,
    );
    expect(describe).toHaveBeenCalled();
    const group = screen.getByRole("group", { name: /Collection date/iu });
    const describedBy = group.getAttribute("aria-describedby") ?? "";
    const described = describedBy
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
    expect(described).toContain("Bound as written:");
    expect(described).toContain('"relativeTo":"today"');
  });

  it("never asks for the wording where a day resolves the bound", () => {
    const describe = vi.fn(asWritten);
    render(
      <A2UIStepRenderer
        document={step}
        specVersion={specVersion}
        today={TODAY}
        describeDateBounds={describe}
        onChange={vi.fn()}
      />,
    );
    expect(describe).not.toHaveBeenCalled();
    expect(screen.queryByText(/Bound as written/u)).toBeNull();
  });
});
