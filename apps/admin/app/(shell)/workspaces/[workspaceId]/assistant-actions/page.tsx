import { redirect } from "next/navigation";

import { auditTabHref } from "@/lib/membership/sections";

/** The assistant's actions are the Audit screen's Assistant tab; the old address lands there. */
export default async function WorkspaceAssistantActionsPage({
  params,
}: {
  readonly params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  redirect(auditTabHref(workspaceId, "assistant"));
}
