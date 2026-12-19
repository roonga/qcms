import type { ReactNode } from "react";

import { ScreenSubject } from "@/components/agent/screen-subject";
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
    <>
      <ScreenSubject name={await formTitleSubject(formId)} />
      {children}
    </>
  );
}
