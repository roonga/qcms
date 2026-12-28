import { describe, expect, it } from "vitest";

import { createTranslator, isMessageTemplate } from "@roonga/qcms-ui/messages";

import { CATALOG, messages, t, type MessageKey, type PortalCatalog } from "./index.ts";

const keys = Object.keys(messages) as MessageKey[];

describe("the portal catalog", () => {
  it("is one ICU MessageFormat template per key, and the page declares its language", () => {
    expect(keys.length).toBeGreaterThan(100);
    expect(keys.filter((key) => !isMessageTemplate(messages[key], CATALOG.language))).toEqual([]);
    expect(CATALOG.language).toBe("en");
  });

  it("counts in the catalog's plural forms rather than comparing with one", () => {
    expect(t("announce.branchAdded", { count: 1 })).toBe("1 question was added below.");
    expect(t("announce.branchAdded", { count: 0 })).toBe("0 questions were added below.");
    expect(t("announce.totalChanged", { total: 1 })).toBe("This form now has 1 step.");
    expect(t("announce.totalChanged", { total: 21 })).toBe("This form now has 21 steps.");
  });

  it("is swapped whole: a catalog with the same keys words every message", () => {
    const pseudo: PortalCatalog = Object.fromEntries(
      keys.map((key) => [key, `[${messages[key]}]`]),
    ) as Record<MessageKey, string>;
    const swapped = createTranslator(pseudo, "en");
    expect(swapped("action.continue")).toBe("[Continue]");
    expect(swapped("progress.step", { current: 2, total: 5 })).toBe("[Step 2 of 5]");
  });
});
