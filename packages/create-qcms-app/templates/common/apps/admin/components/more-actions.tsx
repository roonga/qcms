"use client";

import { Menu } from "@/components/kit";
import { menuClasses } from "@/components/menu-slots";
import { t } from "@/lib/i18n/en";

export interface MoreActionLink {
  readonly id: string;
  readonly label: string;
  readonly href: string;
  /** Destructive or irreversible: drawn in the danger colour, never colour alone since it names its act. */
  readonly danger?: boolean;
}

/** A heading row's "More actions" menu: rare and destructive sub-actions, each opening its own screen. */
export function MoreActions({ items }: { readonly items: readonly MoreActionLink[] }) {
  if (items.length === 0) return null;
  return (
    <Menu
      triggerLabel={t("action.moreActions")}
      menuLabel={t("action.moreActions")}
      classNames={menuClasses("qcms-menu-trigger")}
      items={items.map((item) => ({
        id: item.id,
        href: item.href,
        textValue: item.label,
        label:
          item.danger === true ? (
            <span className="qcms-menu__item--danger">{item.label}</span>
          ) : (
            item.label
          ),
      }))}
    />
  );
}
