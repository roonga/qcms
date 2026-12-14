import { describe, expect, it } from "vitest";

import { messages } from "./i18n/en.js";
import {
  SETTINGS_SECTION_IDS,
  SETTINGS_SECTIONS,
  settingsSectionHeadingId,
} from "./settings-sections.js";

describe("the sections of My account", () => {
  it("carries four sections with unique ids and real catalog keys", () => {
    expect(SETTINGS_SECTIONS).toHaveLength(4);
    expect(new Set(SETTINGS_SECTIONS.map((section) => section.id)).size).toBe(4);
    for (const section of SETTINGS_SECTIONS) {
      expect(messages[section.labelKey], `the ${section.id} section's name`).toBeTruthy();
    }
  });

  it("keeps the published `#change-password` and `#two-factor` anchors", () => {
    expect(SETTINGS_SECTION_IDS.changePassword).toBe("change-password");
    expect(SETTINGS_SECTION_IDS.twoFactor).toBe("two-factor");
  });

  it("puts sessions last, after the two credentials a session is opened with", () => {
    expect(SETTINGS_SECTIONS.at(-1)?.id).toBe(SETTINGS_SECTION_IDS.sessions);
  });

  it("gives each section heading an id of its own, distinct from the fragment", () => {
    expect(settingsSectionHeadingId("account")).toBe("account-heading");
  });
});
