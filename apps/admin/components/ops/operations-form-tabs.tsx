"use client";

import type { ReactNode } from "react";

import { Tab, TabList, TabPanel, Tabs } from "@/components/kit";
import { t } from "@/lib/i18n/en";
import { formContextHref, type FormContext } from "@/lib/ops/form-contexts";

/** One form's operational screens as tabs. Each tab is an address, so a tab loads its own screen. */
export function OperationsFormTabs({
  formId,
  current,
  contexts,
  children,
}: {
  readonly formId: string;
  readonly current: FormContext;
  /** The contexts to offer, in the order the tabs draw them. */
  readonly contexts: readonly FormContext[];
  readonly children: ReactNode;
}) {
  return (
    <Tabs selectedKey={current} keyboardActivation="manual" className="flex min-w-0 flex-col gap-6">
      <TabList
        aria-label={t("operations.form.tabs")}
        className="qcms-tabstrip"
        data-testid="qcms-operations-form-tabs"
      >
        {contexts.map((context) => (
          <Tab
            key={context}
            id={context}
            href={formContextHref(formId, context)}
            className="qcms-selrow--h"
            data-tab-item={`section:${context}`}
          >
            {t(`forms.tab.${context}`)}
          </Tab>
        ))}
      </TabList>
      <TabPanel id={current} className="flex min-w-0 flex-col">
        {children}
      </TabPanel>
    </Tabs>
  );
}
