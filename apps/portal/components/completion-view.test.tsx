import { render, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AppearanceProvider, type AppearanceState } from "@/components/appearance-context";
import { CompletionView } from "@/components/completion-view";
import { LocaleProvider } from "@/components/locale-context";
import { t } from "@/lib/i18n/en";
import { DEFAULT_LOCALE, formatDateTime } from "@/lib/i18n/format";

vi.mock("next/navigation", () => ({
  usePathname: () => "/done",
  useSearchParams: () => new URLSearchParams(),
}));

const SUBMITTED_AT = "2026-08-02T23:30:00.000Z";
const CONTENT_HASH = "f1c9a0b7e4d25836";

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
  basePath: "",
};

const originalZone = process.env.TZ;

afterEach(() => {
  if (originalZone === undefined) delete process.env.TZ;
  else process.env.TZ = originalZone;
});

function completionIn(
  zone: string,
  locale?: string,
): { readonly view: HTMLElement; readonly close: () => void } {
  process.env.TZ = zone;
  const tree: ReactNode = (
    <AppearanceProvider value={APPEARANCE}>
      <CompletionView submittedAt={SUBMITTED_AT} contentHash={CONTENT_HASH} />
    </AppearanceProvider>
  );
  const { container, unmount } = render(
    locale === undefined ? <>{tree}</> : <LocaleProvider locale={locale}>{tree}</LocaleProvider>,
  );
  return { view: container, close: unmount };
}

function submittedText(view: HTMLElement): string {
  return within(view).getByTestId("submitted-at").textContent ?? "";
}

describe("the completion view", () => {
  it("names the submission in the catalogue's words", () => {
    const { view } = completionIn("UTC");
    expect(within(view).getByRole("heading", { level: 1 }).textContent).toBe(t("completion.title"));
    expect(view.textContent).toContain(t("completion.body"));
    expect(view.textContent).toContain(t("completion.submittedAt"));
    expect(view.textContent).toContain(t("completion.reference"));
  });

  it("prints the reference verbatim, so a respondent can quote it back", () => {
    const { view } = completionIn("UTC");
    expect(within(view).getByTestId("content-hash").textContent).toBe(CONTENT_HASH);
  });

  it("carries the instant as a machine-readable time beside the respondent's reading of it", () => {
    const { view } = completionIn("Australia/Sydney");
    const time = within(view).getByTestId("submitted-at").querySelector("time");
    expect(time?.getAttribute("datetime")).toBe(SUBMITTED_AT);
    expect(submittedText(view)).toBe(
      formatDateTime(SUBMITTED_AT, { locale: DEFAULT_LOCALE, timeZone: "Australia/Sydney" }),
    );
    // The separator before the zone name is whichever space the locale's formatter picks.
    expect(submittedText(view)).toMatch(/^3 Aug 2026, 09:30\s(AEST|GMT\+10)$/u);
  });

  it("reads the instant in the respondent's own zone, east and west of the date line", () => {
    const sydney = completionIn("Australia/Sydney");
    expect(submittedText(sydney.view)).toContain("3 Aug 2026");
    sydney.close();
    const losAngeles = completionIn("America/Los_Angeles");
    expect(submittedText(losAngeles.view)).toContain("2 Aug 2026");
  });

  it("formats the day in the deployment locale, never the browser's", () => {
    const german = completionIn("UTC", "de-DE");
    expect(submittedText(german.view)).toBe("2. Aug. 2026, 23:30 UTC");
    german.close();
    const british = completionIn("UTC");
    expect(submittedText(british.view)).toBe("2 Aug 2026, 23:30 UTC");
  });
});
