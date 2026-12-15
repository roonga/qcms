import type { ReactNode } from "react";

import { ScreenSubject } from "@/components/agent/screen-subject";
import { OperationsFormTabs } from "@/components/ops/operations-form-tabs";
import { shownEnvironment } from "@/lib/environment";
import { heldFormContexts } from "@/lib/ops/form-contexts";
import { resolvedEnvironment } from "@/lib/server/environments";
import { operationsTitleSubject } from "@/lib/server/form-title";
import { formCellsHeld } from "@/lib/server/operations";
import { requireAdminSession } from "@/lib/server/session";

/**
 * The tabs above every operational screen of one form: the contexts this caller holds,
 * because this mode reads one environment and authoring edits a shared draft. The rule is
 * the Operations row's own, so a response viewer arriving from a row meets the same one
 * context there and here.
 */
export default async function OperationsFormLayout({
  params,
  children,
}: {
  readonly params: Promise<{ formId: string }>;
  readonly children: ReactNode;
}) {
  const session = await requireAdminSession();
  const { formId } = await params;
  const environment = shownEnvironment(await resolvedEnvironment(session));
  const cells = environment === undefined ? [] : await formCellsHeld(session, formId, environment);
  return (
    <OperationsFormTabs formId={formId} held={heldFormContexts(cells)}>
      <ScreenSubject name={await operationsTitleSubject(formId)} />
      {children}
    </OperationsFormTabs>
  );
}
