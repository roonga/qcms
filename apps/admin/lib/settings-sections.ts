import type { MessageKey } from "./i18n/index.ts";

/** A section of My account: a heading on the one page, with its id the published fragment. */
export interface SettingsSection {
  readonly id: SettingsSectionId;
  readonly labelKey: MessageKey;
}

export const SETTINGS_SECTION_IDS = {
  account: "account",
  changePassword: "change-password",
  twoFactor: "two-factor",
  recoveryCodes: "recovery-codes",
  sessions: "sessions",
} as const;

export type SettingsSectionId = (typeof SETTINGS_SECTION_IDS)[keyof typeof SETTINGS_SECTION_IDS];

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { id: SETTINGS_SECTION_IDS.account, labelKey: "settings.account" },
  { id: SETTINGS_SECTION_IDS.changePassword, labelKey: "settings.passwordTitle" },
  { id: SETTINGS_SECTION_IDS.twoFactor, labelKey: "settings.twoFactorTitle" },
  { id: SETTINGS_SECTION_IDS.recoveryCodes, labelKey: "settings.recoveryCodesTitle" },
  { id: SETTINGS_SECTION_IDS.sessions, labelKey: "settings.sessionsTitle" },
];

export const SETTINGS_HEADING_ID = "settings-page-heading";

export function settingsSectionHeadingId(id: SettingsSectionId): string {
  return `${id}-heading`;
}
