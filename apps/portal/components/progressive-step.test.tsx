import { act, type ReactNode } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AppearanceProvider, type AppearanceState } from "@/components/appearance-context";
import { LocaleProvider } from "@/components/locale-context";
import { ProgressiveStep } from "@/components/progressive-step";
import { FONT_COOKIE, MODE_COOKIE, TEXT_SIZE_COOKIE } from "@/lib/appearance";
import { t } from "@/lib/i18n/en";
import { DEFAULT_LOCALE } from "@/lib/i18n/format";
import type { StepResponse } from "@/lib/server/api";

vi.mock("next/navigation", () => ({
  usePathname: () => "/s/ses_01HZX",
  useSearchParams: () => new URLSearchParams(),
}));

const APPEARANCE: AppearanceState = {
  mode: "light",
  font: "system",
  textScale: "100",
  fonts: [
    { key: "system", label: "System", group: "System" },
    { key: "atkinson", label: "Atkinson Hyperlegible", group: "Legibility" },
  ],
  brandName: "Northfield Clinic",
  formName: "Vehicle insurance quote",
  titleBrand: "Northfield Clinic - Vehicle insurance quote",
  brandLogoSrc: undefined,
  secureCookies: false,
  basePath: "",
};

const INITIAL: StepResponse = {
  step: {
    stepId: "stp_name",
    root: {
      type: "Form",
      children: [{ type: "TextField", props: { label: "Your name", name: "q_name" } }],
    },
  },
  today: "2026-12-15",
  values: {},
  a2uiSpecVersion: "1.0.0-preview.7",
  flowState: {
    currentStep: "stp_name",
    visibleQuestions: ["q_name"],
    missingRequired: [],
    readyToSubmit: false,
  },
  rosters: [],
  view: { groupId: null, instanceId: null },
  progress: { stepIndex: 0, totalVisibleSteps: 3 },
  steps: [],
  progressMode: "top-indicator",
};

function page(): ReactNode {
  return (
    <LocaleProvider locale={DEFAULT_LOCALE}>
      <AppearanceProvider value={APPEARANCE}>
        <ProgressiveStep sessionId="ses_01HZX" initial={INITIAL} opToken="opt_test" basePath="" />
      </AppearanceProvider>
    </LocaleProvider>
  );
}

// Hydrated by hand rather than through Testing Library, which would set this itself.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;

/** Serves the page, lets `gesture` act on the unhydrated markup, then hydrates it. */
function hydrateAfter(gesture: (served: HTMLElement) => void): HTMLElement {
  const container = document.createElement("div");
  container.innerHTML = renderToString(page());
  document.body.append(container);
  gesture(container);
  act(() => {
    root = hydrateRoot(container, page());
  });
  return container;
}

function appearancePanel(scope: HTMLElement): HTMLDetailsElement {
  const details = scope.querySelector<HTMLDetailsElement>('[data-testid="appearance"]');
  if (details === null) throw new Error("no Appearance panel");
  return details;
}

function radio(scope: HTMLElement, name: string, value: string): HTMLInputElement {
  const input = scope.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`);
  if (input === null) throw new Error(`no ${name} radio for ${value}`);
  return input;
}

function fontSelect(scope: HTMLElement): HTMLSelectElement {
  const select = scope.querySelector<HTMLSelectElement>('select[name="font"]');
  if (select === null) throw new Error("no font select");
  return select;
}

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  document.documentElement.className = "";
  for (const name of [MODE_COOKIE, TEXT_SIZE_COOKIE, FONT_COOKIE]) {
    document.cookie = `${name}=; Path=/; Max-Age=0`;
  }
});

describe("the flow page's swap to the scripted step", () => {
  it("keeps the header the respondent opened before hydration", () => {
    let served: HTMLDetailsElement | undefined;
    const container = hydrateAfter((markup) => {
      served = appearancePanel(markup);
      served.open = true;
    });

    expect(container.querySelector('[data-testid="primary-action"]')).not.toBeNull();
    expect(appearancePanel(container)).toBe(served);
    expect(appearancePanel(container).open).toBe(true);
    expect(container.querySelector('[data-testid="progress"]')?.textContent).toBe(
      t("progress.step", { current: 1, total: 3 }),
    );
  });

  it("applies an appearance choice made before hydration", () => {
    const container = hydrateAfter((markup) => {
      radio(markup, "mode", "hc").checked = true;
      radio(markup, "textSize", "150").checked = true;
      fontSelect(markup).value = "atkinson";
    });

    expect(container.querySelector('[data-testid="primary-action"]')).not.toBeNull();
    expect(radio(container, "mode", "hc").checked).toBe(true);
    expect(radio(container, "textSize", "150").checked).toBe(true);
    expect(radio(container, "mode", "hc").closest("label")?.dataset.selected).toBe("true");
    expect(document.documentElement.classList.contains("hc")).toBe(true);
    expect(document.cookie).toContain(`${MODE_COOKIE}=hc`);
    expect(document.cookie).toContain(`${TEXT_SIZE_COOKIE}=150`);
    expect(fontSelect(container).value).toBe("atkinson");
    expect(document.documentElement.classList.contains("font-atkinson")).toBe(true);
    expect(document.cookie).toContain(`${FONT_COOKIE}=atkinson`);
  });

  it("asks the browser not to restore the panel's fields on reload", () => {
    const container = hydrateAfter(() => {});
    const form = container.querySelector("form.qcms-appearance__panel");
    expect(form?.getAttribute("autocomplete")).toBe("off");
  });
});
