import { describe, expect, it } from "vitest";

import { formDisplayName, issueCountLabel } from "./form-name.ts";

describe("what the Forms area calls a form", () => {
  it("prefers what the author called the form over how it is addressed", () => {
    expect(formDisplayName("Life insurance", "life")).toBe("Life insurance");
  });

  it("falls back to the slug for a form nobody has named yet", () => {
    expect(formDisplayName("", "life")).toBe("life");
    expect(formDisplayName("   ", "life"), "whitespace is not a name").toBe("life");
  });

  it("counts issues in the singular and the plural", () => {
    expect(issueCountLabel(1)).toBe("1 issue");
    expect(issueCountLabel(3)).toBe("3 issues");
  });
});
