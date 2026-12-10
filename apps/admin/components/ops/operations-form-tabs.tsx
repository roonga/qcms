"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { Tab, TabList, TabPanel, Tabs } from "@/components/kit";
import { t } from "@/lib/i18n/en";
import {
  formContextHref,
  formContextOf,
  formTabContext,
  offeredFormContexts,
  type FormContext,
} from "@/lib/ops/form-contexts";

/**
 * One form's operational screens as tabs. Each tab is an address, so a tab loads its own
 * screen, and the address says which one is selected: the layout above these screens is
 * drawn once and never learns which of them it wrapped.
 */
export function OperationsFormTabs({
  formId,
  held,
  children,
}: {
  readonly formId: string;
  /** The contexts this caller's cells admit. The screen being served is drawn whatever it says. */
  readonly held: readonly FormContext[];
  readonly children: ReactNode;
}) {
  const served = formContextOf(usePathname());
  if (served === undefined) return <>{children}</>;
  const offered = offeredFormContexts(served, held);
  if (offered.length === 0) return <>{children}</>;
  const current = formTabContext(served);
  return (
    <Tabs selectedKey={current} keyboardActivation="manual" className="flex min-w-0 flex-col gap-6">
      <TabList
        aria-label={t("operations.form.tabs")}
        className="qcms-tabstrip"
        data-testid="qcms-operations-form-tabs"
      >
        {offered.map((context) => (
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
