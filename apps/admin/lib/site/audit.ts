/**
 * The site audit's filters and paging. Its rows are read as sentences in
 * `lib/membership/audit-sentence.ts`.
 */

import { t, type MessageKey } from "../i18n/en.ts";

export const SITE_AUDIT_PATH = "/site/audit";
export const SITE_AUDIT_PAGE_SIZE = 25;

export const SITE_AUDIT_KINDS = [
  "account",
  "administrator",
  "approval",
  "library",
  "logo",
  "workspace",
] as const;
export type SiteAuditKind = (typeof SITE_AUDIT_KINDS)[number];

export { SYSTEM_ACTOR } from "../membership/audit-wording.ts";

export interface SiteAuditRow {
  readonly id: string;
  readonly actor: string;
  readonly actorEmail: string | null;
  readonly subject: string | null;
  readonly workspaceId: string | null;
  readonly kind: string;
  readonly occurredAt: string;
  readonly detail: string | null;
}

/** One account the Site audit names, for its Person filter. */
export interface SiteAuditActor {
  readonly actor: string;
  readonly actorEmail: string | null;
}

export interface SiteAuditPage {
  readonly rows: readonly SiteAuditRow[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  /** The accounts the whole audit names, capped by the API, whatever the filters narrow. */
  readonly actors: readonly SiteAuditActor[];
}

export const SITE_AUDIT_ACTOR_MAX_LENGTH = 200;

export interface SiteAuditFilters {
  readonly kind: SiteAuditKind | undefined;
  /** One account's stored id. */
  readonly actor: string | undefined;
  readonly workspaceId: string | undefined;
  readonly page: number;
  readonly activeCount: number;
}

type SearchParams = Readonly<Record<string, string | readonly string[] | undefined>>;

function first(value: string | readonly string[] | undefined): string {
  return (typeof value === "string" ? value : value?.[0]) ?? "";
}

/** The filters a query string asks for; a kind the audit does not store is dropped, not sent on. */
export function readSiteAuditFilters(params: SearchParams): SiteAuditFilters {
  const kind = SITE_AUDIT_KINDS.find((entry) => entry === first(params["kind"]));
  const typed = first(params["actor"]).trim().slice(0, SITE_AUDIT_ACTOR_MAX_LENGTH);
  const actor = typed === "" ? undefined : typed;
  const named = first(params["workspaceId"]).trim().slice(0, SITE_AUDIT_ACTOR_MAX_LENGTH);
  const workspaceId = named === "" ? undefined : named;
  const requested = Number(first(params["page"]));
  const page = Number.isInteger(requested) && requested >= 1 && requested <= 9999 ? requested : 1;
  return {
    kind,
    actor,
    workspaceId,
    page,
    activeCount: [kind, actor, workspaceId].filter((entry) => entry !== undefined).length,
  };
}

function filterParams(filters: SiteAuditFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.kind !== undefined) params.set("kind", filters.kind);
  if (filters.actor !== undefined) params.set("actor", filters.actor);
  if (filters.workspaceId !== undefined) params.set("workspaceId", filters.workspaceId);
  return params;
}

export function siteAuditQuery(filters: SiteAuditFilters): string {
  const params = filterParams(filters);
  params.set("pageSize", String(SITE_AUDIT_PAGE_SIZE));
  if (filters.page > 1) params.set("page", String(filters.page));
  return `?${params.toString()}`;
}

export function siteAuditHref(filters: SiteAuditFilters, page: number): string {
  const params = filterParams(filters);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query === "" ? SITE_AUDIT_PATH : `${SITE_AUDIT_PATH}?${query}`;
}

/**
 * The accounts the Person filter offers, by address and then by id. A chosen account the
 * list does not carry is kept, so Apply does not silently drop the filter it asked for.
 */
export function siteAuditActorChoices(
  actors: readonly SiteAuditActor[],
  chosen: string | undefined,
): readonly SiteAuditActor[] {
  const listed =
    chosen === undefined || actors.some((entry) => entry.actor === chosen)
      ? actors
      : [...actors, { actor: chosen, actorEmail: null }];
  return [...listed].sort((left, right) =>
    (left.actorEmail ?? left.actor).localeCompare(right.actorEmail ?? right.actor),
  );
}

const KIND_LABELS: Readonly<Record<SiteAuditKind, MessageKey>> = {
  account: "site.audit.kind.account",
  administrator: "site.audit.kind.administrator",
  approval: "site.audit.kind.approval",
  library: "site.audit.kind.library",
  logo: "site.audit.kind.logo",
  workspace: "site.audit.kind.workspace",
};

export function siteAuditKindLabel(kind: string): string {
  const key = (KIND_LABELS as Readonly<Record<string, MessageKey>>)[kind];
  return key === undefined ? kind : t(key);
}
