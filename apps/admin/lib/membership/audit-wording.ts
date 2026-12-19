/**
 * The words an audit row is read in. The tables store wire vocabulary: a kind such as
 * `access.grant`, a route pattern as the screen, and one opaque id as the detail. Nothing
 * here changes what is stored; it only says what each stored value means.
 */

import type { AgentScreen } from "../agent/screens.ts";
import { environmentLabel } from "../environment.ts";
import { t, tPlural, type MessageKey } from "../i18n/en.ts";

import type { AgentAuditRow } from "./types.ts";

const AUDIT_KINDS: Readonly<Record<string, MessageKey>> = {
  read: "membership.audit.kind.read",
  export: "membership.audit.kind.export",
  erasure: "membership.audit.kind.erasure",
  grant: "membership.audit.kind.grant",
  revoke: "membership.audit.kind.revoke",
  setting: "membership.audit.kind.setting",
  derive: "membership.audit.kind.derive",
  group: "membership.audit.kind.group",
  administrator: "membership.audit.kind.administrator",
  approval: "membership.audit.kind.approval",
  account: "membership.audit.kind.account",
  link: "membership.audit.kind.link",
};

/** The actor a row names when no person did the act, such as the sweep that expires a request. */
export const SYSTEM_ACTOR = "system";

/** Who did an audited act: the system as itself, never as an account or a removed one. */
export function auditActorLabel(row: {
  readonly actor: string;
  readonly actorEmail: string | null;
}): string {
  if (row.actor === SYSTEM_ACTOR) return t("site.audit.system");
  return row.actorEmail ?? t("membership.audit.unknownActor", { actor: row.actor });
}

/** One access-audit act in words; an unfamiliar wire value is shown as it arrived rather than hidden. */
export function auditKindLabel(kind: string): string {
  const key = AUDIT_KINDS[kind];
  return key === undefined ? kind : t(key);
}

/**
 * What a kind's audit row carries as its one `detail`, which is the result field a later step
 * of the same plan may reference. The API's action-kind registry owns the choice; this names it.
 */
type DetailField =
  | "challengeRequired"
  | "count"
  | "deliveryId"
  | "environment"
  | "formId"
  | "linkId"
  | "questionId"
  | "reason"
  | "revision"
  | "teamId"
  | "userId"
  | "version"
  | "webhookId"
  | "workspaceId";

interface ActionWording {
  readonly act: MessageKey;
  readonly detail?: DetailField;
}

const ACTIONS: Readonly<Record<string, ActionWording>> = {
  "form.create": { act: "membership.agentAudit.act.form.create", detail: "formId" },
  "apply-draft": { act: "membership.agentAudit.act.apply-draft" },
  "apply-draft.adopted": { act: "membership.agentAudit.act.apply-draft.adopted" },
  "form.saveDraft": { act: "membership.agentAudit.act.form.saveDraft", detail: "formId" },
  "form.publish": { act: "membership.agentAudit.act.form.publish", detail: "version" },
  "form.release": { act: "membership.agentAudit.act.form.release", detail: "version" },
  "form.settings": {
    act: "membership.agentAudit.act.form.settings",
    detail: "challengeRequired",
  },
  "form.close": { act: "membership.agentAudit.act.form.close", detail: "environment" },
  "form.reopen": { act: "membership.agentAudit.act.form.reopen", detail: "environment" },
  "link.mint": { act: "membership.agentAudit.act.link.mint", detail: "count" },
  "link.revoke": { act: "membership.agentAudit.act.link.revoke", detail: "linkId" },
  "response.erase": { act: "membership.agentAudit.act.response.erase", detail: "reason" },
  "response.unflag": {
    act: "membership.agentAudit.act.response.unflag",
    detail: "environment",
  },
  "response.export": { act: "membership.agentAudit.act.response.export" },
  "webhook.create": { act: "membership.agentAudit.act.webhook.create", detail: "webhookId" },
  "webhook.rotate": { act: "membership.agentAudit.act.webhook.rotate", detail: "webhookId" },
  "webhook.retarget": { act: "membership.agentAudit.act.webhook.retarget", detail: "webhookId" },
  "webhook.reactivate": {
    act: "membership.agentAudit.act.webhook.reactivate",
    detail: "webhookId",
  },
  "webhook.deactivate": {
    act: "membership.agentAudit.act.webhook.deactivate",
    detail: "webhookId",
  },
  "webhook.redeliver": { act: "membership.agentAudit.act.webhook.redeliver", detail: "deliveryId" },
  "question.create": { act: "membership.agentAudit.act.question.create", detail: "questionId" },
  "question.saveDraft": { act: "membership.agentAudit.act.question.saveDraft", detail: "version" },
  "question.publish": { act: "membership.agentAudit.act.question.publish", detail: "version" },
  "question.deprecate": { act: "membership.agentAudit.act.question.deprecate", detail: "version" },
  "question.newVersion": {
    act: "membership.agentAudit.act.question.newVersion",
    detail: "version",
  },
  "access.groupCreate": { act: "membership.agentAudit.act.access.groupCreate", detail: "teamId" },
  "access.groupRemove": { act: "membership.agentAudit.act.access.groupRemove", detail: "teamId" },
  "access.grant": { act: "membership.agentAudit.act.access.grant", detail: "teamId" },
  "access.revoke": { act: "membership.agentAudit.act.access.revoke", detail: "userId" },
  "member.role": { act: "membership.agentAudit.act.member.role", detail: "userId" },
  "workspace.settings": {
    act: "membership.agentAudit.act.workspace.settings",
    detail: "workspaceId",
  },
  "draft.question": { act: "membership.agentAudit.act.draft.question", detail: "revision" },
  "draft.step": { act: "membership.agentAudit.act.draft.step", detail: "revision" },
  "draft.rule": { act: "membership.agentAudit.act.draft.rule", detail: "revision" },
  "draft.copy": { act: "membership.agentAudit.act.draft.copy", detail: "revision" },
  "draft.appearance": { act: "membership.agentAudit.act.draft.appearance", detail: "revision" },
  "draft.undo": { act: "membership.agentAudit.act.draft.undo", detail: "revision" },
};

const DETAIL_LABELS: Readonly<Record<DetailField, MessageKey>> = {
  challengeRequired: "agent.card.arg.challengeRequired",
  count: "agent.card.arg.count",
  deliveryId: "agent.card.arg.deliveryId",
  environment: "agent.card.arg.environment",
  formId: "agent.card.arg.formId",
  linkId: "agent.card.arg.linkId",
  questionId: "agent.card.arg.questionId",
  reason: "agent.card.arg.reason",
  revision: "membership.agentAudit.arg.revision",
  teamId: "agent.card.arg.teamId",
  userId: "agent.card.arg.userId",
  version: "agent.card.arg.version",
  webhookId: "agent.card.arg.webhookId",
  workspaceId: "agent.card.arg.workspaceId",
};

const SCREEN_LABELS: Readonly<Record<AgentScreen, MessageKey>> = {
  "/forms": "nav.forms",
  "/forms/new": "forms.create.title",
  "/forms/[formId]": "forms.tab.builder",
  "/forms/[formId]/rules": "forms.tab.rules",
  "/forms/[formId]/preview": "forms.tab.preview",
  "/forms/[formId]/versions": "forms.tab.versions",
  "/forms/[formId]/versions/[version]": "forms.tab.versions",
  "/forms/[formId]/publish": "forms.tab.publish",
  "/forms/[formId]/move": "forms.tab.move",
  "/operations/forms/[formId]/links": "forms.tab.links",
  "/operations/forms/[formId]/webhooks": "forms.tab.webhooks",
  "/operations/forms/[formId]/responses": "forms.tab.responses",
  "/operations/forms/[formId]/responses/[sessionId]": "forms.tab.responses",
  "/operations/forms/[formId]/availability": "forms.tab.availability",
  "/operations/forms/[formId]/erase": "forms.tab.erase",
  "/questions": "nav.questions",
  "/questions/new": "questions.create.title",
  "/questions/[questionId]": "membership.agentAudit.screen.question",
  "/me/access": "access.title",
  "/operations": "nav.operations",
  "/responses": "nav.operations",
  "/responses/erasures": "operations.queue.erasureLog",
  "/settings": "settings.title",
  "/site/accounts": "site.accounts.title",
  "/site/accounts/new": "site.accounts.new",
  "/site/accounts/[accountId]": "site.accounts.account",
  "/site/administrators": "site.administrators.title",
  "/site/approval-requests": "site.requests.title",
  "/site/audit": "site.audit.title",
  "/site/shared-library": "site.library.title",
  "/webhooks": "operations.queue.deliveryFailures",
  "/workspaces": "membership.area.titleOne",
  "/site/workspaces": "site.workspaces.title",
  "/site/workspaces/new": "site.workspaces.new",
  "/workspaces/[workspaceId]/members": "membership.members.heading",
  "/workspaces/[workspaceId]/access-groups": "membership.groups.heading",
  "/workspaces/[workspaceId]/settings": "membership.settings.heading",
  "/workspaces/[workspaceId]/audit": "membership.audit.heading",
  "/workspaces/[workspaceId]/assistant-actions": "membership.audit.heading",
  "/workspaces/[workspaceId]/archive": "membership.archive.heading",
};

/** Screens a step can name that the dock never resolves, such as the builder's own. */
const OTHER_SCREENS: Readonly<Record<string, MessageKey>> = {
  "/forms/[formId]/build": "membership.agentAudit.screen.build",
  "/forms/new/build": "membership.agentAudit.screen.build",
};

/** One assistant act in words; an unfamiliar kind reads as an unnamed action, never its wire value. */
export function agentActLabel(kind: string): string {
  const wording = ACTIONS[kind];
  return wording === undefined ? t("membership.agentAudit.act.other") : t(wording.act);
}

const BY_SCREEN: Readonly<Record<string, MessageKey>> = { ...SCREEN_LABELS, ...OTHER_SCREENS };

/** The screen a step reached, by the name it carries there; never a route pattern. */
export function agentScreenLabel(screen: string): string {
  const key = BY_SCREEN[screen];
  return t(key ?? "membership.agentAudit.screen.other");
}

/** The names a row's own ids resolve through, read from this workspace's groups, members and items. */
export interface AgentAuditNames {
  readonly groups: ReadonlyMap<string, string>;
  readonly people: ReadonlyMap<string, string>;
  readonly forms?: ReadonlyMap<string, string>;
  readonly questions?: ReadonlyMap<string, string>;
  readonly workspaces?: ReadonlyMap<string, string>;
}

export interface AgentStepDetail {
  readonly label: string;
  readonly value: string;
}

export function groupTitlesById(
  groups: readonly { readonly teamId: string; readonly name: string }[],
): ReadonlyMap<string, string> {
  return new Map(groups.map((group) => [group.teamId, group.name]));
}

export function emailsById(
  members: readonly { readonly userId: string; readonly email: string }[],
): ReadonlyMap<string, string> {
  return new Map(members.map((member) => [member.userId, member.email]));
}

const NAMED_BY: Partial<Record<DetailField, keyof AgentAuditNames>> = {
  teamId: "groups",
  userId: "people",
  formId: "forms",
  questionId: "questions",
  workspaceId: "workspaces",
};

/** Ids that name nothing a person reads, so the step says what it did and leaves them out. */
const UNNAMED: ReadonlySet<DetailField> = new Set(["linkId", "webhookId", "deliveryId"]);

/**
 * A step's one detail, said in words: what the stored value is, then the value. Anything an id
 * names is resolved to its name, and one taken down since is marked as removed rather than
 * shown as its id, because the act still happened.
 */
export function agentStepDetail(
  kind: string,
  detail: string | null,
  names: AgentAuditNames,
): AgentStepDetail | undefined {
  const field = ACTIONS[kind]?.detail;
  if (field === undefined || detail === null || detail === "" || UNNAMED.has(field)) {
    return undefined;
  }
  const label = t(DETAIL_LABELS[field]);
  const by = NAMED_BY[field];
  if (by !== undefined) {
    return { label, value: names[by]?.get(detail) ?? t("membership.agentAudit.removed") };
  }
  if (field === "environment") return { label, value: environmentLabel(detail) };
  return { label, value: detail };
}

/** The form a step was on, by name; one that has left the workspace reads as gone. */
export function agentFormLabel(formId: string | null, names: AgentAuditNames): string | undefined {
  if (formId === null) return undefined;
  return names.forms?.get(formId) ?? t("membership.agentAudit.formGone");
}

/** One plan the assistant proposed, and the steps of it a person confirmed. */
export interface AgentActionPlan {
  readonly proposalId: string;
  readonly heading: string;
  readonly steps: readonly AgentAuditRow[];
}

function actorOf(row: AgentAuditRow): string {
  return row.actorEmail ?? t("membership.agentAudit.unknownActor", { actor: row.actor });
}

/**
 * The rows grouped into the plans they belong to, newest plan first and each plan's steps in
 * the order they ran. A step number means something only beside the plan it counts within.
 */
export function agentActionPlans(rows: readonly AgentAuditRow[]): readonly AgentActionPlan[] {
  const order: string[] = [];
  const byProposal = new Map<string, AgentAuditRow[]>();
  for (const row of rows) {
    const steps = byProposal.get(row.proposalId);
    if (steps === undefined) {
      order.push(row.proposalId);
      byProposal.set(row.proposalId, [row]);
    } else {
      steps.push(row);
    }
  }
  return order.map((proposalId) => {
    const steps = [...(byProposal.get(proposalId) ?? [])].sort(
      (left, right) => left.stepIndex - right.stepIndex,
    );
    const first = steps[0];
    return {
      proposalId,
      heading:
        first === undefined
          ? proposalId
          : tPlural(
              "membership.agentAudit.plan.one",
              "membership.agentAudit.plan.other",
              first.stepCount,
              { actor: actorOf(first) },
            ),
      steps,
    };
  });
}
