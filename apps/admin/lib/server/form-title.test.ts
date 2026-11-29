import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DraftForm, FormDetail } from "../forms/types.ts";
import type { LocalizedText } from "../questions/types.ts";

import type { ApiResult } from "./api-result.ts";

const mocks = vi.hoisted(() => ({
  getForm: vi.fn<() => Promise<ApiResult<FormDetail>>>(),
}));

vi.mock("./session.ts", () => ({
  requireAdminSession: () => Promise.resolve({ token: "tok", userId: "usr_1" }),
}));
vi.mock("./forms.ts", () => ({ getForm: mocks.getForm }));

const { formTitleSubject, operationsTitleSubject } = await import("./form-title.ts");

const FORM_ID = "frm_patient_onboarding";
const SLUG = "patient-onboarding";

function draft(title: LocalizedText, defaultLocale: string): DraftForm {
  return { formId: FORM_ID, defaultLocale, title, steps: [], rules: [] };
}

function read(
  title: LocalizedText | null,
  defaultLocale = "en",
): ApiResult<FormDetail> {
  const detail = {
    formId: FORM_ID,
    slug: SLUG,
    defaultLocale,
    draft: title === null ? null : draft(title, defaultLocale),
  };
  return { ok: true, data: detail as FormDetail };
}

describe("the form a tab title names", () => {
  beforeEach(() => {
    mocks.getForm.mockReset();
  });

  it("is the draft's title in the Forms area", async () => {
    mocks.getForm.mockResolvedValue(read({ en: "Patient onboarding" }));
    expect(await formTitleSubject(FORM_ID)).toBe("Patient onboarding");
  });

  it("falls back to the slug when the form carries no draft", async () => {
    mocks.getForm.mockResolvedValue(read(null));
    expect(await formTitleSubject(FORM_ID)).toBe(SLUG);
  });

  it("falls back to the slug when the draft is unnamed", async () => {
    mocks.getForm.mockResolvedValue(read({ en: "   " }));
    expect(await formTitleSubject(FORM_ID)).toBe(SLUG);
  });

  it("reads the title in the form's own default locale", async () => {
    mocks.getForm.mockResolvedValue(read({ en: "Intake", fr: "Admission" }, "fr"));
    expect(await formTitleSubject(FORM_ID)).toBe("Admission");
  });

  it("is the slug in Operations, which is what that rail and trail show", async () => {
    mocks.getForm.mockResolvedValue(read({ en: "Patient onboarding" }));
    expect(await operationsTitleSubject(FORM_ID)).toBe(SLUG);
  });

  it("stands the route id in when the form read is refused", async () => {
    mocks.getForm.mockResolvedValue({ ok: false, code: "FORBIDDEN", message: "no", issues: [] });
    expect(await formTitleSubject(FORM_ID)).toBe(FORM_ID);
    expect(await operationsTitleSubject(FORM_ID)).toBe(FORM_ID);
  });
});
