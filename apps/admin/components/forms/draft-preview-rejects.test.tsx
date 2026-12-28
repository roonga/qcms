import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DraftPreview } from "./draft-preview.tsx";
import type { DraftForm } from "../../lib/forms/types.ts";
import { t } from "../../lib/i18n/index.ts";
import { unexpected } from "../../lib/ops/unexpected.ts";

const DRAFT: DraftForm = {
  formId: "form-1",
  defaultLocale: "en",
  title: { en: "Intake" },
  steps: [{ stepId: "step-1", title: { en: "About you" }, items: [] }],
  rules: [],
};

describe("a rejected draft preview", () => {
  it("says the preview failed rather than leaving the pane on loading", async () => {
    render(
      <DraftPreview
        draft={DRAFT}
        defaultTheme="slate"
        preview={() => Promise.reject(new TypeError("fetch failed"))}
      />,
    );

    expect(
      await screen.findByText(t("forms.preview.failed", { message: unexpected() })),
    ).toBeTruthy();
    expect(screen.queryByText(t("forms.preview.loading"))).toBeNull();
  });

  it("says an empty draft has no steps, and asks the API nothing", async () => {
    const preview = vi.fn(() => Promise.reject(new Error("an empty draft is never sent")));
    render(<DraftPreview draft={{ ...DRAFT, steps: [] }} defaultTheme="slate" preview={preview} />);

    expect(await screen.findByTestId("qcms-preview-no-steps")).toHaveProperty(
      "textContent",
      t("forms.preview.noSteps"),
    );
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(preview).not.toHaveBeenCalled();
    expect(screen.queryByTestId("qcms-preview-rejected")).toBeNull();
  });
});
