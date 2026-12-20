// Refuse routes with no policy row; whether the router serves the path is a separate decision.

import type { AccessAuditKind, SiteAuditKind } from "@roonga/qcms-db";

import type { Resource } from "./policy.js";

// `caller` yields a filter rather than a yes: the handler narrows its read to the
// workspaces the caller holds the act in. `installation` means no workspace.
export type WorkspaceSource = "form" | "question" | "path" | "body" | "caller" | "installation";

export interface RoutePolicy {
  readonly method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  // As the OpenAPI document spells it; matched segment by segment, so a placeholder
  // matches exactly one segment.
  readonly path: string;
  readonly resource: Resource;
  readonly action: string;
  readonly workspace: WorkspaceSource;
  // Must agree with `isEnvironmentScoped`, since the policy refuses an
  // environment-scoped act that names no environment.
  readonly namesEnvironment?: true;
  // The policy's environment must be exactly the handler's: a body-then-switcher fallback
  // would let a `test` caller act on `prod`. `query` is an explicit query parameter, and
  // `targets` evaluates the cell once per destination the body names.
  readonly environmentFrom?: "body" | "switcher" | "query" | "targets";
  // Further cells the route also requires, each evaluated against the same workspace
  // and environment before any handler runs, so no half can be forgotten.
  readonly also?: readonly { readonly resource: Resource; readonly action: string }[];
  // Cells the route admits any one of, the primary included. The middleware admits a
  // caller holding one of them as a statement somewhere; the scopes cannot be judged
  // there, so the handler decides per form, cell and environment.
  readonly anyOf?: readonly { readonly resource: Resource; readonly action: string }[];
  // No role reaches the route: a caller holding every grant in the installation is still
  // refused.
  readonly installationOnly?: true;
  // The caller is the subject, so no grant decides the act and no workspace is resolved
  // (`docs/WORKSPACE_ACCESS.md`, section 3). A row here rather than in
  // {@link GRANT_EXEMPT_ROUTES}, so the audit column still covers it.
  readonly selfService?: true;
  // The kind of row the route writes, where it writes one: here rather than in the handler
  // so "no path acts without an audit row" is checkable against the route list. A route
  // writing several kinds names the one recording the act; a conditional row still counts.
  readonly audit?: AccessAuditKind | SiteAuditKind;
  // Every other kind the route may write, each naming its table, because `account`,
  // `approval` and `administrator` are kinds of both audits.
  readonly alsoAudit?: readonly AuditKindIn[];
}

/** One audit kind and the table it is written to. */
export type AuditKindIn =
  | { readonly table: "access"; readonly kind: AccessAuditKind }
  | { readonly table: "site"; readonly kind: SiteAuditKind };

function access(...kinds: AccessAuditKind[]): AuditKindIn[] {
  return kinds.map((kind) => ({ table: "access", kind }));
}

function site(...kinds: SiteAuditKind[]): AuditKindIn[] {
  return kinds.map((kind) => ({ table: "site", kind }));
}

/**
 * The cells that make a caller an operational caller: the acts performed against a form's
 * live data in one environment. The union admits `GET /admin/operations/forms` and is the
 * same list the Operations capability reports, so the two cannot disagree.
 */
export const OPERATIONAL_CELLS: readonly {
  readonly resource: Resource;
  readonly action: string;
}[] = [
  { resource: "form", action: "read" },
  { resource: "response", action: "read" },
  { resource: "response", action: "erase" },
  { resource: "response", action: "dispose" },
];

/**
 * The cells any one of which means the caller holds something in a workspace, which is
 * what puts that workspace on their list. The union is one cell per access role plus the
 * administrator's own, so a role added to the matrix is a row somebody adds here too.
 */
export const WORKSPACE_LIST_CELLS: readonly {
  readonly resource: Resource;
  readonly action: string;
}[] = [
  { resource: "workspace", action: "read" },
  { resource: "form", action: "read" },
  { resource: "response", action: "read" },
  { resource: "response", action: "erase" },
];

/**
 * The cells any one of which admits an agent turn about a screen. A turn reads what its
 * screen reads, so the union is the screens' own first cells; which one a given screen
 * needs is checked by that screen's context builder.
 */
export const AGENT_SCREEN_CELLS: readonly {
  readonly resource: Resource;
  readonly action: string;
}[] = [
  { resource: "form", action: "read" },
  { resource: "question", action: "read" },
  { resource: "response", action: "read" },
  { resource: "membership", action: "read" },
  { resource: "webhook", action: "read" },
  { resource: "audit", action: "read" },
];

// Ordered by path, because a reader arrives with a path and the question "who may call
// this".
export const ROUTE_POLICIES: readonly RoutePolicy[] = [
  {
    // The account directory. Site administrators only, and no role reaches it: a
    // Workspace administrator adds a person by exact address and never browses it
    // (`docs/WORKSPACE_ACCESS.md`, section 7).
    method: "GET",
    path: "/admin/accounts",
    resource: "membership",
    action: "read",
    workspace: "installation",
    installationOnly: true,
  },
  {
    // The installation administrator's own cell, the one `docs/SECURITY_DESIGN.md` names
    // user accounts under: creating an account belongs to no workspace, and its row goes
    // to the site audit rather than to any workspace's.
    method: "POST",
    path: "/admin/accounts",
    resource: "workspace",
    action: "update",
    workspace: "installation",
    installationOnly: true,
    audit: "account",
  },
  {
    method: "GET",
    path: "/admin/accounts/{id}",
    resource: "membership",
    action: "read",
    workspace: "installation",
    installationOnly: true,
  },
  {
    method: "POST",
    path: "/admin/accounts/{id}/demote",
    resource: "workspace",
    action: "update",
    workspace: "installation",
    installationOnly: true,
    audit: "administrator",
    alsoAudit: site("approval"),
  },
  {
    method: "POST",
    path: "/admin/accounts/{id}/disable",
    resource: "workspace",
    action: "update",
    workspace: "installation",
    installationOnly: true,
    audit: "account",
    alsoAudit: [...site("approval"), ...access("account")],
  },
  {
    method: "GET",
    path: "/admin/accounts/{id}/holdings",
    resource: "membership",
    action: "read",
    workspace: "installation",
    installationOnly: true,
  },
  {
    method: "POST",
    path: "/admin/accounts/{id}/promote",
    resource: "workspace",
    action: "update",
    workspace: "installation",
    installationOnly: true,
    audit: "administrator",
    alsoAudit: site("approval"),
  },
  {
    method: "POST",
    path: "/admin/accounts/{id}/reactivate",
    resource: "workspace",
    action: "update",
    workspace: "installation",
    installationOnly: true,
    audit: "account",
    alsoAudit: access("account"),
  },
  {
    method: "POST",
    path: "/admin/accounts/{id}/reset",
    resource: "workspace",
    action: "update",
    workspace: "installation",
    installationOnly: true,
    audit: "account",
    alsoAudit: [...site("approval"), ...access("account")],
  },
  {
    method: "POST",
    path: "/admin/accounts/{id}/sign-in-link",
    resource: "workspace",
    action: "update",
    workspace: "installation",
    installationOnly: true,
    audit: "account",
  },
  {
    // Site and workspace approval requests: Site administrators decide site ones here.
    method: "GET",
    path: "/admin/approval-requests",
    resource: "membership",
    action: "read",
    workspace: "installation",
    installationOnly: true,
  },
  {
    method: "GET",
    path: "/admin/approval-requests/{id}",
    resource: "membership",
    action: "read",
    workspace: "installation",
    installationOnly: true,
  },
  {
    method: "POST",
    path: "/admin/approval-requests/{id}/approve",
    resource: "workspace",
    action: "update",
    workspace: "installation",
    installationOnly: true,
    audit: "approval",
    alsoAudit: [...site("administrator", "account"), ...access("account")],
  },
  {
    method: "POST",
    path: "/admin/approval-requests/{id}/reject",
    resource: "workspace",
    action: "update",
    workspace: "installation",
    installationOnly: true,
    audit: "approval",
  },
  {
    // The cell named is the one a Site administrator's `/admin/accounts/{id}/reset` takes
    // to do this to somebody else. `selfService` is what decides these three, so the cell is
    // never checked: it says who else would need what.
    method: "POST",
    path: "/admin/me/sessions/revoke-others",
    resource: "membership",
    action: "write",
    workspace: "installation",
    selfService: true,
    audit: "account",
  },
  {
    method: "POST",
    path: "/admin/me/two-factor/replace",
    resource: "membership",
    action: "write",
    workspace: "installation",
    selfService: true,
    audit: "account",
  },
  {
    method: "POST",
    path: "/admin/me/two-factor/replace/verify",
    resource: "membership",
    action: "write",
    workspace: "installation",
    selfService: true,
    audit: "account",
  },
  {
    // Only Site administrator acts take a step-up, so nobody else needs a password oracle on their session.
    method: "POST",
    path: "/admin/step-up",
    resource: "workspace",
    action: "update",
    workspace: "installation",
    installationOnly: true,
  },
  {
    method: "POST",
    path: "/admin/workspaces",
    resource: "workspace",
    action: "update",
    workspace: "installation",
    installationOnly: true,
    audit: "workspace",
    alsoAudit: access("grant"),
  },
  {
    // Marking the shared question library changes what every other workspace may pin, so
    // it is not one workspace owner's to decide.
    method: "PUT",
    path: "/admin/workspaces/{id}/shared",
    resource: "workspace",
    action: "update",
    workspace: "installation",
    installationOnly: true,
    audit: "library",
    alsoAudit: access("setting"),
  },
  {
    // The installation-wide release workflow uses workspace: update authority; no individual workspace grant
    // applies. Write each setting change to the audit.
    method: "PUT",
    path: "/admin/release-workflow",
    resource: "workspace",
    action: "update",
    workspace: "installation",
    installationOnly: true,
    audit: "setting",
  },

  {
    // The read is the `release: read` the three authoring roles already carry: a publisher
    // evaluates the rule through the candidate review, not through administration access.
    method: "GET",
    path: "/admin/release-workflow",
    resource: "release",
    action: "read",
    workspace: "caller",
  },

  {
    // Every grant holder sees the workspaces they hold something in, not administrators
    // alone; the handler reduces the row for a caller who holds no `workspace: read` there.
    method: "GET",
    path: "/admin/workspaces",
    resource: "workspace",
    action: "read",
    workspace: "caller",
    anyOf: WORKSPACE_LIST_CELLS,
  },
  {
    method: "PUT",
    path: "/admin/workspaces/{id}/name",
    resource: "workspace",
    action: "update",
    workspace: "path",
    audit: "setting",
  },
  {
    method: "POST",
    path: "/admin/workspaces/{id}/archive",
    resource: "workspace",
    action: "archive",
    workspace: "path",
    audit: "setting",
  },
  {
    method: "GET",
    path: "/admin/workspaces/{id}/members",
    resource: "membership",
    action: "read",
    workspace: "path",
  },
  {
    // Appointing or removing a Workspace administrator, which is the member row's flag.
    method: "PUT",
    path: "/admin/workspaces/{id}/members/{userId}",
    resource: "membership",
    action: "write",
    workspace: "path",
    audit: "administrator",
    alsoAudit: site("account"),
  },
  {
    method: "DELETE",
    path: "/admin/workspaces/{id}/members/{userId}",
    resource: "membership",
    action: "write",
    workspace: "path",
    audit: "revoke",
    alsoAudit: access("administrator"),
  },
  {
    method: "GET",
    path: "/admin/workspaces/{id}/access-groups",
    resource: "membership",
    action: "read",
    workspace: "path",
  },
  {
    method: "POST",
    path: "/admin/workspaces/{id}/access-groups",
    resource: "membership",
    action: "write",
    workspace: "path",
    audit: "group",
  },
  {
    method: "PUT",
    path: "/admin/workspaces/{id}/access-groups/{teamId}",
    resource: "membership",
    action: "write",
    workspace: "path",
    audit: "group",
    alsoAudit: [...access("approval", "grant"), ...site("account")],
  },
  {
    // The group row; the holders it carried get a revoke row each in the same transaction.
    method: "DELETE",
    path: "/admin/workspaces/{id}/access-groups/{teamId}",
    resource: "membership",
    action: "write",
    workspace: "path",
    audit: "group",
    alsoAudit: access("revoke"),
  },
  {
    method: "POST",
    path: "/admin/workspaces/{id}/access-groups/{teamId}/holders",
    resource: "membership",
    action: "write",
    workspace: "path",
    audit: "grant",
    alsoAudit: [...access("approval"), ...site("account")],
  },
  {
    method: "DELETE",
    path: "/admin/workspaces/{id}/access-groups/{teamId}/holders/{userId}",
    resource: "membership",
    action: "write",
    workspace: "path",
    audit: "revoke",
  },
  {
    // Re-confirming a membership a reset or a reactivation suspended restores a grant.
    method: "POST",
    path: "/admin/workspaces/{id}/access-groups/{teamId}/holders/{userId}/reconfirm",
    resource: "membership",
    action: "write",
    workspace: "path",
    audit: "grant",
    alsoAudit: site("account"),
  },
  {
    method: "PUT",
    path: "/admin/workspaces/{id}/settings",
    resource: "workspace",
    action: "update",
    workspace: "path",
    audit: "setting",
    alsoAudit: access("approval"),
  },
  {
    method: "GET",
    path: "/admin/workspaces/{id}/settings",
    resource: "workspace",
    action: "update",
    workspace: "path",
  },
  {
    // The Requests row: read by those who decide its requests, so the deciding cell.
    method: "GET",
    path: "/admin/workspaces/{id}/approval-requests",
    resource: "workspace",
    action: "update",
    workspace: "path",
  },
  {
    // An approved switch-off writes a `setting` row and an approved self-grant a `grant`
    // or `group` row; each decision writes its own `approval` row.
    method: "POST",
    path: "/admin/workspaces/{id}/approval-requests/{requestId}/approve",
    resource: "workspace",
    action: "update",
    workspace: "path",
    audit: "approval",
    alsoAudit: [...access("setting", "group", "grant"), ...site("account")],
  },
  {
    method: "POST",
    path: "/admin/workspaces/{id}/approval-requests/{requestId}/reject",
    resource: "workspace",
    action: "update",
    workspace: "path",
    audit: "approval",
  },
  {
    // Theming is authoring, so these are the editor's `form: write` cell rather than a
    // workspace setting: a Workspace administrator or a Site administrator holding no Edit
    // forms grant in that workspace is refused, as the matrix has it.
    method: "GET",
    path: "/admin/workspaces/{id}/themes",
    resource: "form",
    action: "write",
    workspace: "path",
  },
  {
    method: "POST",
    path: "/admin/workspaces/{id}/themes",
    resource: "form",
    action: "write",
    workspace: "path",
  },
  {
    method: "GET",
    path: "/admin/workspaces/{id}/themes/{themeId}",
    resource: "form",
    action: "write",
    workspace: "path",
  },
  {
    method: "PUT",
    path: "/admin/workspaces/{id}/themes/{themeId}",
    resource: "form",
    action: "write",
    workspace: "path",
  },
  {
    method: "DELETE",
    path: "/admin/workspaces/{id}/themes/{themeId}",
    resource: "form",
    action: "write",
    workspace: "path",
  },
  {
    method: "POST",
    path: "/admin/workspaces/{id}/themes/logo",
    resource: "form",
    action: "write",
    workspace: "path",
  },
  {
    method: "POST",
    path: "/admin/workspaces/{id}/themes/{themeId}/logo",
    resource: "form",
    action: "write",
    workspace: "path",
  },
  {
    // Authoring, and no audit row: this one reads no address and contacts nothing.
    method: "POST",
    path: "/admin/workspaces/{id}/themes/palette",
    resource: "form",
    action: "write",
    workspace: "path",
  },
  {
    // Authoring too, and one `derive` row per fetch (SEC-18 W1, W4).
    method: "POST",
    path: "/admin/workspaces/{id}/themes/derive",
    resource: "form",
    action: "write",
    workspace: "path",
    audit: "derive",
  },
  {
    // The other half of the pair: the lock is a workspace setting, so it is the
    // administrator's cell and no Edit forms grant reaches it.
    method: "PUT",
    path: "/admin/workspaces/{id}/appearance-lock",
    resource: "workspace",
    action: "update",
    workspace: "path",
    audit: "setting",
  },
  {
    // The builder preview's logo: a form read, and the handler serves only a key bound to
    // that form or to a theme of its workspace.
    method: "GET",
    path: "/admin/forms/{id}/logos/{key}",
    resource: "form",
    action: "read",
    workspace: "form",
  },
  {
    // The logo store is site-wide, so a takedown is nobody's workspace act: it removes
    // the bytes from every draft, version and theme in the installation at once.
    method: "DELETE",
    path: "/admin/logos/{key}",
    resource: "workspace",
    action: "update",
    workspace: "installation",
    installationOnly: true,
    audit: "logo",
    alsoAudit: access("setting"),
  },
  {
    method: "GET",
    path: "/admin/workspaces/{id}/audit",
    resource: "audit",
    action: "read",
    workspace: "path",
  },
  {
    // Site administrators only, and no role reaches it: a workspace administrator reads
    // the mirrored rows in their own workspace's audit instead.
    method: "GET",
    path: "/admin/site-audit",
    resource: "audit",
    action: "read",
    workspace: "installation",
    installationOnly: true,
  },
  {
    // The same cell as the access audit: the two are one readership by decision, so a
    // second cell would be a second answer to the same question.
    method: "GET",
    path: "/admin/workspaces/{id}/agent-actions",
    resource: "audit",
    action: "read",
    workspace: "path",
  },

  // The capability endpoint has no row deliberately: it reports what the caller holds, so
  // a grant check in front of it would check the thing it exists to tell you. It is named
  // in `GRANT_EXEMPT_ROUTES` instead.

  {
    // The handler adds the shared question library to the caller's own workspaces. Shared
    // questions are the only thing that crosses a workspace boundary; no response does.
    method: "GET",
    path: "/admin/questions",
    resource: "question",
    action: "read",
    workspace: "caller",
  },
  {
    method: "POST",
    path: "/admin/questions",
    resource: "question",
    action: "write",
    workspace: "body",
  },
  {
    method: "GET",
    path: "/admin/questions/{id}",
    resource: "question",
    action: "read",
    workspace: "question",
  },
  {
    method: "POST",
    path: "/admin/questions/{id}/versions",
    resource: "question",
    action: "write",
    workspace: "question",
  },
  {
    method: "PUT",
    path: "/admin/questions/{id}/versions/{v}",
    resource: "question",
    action: "write",
    workspace: "question",
  },
  {
    method: "POST",
    path: "/admin/questions/{id}/versions/{v}/deprecate",
    resource: "question",
    action: "write",
    workspace: "question",
  },
  {
    method: "GET",
    path: "/admin/questions/{id}/versions/{v}/preview",
    resource: "question",
    action: "read",
    workspace: "question",
  },
  {
    method: "POST",
    path: "/admin/questions/{id}/versions/{v}/publish",
    resource: "question",
    action: "write",
    workspace: "question",
  },

  {
    method: "GET",
    path: "/admin/forms",
    resource: "form",
    action: "read",
    workspace: "caller",
  },
  { method: "POST", path: "/admin/forms", resource: "form", action: "write", workspace: "body" },
  { method: "GET", path: "/admin/forms/{id}", resource: "form", action: "read", workspace: "form" },
  {
    method: "PUT",
    path: "/admin/forms/{id}/draft",
    resource: "form",
    action: "write",
    workspace: "form",
  },
  {
    method: "GET",
    path: "/admin/forms/{id}/draft/agent-changes",
    resource: "form",
    action: "read",
    workspace: "form",
  },
  // The agent-authoring routes exist only under `QCMS_FLAG_AGENT_AUTHORING`, so the test's
  // route derivation cannot see them; name their rows here or they become a 403.
  {
    // One row, because this table is keyed by path and this path serves every screen. The union admits a caller
    // who may read something somewhere; the screen's own cell is checked by its context builder through this
    // evaluator before it reads.
    method: "POST",
    path: "/admin/assist",
    resource: "form",
    action: "read",
    workspace: "caller",
    anyOf: AGENT_SCREEN_CELLS,
    namesEnvironment: true,
    environmentFrom: "switcher",
    // A turn on a response screen reads response data on the user's behalf, so it writes the
    // same SEC-15 `read` row that screen's own read does.
    audit: "read",
  },
  {
    method: "POST",
    path: "/admin/forms/{id}/draft/assist",
    resource: "form",
    action: "write",
    workspace: "form",
    audit: "read",
  },
  {
    method: "POST",
    path: "/admin/forms/{id}/draft/assist/accept",
    resource: "form",
    action: "write",
    workspace: "form",
    also: [{ resource: "question", action: "write" }],
  },
  {
    method: "POST",
    path: "/admin/forms/{id}/draft/proposed/card",
    resource: "form",
    action: "write",
    workspace: "form",
  },
  {
    method: "POST",
    path: "/admin/forms/{id}/draft/validate",
    resource: "form",
    action: "write",
    workspace: "form",
  },
  {
    // Environment-agnostic: it writes nothing and reads no response.
    method: "POST",
    path: "/admin/forms/{id}/draft/preview",
    resource: "form",
    action: "preview",
    workspace: "form",
  },
  {
    method: "POST",
    path: "/admin/forms/{id}/draft/preview-condition",
    resource: "form",
    action: "preview",
    workspace: "form",
  },
  {
    method: "PATCH",
    path: "/admin/forms/{id}/settings",
    resource: "form",
    action: "write",
    workspace: "form",
  },
  {
    method: "GET",
    path: "/admin/forms/{id}/versions/{v}",
    resource: "form",
    action: "read",
    workspace: "form",
  },
  {
    // Freezing a version releases it nowhere, so it names no environment. Both cells:
    // Edit forms alone cannot freeze a version, and neither can Publish forms alone.
    method: "POST",
    path: "/admin/forms/{id}/publish",
    resource: "form",
    action: "publish",
    workspace: "form",
    also: [{ resource: "form", action: "write" }],
  },
  {
    // Three cells: freeze, draft and release. Without the release half a publisher for
    // `test` would reach `prod` through this route.
    method: "POST",
    path: "/admin/forms/{id}/publish-and-release",
    resource: "form",
    action: "publish",
    workspace: "form",
    also: [
      { resource: "form", action: "write" },
      { resource: "release", action: "create" },
    ],
    namesEnvironment: true,
    environmentFrom: "body",
    // The release itself is recorded as a release, not as an audit row; the one row this
    // route writes is the hold's, where a prod-only site holds the publish for an approver.
    audit: "approval",
  },
  {
    // One snapshot and several destinations: the freeze and draft cells once, and
    // `release: create` evaluated once per listed target. An empty list is the
    // "freeze a version without releasing" case and needs the freeze cells alone.
    method: "POST",
    path: "/admin/forms/{id}/publish-batch",
    resource: "form",
    action: "publish",
    workspace: "form",
    also: [
      { resource: "form", action: "write" },
      { resource: "release", action: "create" },
    ],
    namesEnvironment: true,
    environmentFrom: "targets",
    audit: "approval",
  },
  {
    // A held publish to prod on a prod-only site: read by whoever reads the history, and
    // decided under `environment=prod` by a Publish forms holder there.
    method: "GET",
    path: "/admin/forms/{id}/publish-requests",
    resource: "release",
    action: "read",
    workspace: "form",
  },
  {
    method: "POST",
    path: "/admin/forms/{id}/publish-requests/{requestId}/approve",
    resource: "release",
    action: "create",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "query",
    audit: "approval",
  },
  {
    method: "POST",
    path: "/admin/forms/{id}/publish-requests/{requestId}/reject",
    resource: "release",
    action: "create",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "query",
    audit: "approval",
  },
  {
    method: "GET",
    path: "/admin/forms/{id}/releases",
    resource: "release",
    action: "read",
    workspace: "form",
  },
  {
    // It names no environment because it acts in none: the handler reports one target per
    // environment the caller holds `release: create` in, decided per environment.
    method: "POST",
    path: "/admin/forms/{id}/release-review",
    resource: "release",
    action: "read",
    workspace: "form",
  },
  {
    method: "POST",
    path: "/admin/forms/{id}/releases",
    resource: "release",
    action: "create",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "body",
  },
  {
    // Every destination authorised on its own: a publisher scoped to `test` cannot reach
    // `prod` by naming both in one crafted batch.
    method: "POST",
    path: "/admin/forms/{id}/release-batch",
    resource: "release",
    action: "create",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "targets",
  },
  {
    // The result lookup is the same read the history is, narrowed to the calling account
    // by the handler's key scope.
    method: "GET",
    path: "/admin/forms/{id}/release-batches/{key}",
    resource: "release",
    action: "read",
    workspace: "form",
  },
  {
    method: "POST",
    path: "/admin/forms/{id}/close",
    resource: "form",
    action: "close",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "body",
  },
  {
    method: "POST",
    path: "/admin/forms/{id}/reopen",
    resource: "form",
    action: "close",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "body",
  },
  {
    // Edit forms in the source. The destination's own Edit forms cell is the handler's,
    // since this row names one workspace, and whether the move applies or is held for an
    // approver is the source's rule and the mover's standing in it (section 9).
    method: "POST",
    path: "/admin/forms/{id}/workspace",
    resource: "form",
    action: "write",
    workspace: "form",
    audit: "setting",
    alsoAudit: access("approval"),
  },
  {
    // The preview of that same act, so the same cell: it names the two workspaces' people.
    method: "GET",
    path: "/admin/forms/{id}/workspace/preview",
    resource: "form",
    action: "write",
    workspace: "form",
  },

  {
    method: "GET",
    path: "/admin/forms/{id}/links",
    resource: "link",
    action: "read",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "switcher",
  },
  {
    method: "POST",
    path: "/admin/forms/{id}/links",
    resource: "link",
    action: "mint",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "body",
    audit: "link",
  },
  {
    method: "POST",
    path: "/admin/forms/{id}/links/{linkId}/revoke",
    resource: "link",
    action: "revoke",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "switcher",
    audit: "link",
  },

  {
    method: "GET",
    path: "/admin/forms/{id}/webhooks",
    resource: "webhook",
    action: "read",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "switcher",
  },
  {
    // The three endpoint-change routes write their `setting` row where a production change
    // is proposed rather than applied (Q61); an immediate apply elsewhere writes none.
    method: "POST",
    path: "/admin/forms/{id}/webhooks",
    resource: "webhook",
    action: "configure",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "switcher",
    audit: "setting",
  },
  {
    method: "PUT",
    path: "/admin/forms/{id}/webhooks/{webhookId}",
    resource: "webhook",
    action: "configure",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "switcher",
    audit: "setting",
  },
  {
    method: "DELETE",
    path: "/admin/forms/{id}/webhooks/{webhookId}",
    resource: "webhook",
    action: "configure",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "switcher",
    audit: "setting",
  },
  {
    method: "GET",
    path: "/admin/forms/{id}/webhooks/proposals",
    resource: "webhook",
    action: "read",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "switcher",
  },
  {
    // The handler must compare the proposal's own environment against the switcher's: a
    // `prod` proposal confirmed under a `test` switcher would be authorised against
    // `test`, where a `test` publisher suffices.
    method: "POST",
    path: "/admin/forms/{id}/webhooks/proposals/{proposalId}/confirm",
    resource: "webhook",
    action: "configure",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "switcher",
    audit: "setting",
  },
  {
    // Same cell as confirming: ending a proposed production change is the same authority
    // as agreeing to one.
    method: "DELETE",
    path: "/admin/forms/{id}/webhooks/proposals/{proposalId}",
    resource: "webhook",
    action: "configure",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "switcher",
    audit: "setting",
  },
  {
    method: "GET",
    path: "/admin/forms/{id}/deliveries",
    resource: "webhook",
    action: "read",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "switcher",
  },
  {
    method: "POST",
    path: "/admin/forms/{id}/deliveries/{deliveryId}/redeliver",
    resource: "webhook",
    action: "configure",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "switcher",
  },
  {
    // Installation-wide and safe to be so: it carries delivery state, never response
    // content.
    method: "GET",
    path: "/admin/outbox/dead-letters",
    resource: "webhook",
    action: "read",
    workspace: "installation",
    installationOnly: true,
  },

  {
    // Use the union of operational grants without widening any one. Aggregate counts require response: read per
    // form but do not write a response-read audit row.
    method: "GET",
    path: "/admin/operations/forms",
    resource: "form",
    action: "read",
    workspace: "caller",
    anyOf: OPERATIONAL_CELLS,
    namesEnvironment: true,
    environmentFrom: "query",
  },

  {
    method: "GET",
    path: "/admin/forms/{id}/responses",
    resource: "response",
    action: "read",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "switcher",
    audit: "read",
  },
  {
    method: "GET",
    path: "/admin/forms/{id}/responses/{sessionId}",
    resource: "response",
    action: "read",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "switcher",
    audit: "read",
  },
  {
    method: "GET",
    path: "/admin/forms/{id}/export",
    resource: "response",
    action: "export",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "switcher",
    audit: "export",
  },
  {
    method: "POST",
    path: "/admin/forms/{id}/responses/{sessionId}/erase",
    resource: "response",
    action: "erase",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "switcher",
    audit: "erasure",
  },
  {
    method: "POST",
    path: "/admin/forms/{id}/responses/erase-batch",
    resource: "response",
    action: "erase",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "switcher",
    audit: "erasure",
  },
  {
    // The eraser's cell in the selected environment. The handler re-asks per environment
    // before including another, so a caller is not told what exists elsewhere.
    method: "GET",
    path: "/admin/forms/{id}/responses/{sessionId}/erasure-scope",
    resource: "response",
    action: "erase",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "switcher",
  },
  {
    // Anyone who may open the response sees its tombstone. Existence without content, so
    // no audit row, as the eraser's scope read.
    method: "GET",
    path: "/admin/forms/{id}/responses/{sessionId}/tombstone",
    resource: "response",
    action: "read",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "switcher",
  },
  {
    // A disposition on response data rather than a read, so it is the eraser's row.
    method: "POST",
    path: "/admin/forms/{id}/responses/{sessionId}/unflag",
    resource: "response",
    action: "dispose",
    workspace: "form",
    namesEnvironment: true,
    environmentFrom: "switcher",
  },
  {
    // The tombstone list carries no answer content, so installation-wide operator state
    // rather than a response read.
    method: "GET",
    path: "/admin/erasures",
    resource: "response",
    action: "history",
    workspace: "installation",
    installationOnly: true,
  },
];

// Each is an answer about what the caller holds rather than an act on anything, and each
// narrows its own result to the caller's grants. An exemption list is the thing that
// grows, so a third member is a change somebody reviews.
export const GRANT_EXEMPT_ROUTES: readonly string[] = [
  "GET /admin/me/access",
  "GET /admin/environments",
];

function matchesTemplate(template: string, path: string): boolean {
  const want = template.split("/");
  const got = path.split("/");
  if (want.length !== got.length) return false;
  return want.every((segment, index) => segment.startsWith("{") || segment === got[index]);
}

// `undefined` is a refusal at the middleware, never a pass.
export function policyForRequest(method: string, path: string): RoutePolicy | undefined {
  // Most literal segments wins, so a literal beats a placeholder where both match.
  const candidates = ROUTE_POLICIES.filter(
    (row) => row.method === method && matchesTemplate(row.path, path),
  );
  const first = candidates[0];
  if (first === undefined || candidates.length === 1) return first;
  return candidates.reduce(
    (best, row) => (literalSegments(row.path) > literalSegments(best.path) ? row : best),
    first,
  );
}

function literalSegments(template: string): number {
  return template.split("/").filter((segment) => !segment.startsWith("{")).length;
}
