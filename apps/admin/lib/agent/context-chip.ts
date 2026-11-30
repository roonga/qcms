import { t, type MessageKey } from "../i18n/en";

import type { AgentScreen, ResolvedScreen } from "./screens";

/** Name screen-specific context and omitted respondent answers so the operator can see what each turn shares. */
const CHIPS: Readonly<Record<AgentScreen, MessageKey>> = {
  "/forms": "agent.context.forms",
  "/forms/new": "agent.context.forms.new",
  "/forms/[formId]": "agent.context.form.draft",
  "/forms/[formId]/rules": "agent.context.form.rules",
  "/forms/[formId]/preview": "agent.context.form.preview",
  "/forms/[formId]/versions": "agent.context.form.versions",
  "/forms/[formId]/versions/[version]": "agent.context.form.version",
  "/forms/[formId]/publish": "agent.context.form.publish",
  "/forms/[formId]/move": "agent.context.form.move",
  "/operations/forms/[formId]/links": "agent.context.form.links",
  "/operations/forms/[formId]/webhooks": "agent.context.form.webhooks",
  "/operations/forms/[formId]/responses": "agent.context.form.responses",
  "/operations/forms/[formId]/responses/[sessionId]": "agent.context.form.response",
  "/operations/forms/[formId]/availability": "agent.context.form.availability",
  "/operations/forms/[formId]/erase": "agent.context.form.erase",
  "/questions": "agent.context.questions",
  "/questions/new": "agent.context.questions.new",
  "/questions/[questionId]": "agent.context.question",
  "/me/access": "agent.context.access",
  "/operations": "agent.context.operations",
  "/responses": "agent.context.responses",
  "/responses/erasures": "agent.context.erasures",
  "/settings": "agent.context.settings",
  "/site/accounts": "agent.context.site.accounts",
  "/site/accounts/new": "agent.context.site.newAccount",
  "/site/accounts/[accountId]": "agent.context.site.account",
  "/site/administrators": "agent.context.site.administrators",
  "/site/approval-requests": "agent.context.site.approvalRequests",
  "/site/audit": "agent.context.site.audit",
  "/site/shared-library": "agent.context.site.library",
  "/webhooks": "agent.context.webhooks",
  "/workspaces": "agent.context.workspaces",
  "/workspaces/all": "agent.context.workspaces.all",
  "/workspaces/new": "agent.context.workspaces.new",
  "/workspaces/[workspaceId]/members": "agent.context.workspace.members",
  "/workspaces/[workspaceId]/access-groups": "agent.context.workspace.accessGroups",
  "/workspaces/[workspaceId]/settings": "agent.context.workspace.settings",
  "/workspaces/[workspaceId]/audit": "agent.context.workspace.audit",
  "/workspaces/[workspaceId]/assistant-actions": "agent.context.workspace.assistantActions",
  "/workspaces/[workspaceId]/archive": "agent.context.workspace.archive",
};

/**
 * The title a workspace screen carries when the dock has no workspace name to show. A workspace id
 * is opaque, so printing it names nothing a reader can use; a form or question id is built from what
 * the author typed and still reads as the thing it names.
 */
const WORKSPACE_TITLES: Partial<Record<AgentScreen, MessageKey>> = {
  "/workspaces/[workspaceId]/members": "membership.members.heading",
  "/workspaces/[workspaceId]/access-groups": "membership.groups.heading",
  "/workspaces/[workspaceId]/settings": "membership.settings.heading",
  "/workspaces/[workspaceId]/audit": "membership.audit.heading",
  "/workspaces/[workspaceId]/assistant-actions": "membership.audit.heading",
  "/workspaces/[workspaceId]/archive": "membership.archive.heading",
};

export function contextChipKey(screen: AgentScreen): MessageKey {
  return CHIPS[screen];
}

/** Only the builder knows a subject title locally; other screens use route IDs because the API does not send context facts back. */
export function contextChipLabel(resolved: ResolvedScreen | undefined, subject?: string): string {
  if (resolved === undefined) return t("agent.context.none");
  const { params } = resolved;
  const named = subject !== undefined && subject.trim() !== "" ? subject.trim() : undefined;
  const title = WORKSPACE_TITLES[resolved.screen];
  if (named === undefined && title !== undefined) return t(title);
  const id = params.formId ?? params.questionId ?? params.workspaceId ?? "";
  return t(contextChipKey(resolved.screen), {
    subject: named ?? id,
    version: params.version ?? "",
    session: params.sessionId ?? "",
  });
}
