import { afterEach, describe, expect, it, vi } from "vitest";

import { builderHrefFor } from "./builder-entry.ts";

const FORM = { formId: "frm_one", canWriteDraft: true, workflow: undefined } as const;

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the builder side of a form screen's two-way switch", () => {
  it("is the form's builder with the flag on and a caller who may build it", () => {
    vi.stubEnv("QCMS_FLAG_AGENT_AUTHORING", "fake");
    expect(builderHrefFor(FORM)).toBe("/forms/frm_one/build");
  });

  it("is absent with the flag off", () => {
    vi.stubEnv("QCMS_FLAG_AGENT_AUTHORING", "");
    expect(builderHrefFor(FORM)).toBeUndefined();
  });

  it("is absent where the caller may not write the draft, or a review-only workflow holds it", () => {
    vi.stubEnv("QCMS_FLAG_AGENT_AUTHORING", "fake");
    expect(builderHrefFor({ ...FORM, canWriteDraft: false })).toBeUndefined();
    expect(
      builderHrefFor({
        ...FORM,
        workflow: { enabled: true, canEdit: false, canPublish: false },
      } as never),
    ).toBeUndefined();
  });
});
