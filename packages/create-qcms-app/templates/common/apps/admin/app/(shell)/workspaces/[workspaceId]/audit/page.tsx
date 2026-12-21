import type { Metadata } from "next";

import { HelpTip } from "@/components/help-tip";
import { AgentAuditPanel } from "@/components/membership/agent-audit-panel";
import { AuditListFilters } from "@/components/membership/audit-list-filters";
import { AuditPanel } from "@/components/membership/audit-panel";
import { AuditTabs } from "@/components/membership/audit-tabs";
import {
  loadWorkspaceScreen,
  workspaceSectionTitle,
  WorkspaceScreenFrame,
} from "@/components/membership/workspace-screen";
import { WorkspaceRequestsPanel } from "@/components/membership/workspace-requests-panel";
import { t } from "@/lib/i18n/en";
import { heldRequests } from "@/lib/membership/approval-wording";
import { readAuditFilters } from "@/lib/membership/audit-filters";
import { itemNamesById } from "@/lib/membership/audit-sentence";
import { emailsById, groupTitlesById } from "@/lib/membership/audit-wording";
import { auditTabHref, auditTabOf, workspaceSectionHref } from "@/lib/membership/sections";
import { pageMetadata } from "@/lib/page-title";
import { appLocale } from "@/lib/server/config";
import { listAllForms } from "@/lib/server/forms";
import {
  listAccessGroups,
  listMembers,
  listWorkspaceRequests,
  listWorkspaces,
  readAgentAudit,
  readAuditPage,
} from "@/lib/server/membership";
import { listAllQuestions } from "@/lib/server/questions";
import type { AdminSession } from "@/lib/server/session";

import { decideWorkspaceRequestAction } from "../actions";

type SearchParams = Record<string, string | string[] | undefined>;

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<{ workspaceId: string }>;
}): Promise<Metadata> {
  const { workspaceId } = await params;
  return pageMetadata(await workspaceSectionTitle("audit", workspaceId));
}

async function formNames(
  session: AdminSession,
  workspaceId: string,
): Promise<ReadonlyMap<string, string>> {
  const forms = await listAllForms(session, workspaceId);
  return itemNamesById(
    (forms.ok ? forms.data : []).map((form) => ({
      id: form.formId,
      slug: form.slug,
      title: form.title,
    })),
  );
}

export default async function WorkspaceAuditPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ workspaceId: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const { workspaceId } = await params;
  const query = await searchParams;
  const screen = await loadWorkspaceScreen(workspaceId);
  if (screen.kind === "denied") return screen.element;
  const { session } = screen;
  const tab = auditTabOf(query);
  const [members, forms] = await Promise.all([
    listMembers(session, workspaceId),
    formNames(session, workspaceId),
  ]);
  const people = emailsById(members.ok ? members.data : []);

  return (
    <WorkspaceScreenFrame workspaceId={workspaceId} workspace={screen.workspace}>
      <div className="qcms-help-head">
        <h1 className="text-xl font-semibold text-(--color-text)">
          {t("membership.audit.heading")}
        </h1>
        <HelpTip>{t("membership.audit.intro")}</HelpTip>
      </div>
      <AuditTabs
        selected={tab}
        hrefs={{
          access: auditTabHref(workspaceId, "access"),
          assistant: auditTabHref(workspaceId, "assistant"),
          requests: auditTabHref(workspaceId, "requests"),
        }}
      >
        {tab === "access" && (
          <AccessTab
            session={session}
            workspaceId={workspaceId}
            query={query}
            people={people}
            members={new Set(members.ok ? members.data.map((member) => member.userId) : [])}
            forms={forms}
          />
        )}
        {tab === "assistant" && (
          <AssistantTab session={session} workspaceId={workspaceId} people={people} forms={forms} />
        )}
        {tab === "requests" && (
          <RequestsTab session={session} workspaceId={workspaceId} people={people} />
        )}
      </AuditTabs>
    </WorkspaceScreenFrame>
  );
}

async function AccessTab({
  session,
  workspaceId,
  query,
  people,
  members,
  forms,
}: {
  readonly session: AdminSession;
  readonly workspaceId: string;
  readonly query: SearchParams;
  readonly people: ReadonlyMap<string, string>;
  readonly members: ReadonlySet<string>;
  readonly forms: ReadonlyMap<string, string>;
}) {
  const filters = readAuditFilters(query);
  const [audit, workspaces] = await Promise.all([
    readAuditPage(session, workspaceId, filters.kind, filters.actor, filters.page),
    listWorkspaces(session),
  ]);
  return (
    <>
      <AuditListFilters
        filters={filters}
        actors={audit.ok ? audit.data.actors : []}
        clearHref={workspaceSectionHref(workspaceId, "audit")}
      />
      <AuditPanel
        audit={audit.ok ? audit.data : undefined}
        message={audit.ok ? undefined : audit.message}
        filters={filters}
        basePath={workspaceSectionHref(workspaceId, "audit")}
        names={{
          people,
          members,
          forms,
          workspaces: new Map(
            (workspaces.ok ? workspaces.data : []).map((entry) => [entry.workspaceId, entry.name]),
          ),
          locale: appLocale(),
        }}
      />
    </>
  );
}

async function RequestsTab({
  session,
  workspaceId,
  people,
}: {
  readonly session: AdminSession;
  readonly workspaceId: string;
  readonly people: ReadonlyMap<string, string>;
}) {
  const requests = await listWorkspaceRequests(session, workspaceId);
  return (
    <WorkspaceRequestsPanel
      workspaceId={workspaceId}
      requests={requests.ok ? heldRequests(requests.data.requests, new Date()) : undefined}
      message={requests.ok ? undefined : requests.message}
      viewerId={session.userId}
      people={people}
      decide={decideWorkspaceRequestAction}
    />
  );
}

async function AssistantTab({
  session,
  workspaceId,
  people,
  forms,
}: {
  readonly session: AdminSession;
  readonly workspaceId: string;
  readonly people: ReadonlyMap<string, string>;
  readonly forms: ReadonlyMap<string, string>;
}) {
  // What this workspace holds today, so a row's one stored id reads as the thing it named. A
  // failed read leaves it as removed, never as its id.
  const [audit, groups, questions] = await Promise.all([
    readAgentAudit(session, workspaceId),
    listAccessGroups(session, workspaceId),
    listAllQuestions(session, workspaceId),
  ]);
  return (
    <AgentAuditPanel
      audit={audit.ok ? audit.data : undefined}
      message={audit.ok ? undefined : audit.message}
      names={{
        groups: groupTitlesById(groups.ok ? groups.data.groups : []),
        people,
        forms,
        questions: itemNamesById(
          (questions.ok ? questions.data : []).map((question) => ({
            id: question.questionId,
            slug: question.slug,
            title: question.label,
          })),
        ),
      }}
    />
  );
}
