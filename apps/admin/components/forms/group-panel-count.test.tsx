import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import type { DraftGroup, DraftRepeatCount, DraftStep, DraftForm } from "@/lib/forms/types";
import { t } from "@/lib/i18n/en";

import { GroupPanel } from "./group-panel.tsx";

function group(
  groupId: string,
  presentation: DraftGroup["presentation"],
  count: DraftRepeatCount,
): DraftGroup {
  return {
    groupId,
    label: { en: groupId === "grp_drivers" ? "Drivers" : "Passengers" },
    instanceLabel: { en: "Person {n}" },
    items: [],
    count,
    presentation,
  };
}

function Harness({
  initial,
  others = [],
  onCount,
}: {
  readonly initial: DraftGroup;
  readonly others?: readonly DraftGroup[];
  readonly onCount?: (count: DraftRepeatCount) => void;
}) {
  const [current, setCurrent] = useState(initial);
  const step: DraftStep = {
    stepId: "stp_people",
    title: { en: "People" },
    items: [...others, current],
  };
  const draft: DraftForm = {
    formId: "frm_booking",
    defaultLocale: "en",
    title: { en: "Booking" },
    steps: [step],
    rules: [],
  };
  return (
    <GroupPanel
      draft={draft}
      step={step}
      group={current}
      library={{ ok: true, data: [] }}
      issues={[]}
      onRename={() => undefined}
      onInstanceLabel={() => undefined}
      onCount={(count) => {
        onCount?.(count);
        setCurrent({ ...current, count });
      }}
      onPresentation={() => undefined}
      onAddPins={() => undefined}
      onMovePin={() => undefined}
      onRemovePin={() => undefined}
      onReorderPin={() => undefined}
    />
  );
}

describe("the group's count boxes", () => {
  it("keep a cleared box empty and say what is wrong instead of snapping back", async () => {
    const user = userEvent.setup();
    const counts: DraftRepeatCount[] = [];
    render(
      <Harness
        initial={group("grp_people", "stacked", { source: "fixed", count: 3 })}
        onCount={(count) => counts.push(count)}
      />,
    );
    const box = screen.getByRole("textbox", { name: t("forms.group.fixedCount") });
    await user.clear(box);
    expect((box as HTMLInputElement).value).toBe("");
    expect(screen.getByText(t("forms.group.countRequired"))).toBeTruthy();

    await user.type(box, "4x");
    expect((box as HTMLInputElement).value).toBe("4x");
    expect(screen.getByText(t("forms.group.countWhole"))).toBeTruthy();
    expect(counts.at(-1)).toEqual({ source: "fixed", count: 4 });
  });

  it("refuses a maximum of 0 rather than storing 1", async () => {
    const user = userEvent.setup();
    const counts: DraftRepeatCount[] = [];
    render(
      <Harness
        initial={group("grp_people", "stacked", { source: "open", min: 0, max: 5 })}
        onCount={(count) => counts.push(count)}
      />,
    );
    const box = screen.getByRole("textbox", { name: new RegExp(`^${t("forms.group.max")}`, "u") });
    await user.clear(box);
    await user.type(box, "0");
    expect((box as HTMLInputElement).value).toBe("0");
    expect(screen.getByText(t("forms.group.countAtLeast", { floor: 1 }))).toBeTruthy();
    expect(counts.some((count) => count.source === "open" && count.max === 1)).toBe(false);
    expect(counts.at(-1)).toEqual({ source: "open", min: 0 });
  });
});

describe("switching to another group", () => {
  it("drops a refused value typed into the previous group's count box", async () => {
    const user = userEvent.setup();
    const first = group("grp_people", "stacked", { source: "fixed", count: 3 });
    const second = group("grp_drivers", "stacked", { source: "fixed", count: 5 });
    const step: DraftStep = {
      stepId: "stp_people",
      title: { en: "People" },
      items: [first, second],
    };
    const draft: DraftForm = {
      formId: "frm_booking",
      defaultLocale: "en",
      title: { en: "Booking" },
      steps: [step],
      rules: [],
    };
    const panel = (current: DraftGroup) => (
      <GroupPanel
        draft={draft}
        step={step}
        group={current}
        library={{ ok: true, data: [] }}
        issues={[]}
        onRename={() => undefined}
        onInstanceLabel={() => undefined}
        onCount={() => undefined}
        onPresentation={() => undefined}
        onAddPins={() => undefined}
        onMovePin={() => undefined}
        onRemovePin={() => undefined}
        onReorderPin={() => undefined}
      />
    );
    const view = render(panel(first));
    await user.clear(screen.getByRole("textbox", { name: t("forms.group.fixedCount") }));
    expect(screen.getByText(t("forms.group.countRequired"))).toBeTruthy();

    view.rerender(panel(second));
    const box = screen.getByRole("textbox", { name: t("forms.group.fixedCount") });
    expect((box as HTMLInputElement).value).toBe("5");
    expect(screen.queryByText(t("forms.group.countRequired"))).toBeNull();
  });
});

describe("a second page-per-instance group in a step", () => {
  it("says the earlier group takes the pagination", () => {
    render(
      <Harness
        initial={group("grp_people", "perInstanceStep", { source: "fixed", count: 2 })}
        others={[group("grp_drivers", "perInstanceStep", { source: "fixed", count: 1 })]}
      />,
    );
    expect(screen.getByTestId("qcms-group-pagination-taken").textContent).toBe(
      t("forms.group.paginationTaken", { group: "Drivers" }),
    );
  });

  it("says nothing on the first one", () => {
    render(
      <Harness initial={group("grp_people", "perInstanceStep", { source: "fixed", count: 2 })} />,
    );
    expect(screen.queryByTestId("qcms-group-pagination-taken")).toBeNull();
  });
});
