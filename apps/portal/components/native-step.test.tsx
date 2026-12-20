import { render, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AppearanceProvider, type AppearanceState } from "@/components/appearance-context";
import { LocaleProvider } from "@/components/locale-context";
import { NativeStep } from "@/components/native-step";
import { PortalShell, initialChrome } from "@/components/portal-shell";
import { t } from "@/lib/i18n/en";
import { DEFAULT_LOCALE } from "@/lib/i18n/format";
import type { ApiStepDocument, StepResponse } from "@/lib/server/api";
import { STEP_INTENT_FIELD } from "@/lib/step-intent";

vi.mock("next/navigation", () => ({
  usePathname: () => "/s/ses_01HZX",
  useSearchParams: () => new URLSearchParams(),
}));

const QUESTION_ID = "q_born_on";
const BASE_PATH = "/staging";
const SESSION_ID = "ses_01HZX";

// The compiled shape the API serves verbatim (ADR-18).
const DATE_STEP: ApiStepDocument = {
  stepId: "stp_about",
  root: {
    type: "Form",
    children: [
      {
        type: "Flex",
        props: { direction: "column", gap: "md" },
        children: [
          { type: "Text", props: { as: "h1", size: "2xl", weight: "bold" }, children: "About you" },
          {
            type: "DatePicker",
            props: {
              label: "Date of birth",
              name: QUESTION_ID,
              granularity: "day",
              minValue: "1900-01-01",
              maxValue: "2100-12-31",
            },
          },
        ],
      },
    ],
  },
};

const APPEARANCE: AppearanceState = {
  mode: "light",
  font: "system",
  textScale: "100",
  fonts: [{ key: "system", label: "System", group: "System" }],
  brandName: "Northfield Clinic",
  formName: "Vehicle insurance quote",
  titleBrand: "Northfield Clinic - Vehicle insurance quote",
  brandLogoSrc: undefined,
  secureCookies: false,
  basePath: BASE_PATH,
};

const SELECT_QUESTION_ID = "q_country";

const SELECT_STEP: ApiStepDocument = {
  stepId: "stp_where",
  root: {
    type: "Form",
    children: [
      {
        type: "Select",
        props: {
          label: "Country",
          name: SELECT_QUESTION_ID,
          items: Array.from({ length: 8 }, (_unused, index) => ({
            value: `opt_${String(index)}`,
            label: `Country ${String(index)}`,
          })),
        },
      },
    ],
  },
};

function stepResponse(
  values: StepResponse["values"],
  step: ApiStepDocument = DATE_STEP,
  visible: readonly string[] = [QUESTION_ID],
): StepResponse {
  return {
    step,
    today: "2026-12-15",
    values,
    a2uiSpecVersion: "1.0.0-preview.7",
    compilerVersion: "0.5.0",
    flowState: {
      currentStep: step.stepId,
      visibleQuestions: [...visible],
      missingRequired: [],
      readyToSubmit: false,
    },
    rosters: [],
    view: { groupId: null, instanceId: null },
    progress: { stepIndex: 0, totalVisibleSteps: 3 },
    steps: [],
    progressMode: "top-indicator",
  };
}

function renderStep(
  locale: string,
  values: StepResponse["values"] = {},
  initial: StepResponse = stepResponse(values),
): { readonly view: HTMLElement; readonly card: HTMLElement; readonly close: () => void } {
  const { container, unmount } = render(
    <LocaleProvider locale={locale}>
      <AppearanceProvider value={APPEARANCE}>
        <PortalShell {...initialChrome(initial, SESSION_ID, BASE_PATH)}>
          <NativeStep
            sessionId={SESSION_ID}
            initial={initial}
            basePath={BASE_PATH}
            opToken="opt_test"
          />
        </PortalShell>
      </AppearanceProvider>
    </LocaleProvider>,
  );
  return {
    view: container,
    card: within(container).getByTestId("step-card"),
    close: unmount,
  };
}

function dateBoxes(scope: HTMLElement): readonly HTMLInputElement[] {
  return [...scope.querySelectorAll<HTMLInputElement>("[data-qcms-date-part]")];
}

function segmentOrder(scope: HTMLElement): readonly string[] {
  return dateBoxes(scope).map((box) => box.getAttribute("data-qcms-date-part") ?? "");
}

describe("a step carrying a date question", () => {
  it("draws the date as named boxes, one per part, under the question's own id", () => {
    const { card } = renderStep(DEFAULT_LOCALE);
    const field = within(card).getByRole("group", { name: "Date of birth" });
    expect(segmentOrder(field)).toEqual(["day", "month", "year"]);
    expect(dateBoxes(field).map((box) => box.name)).toEqual([
      `__qdd__${QUESTION_ID}`,
      `__qdm__${QUESTION_ID}`,
      `__qdy__${QUESTION_ID}`,
    ]);
  });

  it("orders the parts by the locale the portal hands the renderer, not by the host's", () => {
    const british = renderStep("en-GB");
    expect(segmentOrder(british.card)).toEqual(["day", "month", "year"]);
    british.close();
    const american = renderStep("en-US");
    expect(segmentOrder(american.card)).toEqual(["month", "day", "year"]);
    american.close();
    const german = renderStep("de-DE");
    expect(segmentOrder(german.card)).toEqual(["day", "month", "year"]);
  });

  it("seeds each box from the stored ISO day, whatever order the boxes are in", () => {
    const { card } = renderStep("en-US", { [QUESTION_ID]: "1984-07-02" });
    expect(
      dateBoxes(card).map((box) => [box.getAttribute("data-qcms-date-part"), box.value]),
    ).toEqual([
      ["month", "07"],
      ["day", "02"],
      ["year", "1984"],
    ]);
  });

  it("posts the step to its own BFF route with the cursor the respondent is on", () => {
    const { card } = renderStep(DEFAULT_LOCALE);
    const form = card.querySelector("form");
    expect(form?.getAttribute("action")).toBe(`${BASE_PATH}/s/${SESSION_ID}/step?step=0`);
    expect(form?.getAttribute("method")).toBe("post");
    expect(form?.querySelector<HTMLInputElement>(`input[name="${STEP_INTENT_FIELD}"]`)?.value).toBe(
      "continue",
    );
    expect(within(card).getByRole("button", { name: t("action.continue") })).toBeDefined();
    expect(within(card).queryByRole("button", { name: t("action.submit") })).toBeNull();
  });

  it("names the single-choice fallback's empty option from the catalogue", () => {
    const { card } = renderStep(
      DEFAULT_LOCALE,
      {},
      stepResponse({}, SELECT_STEP, [SELECT_QUESTION_ID]),
    );
    const empty = card.querySelector<HTMLOptionElement>(
      `select[name="${SELECT_QUESTION_ID}"] option[value=""]`,
    );
    expect(empty?.textContent).toBe(t("select.placeholder"));
  });

  it("counts the step in the header, in the catalogue's words", () => {
    const { view } = renderStep(DEFAULT_LOCALE);
    expect(within(view).getByTestId("progress").textContent).toBe(
      t("progress.step", { current: 1, total: 3 }),
    );
  });
});
