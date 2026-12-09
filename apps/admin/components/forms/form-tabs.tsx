"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { Tab, TabList, TabPanel, Tabs } from "@/components/kit";
import { FORM_TABS, formTabHref, formTabOf } from "@/lib/forms/form-tabs";
import { t } from "@/lib/i18n/en";

/** One form's authoring screens as tabs. Each tab is an address, so the address says which is selected. */
export function FormTabs({
  formId,
  children,
}: {
  readonly formId: string;
  readonly children: ReactNode;
}) {
  const current = formTabOf(usePathname());
  if (current === undefined) return <>{children}</>;
  return (
    <Tabs selectedKey={current} keyboardActivation="manual" className="flex min-w-0 flex-col gap-6">
      <TabList
        aria-label={t("forms.tabs")}
        className="qcms-tabstrip"
        data-testid="qcms-form-tabs"
      >
        {FORM_TABS.map((tab) => (
          <Tab
            key={tab}
            id={tab}
            href={formTabHref(formId, tab)}
            className="qcms-selrow--h"
            data-tab-item={`section:${tab}`}
          >
            {t(`forms.tab.${tab}`)}
          </Tab>
        ))}
      </TabList>
      <TabPanel id={current} className="flex min-w-0 flex-col">
        {children}
      </TabPanel>
    </Tabs>
  );
}
