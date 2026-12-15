import type { ReactNode } from "react";

import { ScreenSubject } from "@/components/agent/screen-subject";
import { FormTabs } from "@/components/forms/form-tabs";
import { formTitleSubject } from "@/lib/server/form-title";

export default async function FormLayout({
  params,
  children,
}: {
  readonly params: Promise<{ formId: string }>;
  readonly children: ReactNode;
}) {
  const { formId } = await params;
  return (
    <FormTabs formId={formId}>
      <ScreenSubject name={await formTitleSubject(formId)} />
      {children}
    </FormTabs>
  );
}
