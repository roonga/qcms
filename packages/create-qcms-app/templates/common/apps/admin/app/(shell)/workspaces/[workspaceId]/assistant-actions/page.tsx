import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { workspaceSectionTitle } from "@/components/membership/workspace-screen";
import { auditTabHref } from "@/lib/membership/sections";
import { pageMetadata } from "@/lib/page-title";

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<{ workspaceId: string }>;
}): Promise<Metadata> {
  const { workspaceId } = await params;
  return pageMetadata(await workspaceSectionTitle("audit", workspaceId));
}

/** The assistant's actions are the Audit screen's Assistant tab; the old address lands there. */
export default async function WorkspaceAssistantActionsPage({
  params,
}: {
  readonly params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  redirect(auditTabHref(workspaceId, "assistant"));
}
