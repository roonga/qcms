import type { ReactNode } from "react";

import { RailFrame } from "@/components/rail-frame";
import { t } from "@/lib/i18n/en";

/* Forms and Questions have one screen each, which the top bar and the breadcrumb already reach, so
   their rails carry no rows at all: the list's filters are what the rail is for. */

/** The Questions area rail: the question library's own filters. */
export function QuestionsAreaRail({ filters }: { readonly filters: ReactNode }) {
  return (
    <RailFrame
      subject={t("questions.title")}
      menu={t("filters.title")}
      testId="qcms-questions-rail"
      filters={filters}
    />
  );
}

/** The Forms area rail: the form library's own filters. */
export function FormsAreaRail({ filters }: { readonly filters: ReactNode }) {
  return (
    <RailFrame
      subject={t("forms.title")}
      menu={t("filters.title")}
      testId="qcms-forms-rail"
      filters={filters}
    />
  );
}
