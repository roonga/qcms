"use client";

import { Menu } from "@/components/kit";
import { MENU_SURFACE } from "@/components/menu-slots";
import { environmentLabel } from "@/lib/environment";
import { DEFAULT_LOCALE, formatList } from "@/lib/i18n/format";
import { t } from "@/lib/i18n/en";

/**
 * A group's environment set: the chosen names as chips, and a menu of every environment the
 * installation has. There is no value meaning all of them, so nothing is chosen to begin with.
 * A caller turns it off through the disabled fieldset it sits in, which the trigger inherits.
 */
export function EnvironmentSelect({
  environments,
  chosen,
  onChange,
}: {
  readonly environments: readonly string[];
  readonly chosen: readonly string[];
  readonly onChange: (next: readonly string[]) => void;
}) {
  const picked = environments.filter((environment) => chosen.includes(environment));
  return (
    <Menu
      triggerLabel={
        picked.length === 0
          ? t("membership.groups.environmentsNone")
          : t("membership.groups.environmentsChosen", {
              environments: formatList(picked.map(environmentLabel), DEFAULT_LOCALE),
            })
      }
      trigger={
        <span className="qcms-envpick__value" data-testid="qcms-environment-chips">
          {picked.length === 0 ? (
            <span className="qcms-envpick__empty">{t("membership.groups.environmentsEmpty")}</span>
          ) : (
            picked.map((environment) => (
              <span
                key={environment}
                className="qcms-envpick__chip"
                title={environmentLabel(environment)}
              >
                {environmentLabel(environment)}
              </span>
            ))
          )}
        </span>
      }
      menuLabel={t("membership.groups.environmentsMenu")}
      classNames={{
        ...MENU_SURFACE,
        trigger: "qcms-envpick",
        item: "qcms-menu__item qcms-menu__item--wrap",
      }}
      selectionMode="multiple"
      selectedKeys={[...picked]}
      onSelectionChange={onChange}
      items={environments.map((environment) => ({
        id: environment,
        label: environmentLabel(environment),
      }))}
    />
  );
}
