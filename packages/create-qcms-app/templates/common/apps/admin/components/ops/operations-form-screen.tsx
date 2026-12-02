import type { ReactNode } from "react";

import { OperationsFormTabs } from "@/components/ops/operations-form-tabs";
import { shownEnvironment } from "@/lib/environment";
import { heldFormContexts, offeredFormContexts, type FormContext } from "@/lib/ops/form-contexts";
import { resolvedEnvironment } from "@/lib/server/environments";
import { formCellsHeld } from "@/lib/server/operations";
import { requireAdminSession } from "@/lib/server/session";

/**
 * One form's operational screens behind their tabs: the contexts this caller holds, because
 * this mode reads one environment and authoring edits a shared draft. The rule is the
 * Operations row's own, so a response viewer arriving from a row meets the same one context.
 */
export async function OperationsFormScreen({
  formId,
  current,
  children,
}: {
  readonly formId: string;
  readonly current: FormContext;
  readonly children: ReactNode;
}) {
  const session = await requireAdminSession();
  const environment = shownEnvironment(await resolvedEnvironment(session));
  const held =
    environment === undefined
      ? []
      : heldFormContexts(await formCellsHeld(session, formId, environment));
  return (
    <OperationsFormTabs
      formId={formId}
      current={current}
      contexts={offeredFormContexts(current, held)}
    >
      {children}
    </OperationsFormTabs>
  );
}
