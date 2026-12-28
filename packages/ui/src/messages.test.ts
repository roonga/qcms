import { describe, expect, it } from "vitest";

import { createTranslator, formatMessage, isMessageTemplate } from "./messages.ts";

const CATALOG = {
  plain: "Step {current} of {total}",
  plural: "{count, plural, one {{count} question} other {{count} questions}}",
  apostrophe: "The form's name",
  tag: "Press <b>Continue</b>",
  broken: "An {unclosed",
  product: "Welcome to {product}",
} as const;

describe("a translator over one catalog", () => {
  const t = createTranslator(CATALOG, "en", { product: "QCMS" });

  it("fills plain arguments, writing a number as typed", () => {
    expect(t("plain", { current: 1000, total: 2.5 })).toBe("Step 1000 of 2.5");
  });

  it("picks the plural form the catalog's language asks for", () => {
    expect(t("plural", { count: 1 })).toBe("1 question");
    expect(t("plural", { count: 0 })).toBe("0 questions");
    expect(t("plural", { count: 1000 })).toBe("1000 questions");
  });

  it("leaves a missing plain argument as its placeholder", () => {
    expect(t("plain", { current: 2 })).toBe("Step 2 of {total}");
  });

  it("reads apostrophes and angle brackets as text", () => {
    expect(t("apostrophe")).toBe("The form's name");
    expect(t("tag")).toBe("Press <b>Continue</b>");
  });

  it("returns a template it cannot parse as written", () => {
    expect(t("broken")).toBe("An {unclosed");
  });

  it("fills defaults a call does not pass, and lets a call override them", () => {
    expect(t("product")).toBe("Welcome to QCMS");
    expect(t("product", { product: "Forms" })).toBe("Welcome to Forms");
  });

  it("is swapped by handing it another catalog of the same keys", () => {
    const other = createTranslator(
      {
        ...CATALOG,
        plural:
          "{count, plural, one {{count} pytanie} few {{count} pytania} many {{count} pytań} other {{count} pytania}}",
      },
      "pl",
    );
    expect([1, 2, 5, 22].map((count) => other("plural", { count }))).toEqual([
      "1 pytanie",
      "2 pytania",
      "5 pytań",
      "22 pytania",
    ]);
  });
});

describe("formatting one template", () => {
  it("formats outside a catalog", () => {
    expect(formatMessage("Clear answer: {label}", "en", { label: "Colour" })).toBe(
      "Clear answer: Colour",
    );
  });

  it("never expands a value as a pattern", () => {
    expect(formatMessage("Remove {label}?", "en", { label: "{x} $& '{" })).toBe(
      "Remove {x} $& '{?",
    );
  });
});

describe("checking a template", () => {
  it("accepts ICU MessageFormat and refuses what does not parse", () => {
    expect(isMessageTemplate(CATALOG.plural, "en")).toBe(true);
    expect(isMessageTemplate(CATALOG.broken, "en")).toBe(false);
  });
});
