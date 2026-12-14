import { Checkbox, Select, TextField } from "@/components/kit";
import { ListFilters } from "@/components/list-filters";
import { t } from "@/lib/i18n/en";
import { APPROVAL_STATUSES } from "@/lib/membership/types";
import {
  ACCOUNT_SEARCH_MAX_LENGTH,
  ACCOUNT_STATUSES,
  ACCOUNTS_PATH,
  type AccountFilters,
} from "@/lib/site/accounts";
import {
  APPROVAL_REQUEST_KINDS,
  APPROVAL_REQUESTS_PATH,
  approvalKindLabel,
  approvalStatusLabel,
  type ApprovalFilters,
} from "@/lib/site/approvals";
import { auditActorChoices } from "@/lib/membership/audit-filters";
import type { AuditActor } from "@/lib/membership/types";
import {
  SITE_AUDIT_KINDS,
  SITE_AUDIT_PATH,
  siteAuditKindLabel,
  type SiteAuditFilters as AuditFilters,
} from "@/lib/site/audit";

export function AccountFilterFields({ filters }: { readonly filters: AccountFilters }) {
  return (
    <ListFilters activeCount={filters.activeCount} clearHref={ACCOUNTS_PATH}>
      <TextField
        name="q"
        type="text"
        label={t("access.filter.search")}
        placeholder={t("access.filter.searchPlaceholder")}
        defaultValue={filters.search}
        maxLength={ACCOUNT_SEARCH_MAX_LENGTH}
      />
      <Select
        name="status"
        label={t("access.filter.status")}
        defaultValue={filters.status ?? ""}
        placeholder={t("access.filter.any")}
        items={[
          { label: t("access.filter.any"), value: "" },
          ...ACCOUNT_STATUSES.map((value) => ({ label: t(`access.status.${value}`), value })),
        ]}
      />
      <div className="qcms-filters__cell">
        <Checkbox
          name="role"
          value="site-administrator"
          label={t("site.accounts.filter.siteAdministrators")}
          defaultSelected={filters.siteAdministrators}
        />
      </div>
    </ListFilters>
  );
}

/** Pending is the list's default, so "Any status" is its own value rather than an empty one. */
export function ApprovalRequestFilters({ filters }: { readonly filters: ApprovalFilters }) {
  return (
    <ListFilters activeCount={filters.activeCount} clearHref={APPROVAL_REQUESTS_PATH}>
      <Select
        name="status"
        label={t("access.filter.status")}
        defaultValue={filters.status ?? "all"}
        items={[
          ...APPROVAL_STATUSES.map((value) => ({ label: approvalStatusLabel(value), value })),
          { label: t("access.filter.any"), value: "all" },
        ]}
      />
      <Select
        name="scope"
        label={t("site.requests.filter.scope")}
        defaultValue={filters.scope ?? ""}
        placeholder={t("access.filter.any")}
        items={[
          { label: t("access.filter.any"), value: "" },
          { label: t("site.requests.scope.site"), value: "site" },
          { label: t("site.requests.scope.workspace"), value: "workspace" },
        ]}
      />
      <Select
        name="kind"
        label={t("membership.audit.filter.kind")}
        defaultValue={filters.kind ?? ""}
        placeholder={t("membership.audit.filter.kindAll")}
        items={[
          { label: t("membership.audit.filter.kindAll"), value: "" },
          ...APPROVAL_REQUEST_KINDS.map((value) => ({ label: approvalKindLabel(value), value })),
        ]}
      />
    </ListFilters>
  );
}

/** The act, then the person, then the workspace a mirrored act reached: all three narrow the whole audit. */
export function SiteAuditFilters({
  filters,
  actors,
  workspaces,
}: {
  readonly filters: AuditFilters;
  readonly actors: readonly AuditActor[];
  readonly workspaces: readonly { readonly workspaceId: string; readonly name: string }[];
}) {
  const anyone = { label: t("membership.audit.filter.personAny"), value: "" };
  const people = auditActorChoices(actors, filters.actor);

  return (
    <ListFilters activeCount={filters.activeCount} clearHref={SITE_AUDIT_PATH}>
      <Select
        name="kind"
        label={t("membership.audit.filter.kind")}
        defaultValue={filters.kind ?? ""}
        placeholder={t("membership.audit.filter.kindAll")}
        items={[
          { label: t("membership.audit.filter.kindAll"), value: "" },
          ...SITE_AUDIT_KINDS.map((value) => ({ label: siteAuditKindLabel(value), value })),
        ]}
      />
      {people.length > 0 && (
        <Select
          name="actor"
          label={t("membership.audit.filter.person")}
          defaultValue={filters.actor ?? ""}
          placeholder={anyone.label}
          items={[
            anyone,
            ...people.map((person) => ({
              label:
                person.actorEmail ?? t("membership.audit.unknownActor", { actor: person.actor }),
              value: person.actor,
            })),
          ]}
        />
      )}
      {workspaces.length > 0 && (
        <Select
          name="workspaceId"
          label={t("access.filter.workspace")}
          defaultValue={filters.workspaceId ?? ""}
          placeholder={t("access.filter.any")}
          items={[
            { label: t("access.filter.any"), value: "" },
            ...workspaces.map((workspace) => ({
              label: workspace.name,
              value: workspace.workspaceId,
            })),
          ]}
        />
      )}
    </ListFilters>
  );
}
