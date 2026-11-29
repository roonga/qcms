"use client";

import type { ReactNode } from "react";

import { Tab, TabList, TabPanel, Tabs } from "@/components/kit";
import { t } from "@/lib/i18n/en";
import { AUDIT_TABS, type AuditTab } from "@/lib/membership/sections";

/** The Audit screen's Access and Assistant tabs. Each tab is an address, so a tab reloads its rows. */
export function AuditTabs({
  selected,
  hrefs,
  children,
}: {
  readonly selected: AuditTab;
  readonly hrefs: Readonly<Record<AuditTab, string>>;
  readonly children: ReactNode;
}) {
  return (
    <Tabs
      selectedKey={selected}
      keyboardActivation="manual"
      className="flex min-w-0 flex-col gap-4"
    >
      <TabList aria-label={t("membership.audit.tabs")} className="qcms-audittabs">
        {AUDIT_TABS.map((tab) => (
          <Tab key={tab} id={tab} href={hrefs[tab]} className="qcms-audittab">
            {t(tab === "access" ? "membership.audit.tab.access" : "membership.audit.tab.assistant")}
          </Tab>
        ))}
      </TabList>
      <TabPanel id={selected} className="flex min-w-0 flex-col gap-4">
        {children}
      </TabPanel>
    </Tabs>
  );
}
