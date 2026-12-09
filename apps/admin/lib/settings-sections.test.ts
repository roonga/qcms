import { describe, expect, it } from "vitest";

import { messages } from "./i18n/en.js";
import {
  SETTINGS_SECTION_IDS,
  SETTINGS_SECTIONS,
  settingsSectionHeadingId,
} from "./settings-sections.js";

describe("the sections of My account", () => {
  it("carries three sections with unique ids and real catalog keys", () => {
    expect(SETTINGS_SECTIONS).toHaveLength(3);
    expect(new Set(SETTINGS_SECTIONS.map((section) => section.id)).size).toBe(3);
    for (const section of SETTINGS_SECTIONS) {
      expect(messages[section.labelKey], `the ${section.id} section's name`).toBeTruthy();
    }
  });

  it("keeps the published `#change-password` and `#two-factor` anchors", () => {
    expect(SETTINGS_SECTION_IDS.changePassword).toBe("change-password");
    expect(SETTINGS_SECTION_IDS.twoFactor).toBe("two-factor");
  });

  it("gives each section heading an id of its own, distinct from the fragment", () => {
    expect(settingsSectionHeadingId("account")).toBe("account-heading");
  });
});
