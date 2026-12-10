import type { ReactNode } from "react";

import { FormTabs } from "@/components/forms/form-tabs";

export default async function FormLayout({
  params,
  children,
}: {
  readonly params: Promise<{ formId: string }>;
  readonly children: ReactNode;
}) {
  const { formId } = await params;
  return <FormTabs formId={formId}>{children}</FormTabs>;
}
