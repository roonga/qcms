import { RailCrumbsOnly } from "@/components/rail-frame";
import { RememberWorkspace } from "@/components/shell/shell-chrome";
import { secureCookies } from "@/lib/server/config";
import { formTitleSubject } from "@/lib/server/form-title";
import { getForm } from "@/lib/server/forms";
import { requireAdminSession } from "@/lib/server/session";

/* Inside one form there is no rail: its screens are tabs, and this slot draws the breadcrumb alone. */
export async function FormRailSlot({ params }: { readonly params: Promise<{ formId: string }> }) {
  const session = await requireAdminSession();
  const { formId } = await params;
  const detail = await getForm(session, formId);
  if (!detail.ok) return <RailCrumbsOnly />;
  return (
    <>
      <RememberWorkspace workspaceId={detail.data.workspaceId} secureCookies={secureCookies()} />
      <RailCrumbsOnly crumbs={{ form: await formTitleSubject(formId) }} />
    </>
  );
}
