import { RailFrame, RailTree } from "@/components/rail-frame";
import { t } from "@/lib/i18n/en";
import { MY_ACCESS_PATH, SETTINGS_PATH } from "@/lib/shell/modes";

export type AccountScreen = "account" | "access";

/** The Account area rail: My account and My access, the same two rows on both screens. */
export function AccountRail({ current }: { readonly current: AccountScreen }) {
  return (
    <RailFrame
      subject={t("account.menuLabel")}
      testId="qcms-account-rail"
      sections={
        <RailTree
          heading={t("account.menuLabel")}
          items={[
            {
              key: "section:account",
              href: SETTINGS_PATH,
              label: t("settings.title"),
              icon: "user",
              current: current === "account",
            },
            {
              key: "section:access",
              href: MY_ACCESS_PATH,
              label: t("access.title"),
              icon: "key",
              current: current === "access",
            },
          ]}
        />
      }
    />
  );
}
