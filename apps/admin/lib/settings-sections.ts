import type { MessageKey } from "./i18n/en.ts";

/** A section of My account: a heading on the one page, with its id the published fragment. */
export interface SettingsSection {
  readonly id: SettingsSectionId;
  readonly labelKey: MessageKey;
}

export const SETTINGS_SECTION_IDS = {
  account: "account",
  // eslint-disable-next-line sonarjs/no-hardcoded-passwords -- a URL fragment, not a credential
  changePassword: "change-password",
  twoFactor: "two-factor",
} as const;

export type SettingsSectionId = (typeof SETTINGS_SECTION_IDS)[keyof typeof SETTINGS_SECTION_IDS];

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { id: SETTINGS_SECTION_IDS.account, labelKey: "settings.account" },
  { id: SETTINGS_SECTION_IDS.changePassword, labelKey: "settings.passwordTitle" },
  { id: SETTINGS_SECTION_IDS.twoFactor, labelKey: "settings.twoFactorTitle" },
];

export const SETTINGS_HEADING_ID = "settings-page-heading";

export function settingsSectionHeadingId(id: SettingsSectionId): string {
  return `${id}-heading`;
}
