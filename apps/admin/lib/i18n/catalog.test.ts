import { isMessageTemplate } from "@roonga/qcms-ui/messages";
import { describe, expect, it } from "vitest";

import { CATALOG, messages, t, type MessageKey } from "./index.ts";

const keys = Object.keys(messages) as MessageKey[];

describe("the admin catalog as ICU MessageFormat", () => {
  it("parses every template, so a translator's copy is checked the same way", () => {
    expect(keys.filter((key) => !isMessageTemplate(messages[key], CATALOG.language))).toEqual([]);
  });

  it("selects a plural form per count, not per a comparison with one", () => {
    expect(t("questions.total", { count: 1 })).toBe("1 question");
    expect(t("questions.total", { count: 2 })).toBe("2 questions");
    expect(t("filters.active", { count: 1 })).toBe("1 active");
    expect(t("questions.panel.constraintUnitDays", { count: 1 })).toBe("1 day");
  });

  it("still fills the product name a call does not pass", () => {
    expect(t("app.pageTitle", { page: "Forms" })).toBe("Forms - QCMS");
  });
});
