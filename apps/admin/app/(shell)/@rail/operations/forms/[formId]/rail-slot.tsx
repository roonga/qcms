import { railListsForm } from "@/lib/ops/operations-forms";
import { getForm } from "@/lib/server/forms";
import { requireAdminSession } from "@/lib/server/session";
import { currentWorkspaceId } from "@/lib/server/workspace-context";

import { OperationsAreaRail } from "../../area-rail";

/**
 * The rail beside one form's operational screens: the area's own, with this form's row marked.
 * The form read may be refused, since a caller with `response: read` and no `form: read` still
 * reaches that form's responses, so the id stands in for the name.
 */
export async function OperationsFormRailSlot({
  params,
  searchParams,
}: {
  readonly params: Promise<{ formId: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireAdminSession();
  const { formId } = await params;
  const [detail, workspaceId] = await Promise.all([
    getForm(session, formId),
    currentWorkspaceId(session),
  ]);
  return (
    <OperationsAreaRail
      searchParams={searchParams}
      currentForm={{
        formId,
        name: detail.ok ? detail.data.slug : formId,
        inWorkspace: railListsForm(workspaceId, detail.ok ? detail.data.workspaceId : undefined),
      }}
    />
  );
}
