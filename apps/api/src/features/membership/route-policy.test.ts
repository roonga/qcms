import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { createApp } from "../../app.js";
import { appGroups } from "../../registrars.js";
import { makeDeps, validEnv } from "../../test-support.js";
import { ACTIONS, isEnvironmentScoped, readsOneEnvironment } from "./policy.js";
import {
  AGENT_SCREEN_CELLS,
  GRANT_EXEMPT_ROUTES,
  OPERATIONAL_CELLS,
  ROUTE_POLICIES,
  policyForRequest,
} from "./route-policy.js";

const ADMIN_OPENAPI = fileURLToPath(
  new URL("../../../../../docs/openapi/admin.json", import.meta.url),
);

const VERBS = new Set(["get", "post", "put", "patch", "delete"]);

// The shipped document is generated with every flag off, so a flag-gated admin route is
// invisible to the derivation below and has to be named here instead.
const FLAG_GATED_ROUTES: readonly string[] = [
  "POST /admin/assist",
  "POST /admin/forms/{id}/draft/assist",
  "POST /admin/forms/{id}/draft/assist/accept",
  "POST /admin/forms/{id}/draft/proposed/card",
];

// The mutating admin routes whose handlers write no audit row at all, each checked against
// its handler. A route added here is a claim about that handler, so adding one is a change
// somebody reviews; the alternative is naming the kind on the row itself.
const WRITES_NO_AUDIT_ROW: readonly string[] = [
  // Proves a password to open a step-up window; nothing is changed and nothing is recorded.
  "POST /admin/step-up",
  // Authoring a theme, a logo or a palette changes no form and no workspace setting. Only
  // the appearance lock beside them is a setting, and only the derive fetch is audited.
  "POST /admin/workspaces/{id}/themes",
  "PUT /admin/workspaces/{id}/themes/{themeId}",
  "DELETE /admin/workspaces/{id}/themes/{themeId}",
  "POST /admin/workspaces/{id}/themes/logo",
  "POST /admin/workspaces/{id}/themes/{themeId}/logo",
  "POST /admin/workspaces/{id}/themes/palette",
  // Question authoring: the version history is the record, as a draft's own history is.
  "POST /admin/questions",
  "POST /admin/questions/{id}/versions",
  "PUT /admin/questions/{id}/versions/{v}",
  "POST /admin/questions/{id}/versions/{v}/deprecate",
  "POST /admin/questions/{id}/versions/{v}/publish",
  // Form authoring, including the agent's own writes: the draft, the version and the agent
  // action rows are each their own record, and none of them reaches response data.
  "POST /admin/forms",
  "PUT /admin/forms/{id}/draft",
  "POST /admin/forms/{id}/draft/assist/accept",
  "POST /admin/forms/{id}/draft/proposed/card",
  "POST /admin/forms/{id}/draft/validate",
  "POST /admin/forms/{id}/draft/preview",
  "POST /admin/forms/{id}/draft/preview-condition",
  "PATCH /admin/forms/{id}/settings",
  // Freezing, releasing and closing are recorded as versions and releases. The two routes
  // that can hold a publish for an approver instead carry `approval` on their own rows.
  "POST /admin/forms/{id}/publish",
  "POST /admin/forms/{id}/release-review",
  "POST /admin/forms/{id}/releases",
  "POST /admin/forms/{id}/release-batch",
  "POST /admin/forms/{id}/close",
  "POST /admin/forms/{id}/reopen",
  // Delivery state, never response content: the outbox row is its own record.
  "POST /admin/forms/{id}/deliveries/{deliveryId}/redeliver",
  // A disposition on a flag rather than a read or an erasure; the criterion 8 case asserts
  // that this one carries no response audit kind.
  "POST /admin/forms/{id}/responses/{sessionId}/unflag",
];

function servedRoutes(): readonly string[] {
  const document = JSON.parse(readFileSync(ADMIN_OPENAPI, "utf8")) as {
    paths: Record<string, Record<string, unknown>>;
  };
  const served: string[] = [];
  for (const [path, operations] of Object.entries(document.paths)) {
    if (!path.startsWith("/admin/")) continue;
    for (const verb of Object.keys(operations)) {
      if (VERBS.has(verb)) served.push(`${verb.toUpperCase()} ${path}`);
    }
  }
  return served.sort();
}

describe("the route table and the mounted admin surface stay in step", () => {
  const served = servedRoutes();

  it("read a document that looks like the real one (the fixture is real)", () => {
    expect(served.length).toBeGreaterThan(30);
    expect(served).toContain("GET /admin/forms");
    expect(served).toContain("GET /admin/forms/{id}/responses");
  });

  it("has a row for every admin route the API serves", () => {
    const missing = served.filter((route) => {
      if (GRANT_EXEMPT_ROUTES.includes(route)) return false;
      const [method, path] = route.split(" ");
      return policyForRequest(method ?? "", path ?? "") === undefined;
    });
    expect(
      missing,
      "an admin route has no row in ROUTE_POLICIES, so nobody decided who may call it. " +
        "Add the row (and its probe in apps/api/e2e/security/surfaces.ts) in the same change.",
    ).toEqual([]);
  });

  it("has no row for a route the API does not serve", () => {
    const orphans = ROUTE_POLICIES.map((row) => `${row.method} ${row.path}`).filter(
      (route) => !served.includes(route) && !FLAG_GATED_ROUTES.includes(route),
    );
    expect(orphans, "ROUTE_POLICIES names a route the admin document does not serve").toEqual([]);
  });

  it("has a row for each flag-gated admin route the document cannot show", () => {
    for (const route of FLAG_GATED_ROUTES) {
      const [method, path] = route.split(" ");
      expect(
        policyForRequest(method ?? "", path ?? ""),
        `${route} is mounted behind a flag and has no row, so with the flag on nobody ` +
          "decided who may call it",
      ).toBeDefined();
    }
    const accept = policyForRequest("POST", "/admin/forms/frm_x/draft/assist/accept");
    expect(accept?.resource).toBe("form");
    expect(accept?.action).toBe("write");
    expect(accept?.also).toEqual([{ resource: "question", action: "write" }]);
    expect(accept?.namesEnvironment).toBeUndefined();
  });

  it("exempts exactly two routes from needing a grant, and names both", () => {
    expect([...GRANT_EXEMPT_ROUTES]).toEqual(["GET /admin/me/access", "GET /admin/environments"]);
  });
});

describe("every row names an action the policy declares", () => {
  it.each(ROUTE_POLICIES.map((row) => [`${row.method} ${row.path}`, row] as const))(
    "%s names a real (resource, action)",
    (_label, row) => {
      const actions: readonly string[] | undefined = ACTIONS[row.resource];
      expect(actions, `${row.resource} is not a declared resource`).toBeDefined();
      expect(actions).toContain(row.action);
    },
  );

  it("declares where every environment-naming row takes its environment from", () => {
    // The environment the policy checks must be the one the handler acts in: a row that
    // read the body first and fell back to the switcher would authorise against `test`
    // while a route declaring no body acted in production.
    const document = JSON.parse(readFileSync(ADMIN_OPENAPI, "utf8")) as {
      paths: Record<string, Record<string, unknown>>;
      components?: { schemas?: Record<string, { properties?: Record<string, unknown> }> };
    };

    const declaresEnvironment = (row: (typeof ROUTE_POLICIES)[number]): boolean => {
      const operation = document.paths[row.path]?.[row.method.toLowerCase()] as
        | {
            requestBody?: {
              content?: {
                "application/json"?: {
                  schema?: { $ref?: string; properties?: Record<string, unknown> };
                };
              };
            };
          }
        | undefined;
      const schema = operation?.requestBody?.content?.["application/json"]?.schema;
      if (schema === undefined) return false;
      const resolved =
        schema.$ref === undefined
          ? schema
          : document.components?.schemas?.[schema.$ref.split("/").pop() ?? ""];
      return resolved?.properties !== undefined && "environment" in resolved.properties;
    };

    const declaresEnvironmentQuery = (row: (typeof ROUTE_POLICIES)[number]): boolean => {
      const operation = document.paths[row.path]?.[row.method.toLowerCase()] as
        { parameters?: { name?: string; in?: string; required?: boolean }[] } | undefined;
      return (
        operation?.parameters?.some(
          (parameter) =>
            parameter.name === "environment" &&
            parameter.in === "query" &&
            parameter.required === true,
        ) === true
      );
    };

    for (const row of ROUTE_POLICIES) {
      const label = `${row.method} ${row.path}`;
      // A flag-gated route has no document entry to compare against, so the only source
      // it may name is the switcher's header, which no document would show either.
      if (FLAG_GATED_ROUTES.includes(label)) {
        if (row.namesEnvironment === true) {
          expect(row.environmentFrom, `${label} is flag-gated`).toBe("switcher");
        } else {
          expect(row.environmentFrom, `${label} names no environment`).toBeUndefined();
        }
        continue;
      }
      if (row.namesEnvironment !== true) {
        expect(row.environmentFrom, `${label} names no environment`).toBeUndefined();
        continue;
      }
      expect(
        row.environmentFrom,
        `${label} must say where its environment comes from`,
      ).toBeDefined();
      expect(row.environmentFrom === "body", `${label}: environmentFrom vs its OpenAPI body`).toBe(
        declaresEnvironment(row),
      );
      expect(
        row.environmentFrom === "query",
        `${label}: environmentFrom vs its OpenAPI query parameters`,
      ).toBe(declaresEnvironmentQuery(row));
    }
  });

  it("names an environment exactly when a cell it decides is environment-scoped or one environment's rows", () => {
    // An `anyOf` union is admitted as statements, never judged against an environment, so
    // it is deliberately not part of this test: the handler narrows per environment.
    for (const row of ROUTE_POLICIES) {
      const cells = [{ resource: row.resource, action: row.action }, ...(row.also ?? [])];
      const scoped = cells.some(
        (cell) =>
          isEnvironmentScoped(cell.resource, cell.action) ||
          (row.installationOnly !== true && readsOneEnvironment(cell.resource, cell.action)),
      );
      const decidesPerEnvironment = row.anyOf !== undefined && row.environmentFrom !== undefined;
      expect(row.namesEnvironment === true, `${row.method} ${row.path}`).toBe(
        scoped || decidesPerEnvironment,
      );
    }
  });

  it("puts every grant holder on the workspace list and names no environment (criterion 26)", () => {
    const list = policyForRequest("GET", "/admin/workspaces");
    expect(list?.workspace).toBe("caller");
    expect(list?.namesEnvironment).toBeUndefined();
    expect(list?.anyOf?.map((cell) => `${cell.resource}:${cell.action}`)).toEqual([
      "workspace:read",
      "form:read",
      "response:read",
      "response:erase",
    ]);
  });

  it("gives the list, operations and agent rows their cell unions, and no other row an `anyOf`", () => {
    const withAnyOf = ROUTE_POLICIES.filter((row) => row.anyOf !== undefined);
    expect([...withAnyOf.map((row) => `${row.method} ${row.path}`)].sort()).toEqual([
      "GET /admin/operations/forms",
      "GET /admin/workspaces",
      "POST /admin/assist",
    ]);
    // The agent row serves every screen, so its union is the screens' own first cells and
    // the screen's own cell is checked by its context builder.
    const agent = policyForRequest("POST", "/admin/assist");
    expect(agent?.anyOf).toBe(AGENT_SCREEN_CELLS);
    expect(agent?.workspace).toBe("caller");
    expect(agent?.environmentFrom).toBe("switcher");
    const row = policyForRequest("GET", "/admin/operations/forms");
    expect(row?.resource).toBe("form");
    expect(row?.action).toBe("read");
    expect(row?.workspace).toBe("caller");
    expect(row?.environmentFrom).toBe("query");
    expect(row?.anyOf?.map((cell) => `${cell.resource}:${cell.action}`)).toEqual([
      "form:read",
      "response:read",
      "response:erase",
      "response:dispose",
    ]);
    // Aggregate response counts do not read answer content and therefore write no response-read audit row.
    expect(row?.audit).toBeUndefined();
    // The same list the capability projection reads, so the two cannot disagree.
    expect(row?.anyOf).toBe(OPERATIONAL_CELLS);
  });

  it("evaluates every batch route's cell per destination, and names every row that does", () => {
    const perTarget = ROUTE_POLICIES.filter((row) => row.environmentFrom === "targets");
    expect([...perTarget.map((row) => `${row.method} ${row.path}`)].sort()).toEqual([
      "POST /admin/forms/{id}/publish-batch",
      "POST /admin/forms/{id}/release-batch",
    ]);
    // Each declares a `targets` array and no `environment` of its own, so the gate reads
    // exactly the list the handler acts on.
    const document = JSON.parse(readFileSync(ADMIN_OPENAPI, "utf8")) as {
      paths: Record<string, Record<string, { requestBody?: unknown }>>;
      components?: { schemas?: Record<string, { properties?: Record<string, unknown> }> };
    };
    for (const row of perTarget) {
      const operation = document.paths[row.path]?.[row.method.toLowerCase()] as {
        requestBody?: { content?: { "application/json"?: { schema?: { $ref?: string } } } };
      };
      const ref = operation.requestBody?.content?.["application/json"]?.schema?.$ref ?? "";
      const schema = document.components?.schemas?.[ref.split("/").pop() ?? ""];
      expect(Object.keys(schema?.properties ?? {}), `${row.method} ${row.path}`).toContain(
        "targets",
      );
      expect(Object.keys(schema?.properties ?? {})).not.toContain("environment");
    }
    // The release half is environment-scoped on both, which is what makes the per-target
    // evaluation the thing that authorises a destination.
    const release = policyForRequest("POST", "/admin/forms/frm_x/release-batch");
    expect(release?.resource).toBe("release");
    expect(release?.action).toBe("create");
    const publish = policyForRequest("POST", "/admin/forms/frm_x/publish-batch");
    expect(publish?.resource).toBe("form");
    expect(publish?.action).toBe("publish");
    expect(publish?.also).toEqual([
      { resource: "form", action: "write" },
      { resource: "release", action: "create" },
    ]);
  });

  it("keeps the release-workflow write out of every grant's reach and its read in three", () => {
    const write = policyForRequest("PUT", "/admin/release-workflow");
    expect(write?.installationOnly).toBe(true);
    expect(write?.workspace).toBe("installation");

    expect(write?.resource).toBe("workspace");
    expect(write?.action).toBe("update");
    expect(write?.audit).toBe("setting");
    const read = policyForRequest("GET", "/admin/release-workflow");
    expect(read?.resource).toBe("release");
    expect(read?.action).toBe("read");
    expect(read?.workspace).toBe("caller");
    expect(read?.installationOnly).toBeUndefined();
  });

  it("names exactly twenty-two installation-only rows", () => {
    expect(
      ROUTE_POLICIES.filter((row) => row.installationOnly === true).map(
        (row) => `${row.method} ${row.path}`,
      ),
    ).toEqual([
      "GET /admin/accounts",
      "POST /admin/accounts",
      "GET /admin/accounts/{id}",
      "POST /admin/accounts/{id}/demote",
      "POST /admin/accounts/{id}/disable",
      "GET /admin/accounts/{id}/holdings",
      "POST /admin/accounts/{id}/promote",
      "POST /admin/accounts/{id}/reactivate",
      "POST /admin/accounts/{id}/reset",
      "POST /admin/accounts/{id}/sign-in-link",
      "GET /admin/approval-requests",
      "GET /admin/approval-requests/{id}",
      "POST /admin/approval-requests/{id}/approve",
      "POST /admin/approval-requests/{id}/reject",
      "POST /admin/step-up",
      "POST /admin/workspaces",
      "PUT /admin/workspaces/{id}/shared",
      "PUT /admin/release-workflow",
      "DELETE /admin/logos/{key}",
      "GET /admin/site-audit",
      "GET /admin/outbox/dead-letters",
      "GET /admin/erasures",
    ]);
  });

  it("names every row that takes more than one cell, and spells out the publish rows", () => {
    const withSecond = ROUTE_POLICIES.filter((row) => row.also !== undefined);
    expect([...withSecond.map((row) => `${row.method} ${row.path}`)].sort()).toEqual([
      "POST /admin/forms/{id}/draft/assist/accept",
      "POST /admin/forms/{id}/publish",
      "POST /admin/forms/{id}/publish-and-release",
      "POST /admin/forms/{id}/publish-batch",
    ]);
    const combined = policyForRequest("POST", "/admin/forms/frm_x/publish-and-release");
    expect(combined?.resource).toBe("form");
    expect(combined?.action).toBe("publish");
    expect(combined?.also).toEqual([
      { resource: "form", action: "write" },
      { resource: "release", action: "create" },
    ]);
    expect(combined?.environmentFrom).toBe("body");
  });

  it("takes Edit forms as well as Publish forms to freeze a version (criterion 4)", () => {
    const freeze = policyForRequest("POST", "/admin/forms/frm_x/publish");
    expect(freeze?.resource).toBe("form");
    expect(freeze?.action).toBe("publish");
    expect(freeze?.also).toEqual([{ resource: "form", action: "write" }]);
  });

  it("no longer moves a question between workspaces (criterion 107)", () => {
    expect(policyForRequest("POST", "/admin/questions/q_x/workspace")).toBeUndefined();
  });

  it("takes Edit forms in the source to move a form, and the same cell to preview it", () => {
    const move = policyForRequest("POST", "/admin/forms/frm_x/workspace");
    expect(move?.resource).toBe("form");
    expect(move?.action).toBe("write");
    // Not a Workspace administrator cell: a holder of Edit forms in both workspaces who
    // administers neither asks for the move, and an approver applies it (criterion 102).
    expect(move?.also).toBeUndefined();

    const preview = policyForRequest("GET", "/admin/forms/frm_x/workspace/preview");
    expect(preview?.resource).toBe("form");
    expect(preview?.action).toBe("write");
    expect(preview?.workspace).toBe("form");
  });
});

describe("the audit column and the response routes agree (criterion 8)", () => {
  it("marks every response read, export and erasure with its SEC-15 kind", () => {
    const expected: Readonly<Record<string, "read" | "export" | "erasure">> = {
      read: "read",
      export: "export",
      erase: "erasure",
    };
    for (const row of ROUTE_POLICIES) {
      if (row.resource !== "response") continue;
      // These paths read or write no answer content, so they carry no response audit kind.
      if (
        row.path.endsWith("/unflag") ||
        row.path.endsWith("/erasure-scope") ||
        row.path.endsWith("/tombstone") ||
        row.path === "/admin/erasures"
      ) {
        expect(row.audit, `${row.method} ${row.path}`).toBeUndefined();
        continue;
      }
      expect(row.audit, `${row.method} ${row.path}`).toBe(expected[row.action]);
    }
  });

  it("gives every mutating route an audit kind, or names it as writing no row", () => {
    const undeclared = ROUTE_POLICIES.filter(
      (row) => row.method !== "GET" && row.audit === undefined,
    ).map((row) => `${row.method} ${row.path}`);

    expect(
      undeclared.filter((route) => !WRITES_NO_AUDIT_ROW.includes(route)),
      "a mutating admin route declares no audit kind and is not named as writing no row. " +
        "Read its handler: give the row its kind, or add the route to WRITES_NO_AUDIT_ROW.",
    ).toEqual([]);
    expect(
      WRITES_NO_AUDIT_ROW.filter((route) => !undeclared.includes(route)),
      "WRITES_NO_AUDIT_ROW names a route that is gone, is a GET, or now declares a kind",
    ).toEqual([]);
  });

  it("names further kinds only beside a primary one, each once per table", () => {
    for (const row of ROUTE_POLICIES) {
      if (row.alsoAudit === undefined) continue;
      const route = `${row.method} ${row.path}`;
      expect(row.audit, route).toBeDefined();
      expect(row.alsoAudit.length, route).toBeGreaterThan(0);
      const named = row.alsoAudit.map(({ table, kind }) => `${table}:${kind}`);
      expect(new Set(named).size, route).toBe(named.length);
    }
  });

  it("pins the full kind list of every route that declares further kinds", () => {
    const declared = Object.fromEntries(
      ROUTE_POLICIES.filter((row) => row.alsoAudit !== undefined).map((row) => [
        `${row.method} ${row.path}`,
        [row.audit, ...(row.alsoAudit ?? []).map(({ table, kind }) => `${table}:${kind}`)],
      ]),
    );
    expect(declared).toEqual({
      "POST /admin/accounts/{id}/demote": ["administrator", "site:approval"],
      "POST /admin/accounts/{id}/disable": ["account", "site:approval", "access:account"],
      "POST /admin/accounts/{id}/promote": ["administrator", "site:approval"],
      "POST /admin/accounts/{id}/reactivate": ["account", "access:account"],
      "POST /admin/accounts/{id}/reset": ["account", "site:approval", "access:account"],
      "POST /admin/approval-requests/{id}/approve": [
        "approval",
        "site:administrator",
        "site:account",
        "access:account",
      ],
      "POST /admin/workspaces": ["workspace", "access:grant"],
      "PUT /admin/workspaces/{id}/shared": ["library", "access:setting"],
      "DELETE /admin/logos/{key}": ["logo", "access:setting"],
      "PUT /admin/workspaces/{id}/members/{userId}": ["administrator", "site:account"],
      "DELETE /admin/workspaces/{id}/members/{userId}": ["revoke", "access:administrator"],
      "PUT /admin/workspaces/{id}/access-groups/{teamId}": [
        "group",
        "access:approval",
        "access:grant",
        "site:account",
      ],
      "DELETE /admin/workspaces/{id}/access-groups/{teamId}": ["group", "access:revoke"],
      "POST /admin/workspaces/{id}/access-groups/{teamId}/holders": [
        "grant",
        "access:approval",
        "site:account",
      ],
      "POST /admin/workspaces/{id}/access-groups/{teamId}/holders/{userId}/reconfirm": [
        "grant",
        "site:account",
      ],
      "PUT /admin/workspaces/{id}/settings": ["setting", "access:approval"],
      "POST /admin/workspaces/{id}/approval-requests/{requestId}/approve": [
        "approval",
        "access:setting",
        "access:group",
        "access:grant",
        "site:account",
      ],
      "POST /admin/forms/{id}/workspace": ["setting", "access:approval"],
    });
  });

  it("marks every membership write with its audit kind (criterion 19)", () => {
    const writes = ROUTE_POLICIES.filter(
      (row) => row.resource === "membership" && row.action === "write",
    );
    expect(writes.length).toBeGreaterThan(4);
    // Every write path records something: no membership write is unaudited.
    expect(writes.filter((row) => row.audit === undefined)).toEqual([]);
    // `account` is the self-service pair's kind: the caller is the subject, so what the row
    // records is an account act rather than a grant somebody else was given.
    expect(new Set(writes.map((row) => row.audit))).toEqual(
      new Set(["grant", "revoke", "group", "administrator", "account"]),
    );
  });

  it("names exactly the three self-service rows, each audited and reaching no grant", () => {
    const selfService = ROUTE_POLICIES.filter((row) => row.selfService === true);
    expect(selfService.map((row) => `${row.method} ${row.path}`)).toEqual([
      "POST /admin/me/sessions/revoke-others",
      "POST /admin/me/two-factor/replace",
      "POST /admin/me/two-factor/replace/verify",
    ]);
    for (const row of selfService) {
      expect(row.audit, `${row.method} ${row.path}`).toBe("account");
      expect(row.workspace, `${row.method} ${row.path}`).toBe("installation");
      // Not installation-only: an installation-only row is one no role reaches, and these
      // reach every account for itself.
      expect(row.installationOnly, `${row.method} ${row.path}`).toBeUndefined();
      expect(row.path.startsWith("/admin/me/"), `${row.method} ${row.path}`).toBe(true);
    }
  });

  it("gives the member row's routes the administrator and revoke kinds (criteria 86, 111)", () => {
    expect(policyForRequest("PUT", "/admin/workspaces/org_x/members/usr_y")?.audit).toBe(
      "administrator",
    );
    expect(policyForRequest("DELETE", "/admin/workspaces/org_x/members/usr_y")).toMatchObject({
      resource: "membership",
      action: "write",
      workspace: "path",
      audit: "revoke",
    });
  });

  it("marks the workspace settings route as the `setting` kind (criterion 22)", () => {
    const row = policyForRequest("PUT", "/admin/workspaces/org_x/settings");
    expect(row?.audit).toBe("setting");
  });

  it("gives every theme route Edit forms and the lock the administrator's cell (criteria 118, 120)", () => {
    for (const [method, path] of [
      ["GET", "/admin/workspaces/org_x/themes"],
      ["POST", "/admin/workspaces/org_x/themes"],
      ["GET", "/admin/workspaces/org_x/themes/thm_x"],
      ["PUT", "/admin/workspaces/org_x/themes/thm_x"],
      ["DELETE", "/admin/workspaces/org_x/themes/thm_x"],
      ["POST", "/admin/workspaces/org_x/themes/thm_x/logo"],
      ["POST", "/admin/workspaces/org_x/themes/logo"],
    ] as const) {
      expect(policyForRequest(method, path), `${method} ${path}`).toMatchObject({
        resource: "form",
        action: "write",
        workspace: "path",
      });
    }

    // A theme-less logo is a literal segment where a theme id would be, so the two
    // routes have to stay told apart in both directions.
    expect(policyForRequest("POST", "/admin/workspaces/org_x/themes/logo")).not.toBe(
      policyForRequest("POST", "/admin/workspaces/org_x/themes/thm_x/logo"),
    );

    const lock = policyForRequest("PUT", "/admin/workspaces/org_x/appearance-lock");
    expect(lock).toMatchObject({
      resource: "workspace",
      action: "update",
      workspace: "path",
      audit: "setting",
    });
    expect(lock?.installationOnly).toBeUndefined();
  });

  it("puts the logo takedown out of every role's reach", () => {
    const row = policyForRequest("DELETE", `/admin/logos/${"a".repeat(64)}`);
    expect(row).toMatchObject({
      resource: "workspace",
      action: "update",
      workspace: "installation",
      installationOnly: true,
    });
  });

  it("makes the builder preview's logo read a form read in the form's workspace", () => {
    const row = policyForRequest("GET", `/admin/forms/frm_x/logos/${"a".repeat(64)}`);
    expect(row).toMatchObject({ resource: "form", action: "read", workspace: "form" });
    expect(row?.installationOnly).toBeUndefined();
  });

  it("marks the archive route as the `setting` kind, as a rename is (section 11)", () => {
    const row = policyForRequest("POST", "/admin/workspaces/org_x/archive");
    expect(row).toMatchObject({
      resource: "workspace",
      action: "archive",
      workspace: "path",
      audit: "setting",
    });
  });

  it("gives the rename route the workspace administrator's cell, in the named workspace (criterion 97)", () => {
    const row = policyForRequest("PUT", "/admin/workspaces/org_x/name");
    expect(row).toMatchObject({
      resource: "workspace",
      action: "update",
      workspace: "path",
      audit: "setting",
    });
    expect(row?.installationOnly).toBeUndefined();
  });
});

describe("matching a request to a row", () => {
  it("matches a placeholder against exactly one segment", () => {
    expect(policyForRequest("GET", "/admin/forms/frm_x")?.action).toBe("read");
    expect(policyForRequest("GET", "/admin/forms/frm_x/nothing")).toBeUndefined();
  });

  it("prefers the more specific template when two match", () => {
    const row = policyForRequest("GET", "/admin/forms/frm_x/responses/ses_y");
    expect(row?.resource).toBe("response");
    expect(row?.action).toBe("read");
  });

  it("answers undefined for a path with no row, which the middleware refuses", () => {
    expect(policyForRequest("GET", "/admin/not-a-route")).toBeUndefined();
    expect(policyForRequest("DELETE", "/admin/forms")).toBeUndefined();
  });
});

describe("what the grant check will read as middleware", () => {
  // An `ALL` match at a wildcard template is read as middleware, so a handler registered
  // that way is served with no grant check. Counted rather than listed, because a second
  // handler at `/admin/*` is what a list of paths cannot tell from the middleware there.
  const ADMIN_ALL_HANDLERS: Readonly<Record<string, number>> = {
    // `use("*")` each: the internal-token gate, the session gate, the request environment,
    // this check, and the agent provenance reader's pair.
    "/admin/*": 6,
    // Rate limiters at a concrete path, which the check reads as routed and refuses.
    "/admin/assist": 1,
    "/admin/me/two-factor/replace/verify": 1,
    "/admin/forms/:id/draft/assist": 1,
    "/admin/forms/:id/draft/proposed/card": 1,
    // One derive limiter per key, per user and per workspace.
    "/admin/workspaces/:id/themes/derive": 2,
  };

  it("mounts exactly the `ALL` handlers named here and no others", () => {
    const deps = makeDeps({
      env: validEnv({
        QCMS_FLAG_AGENT_AUTHORING: "fake",
        QCMS_AGENT_MODEL: "fake-model",
        QCMS_FLAG_THEME_DERIVE: "on",
      }),
    });
    const app = createApp(
      deps,
      { public: false, internal: false, admin: true },
      {
        groups: appGroups,
      },
    );

    const counted: Record<string, number> = {};
    for (const route of app.routes) {
      if (route.method !== "ALL" || !route.path.startsWith("/admin")) continue;
      counted[route.path] = (counted[route.path] ?? 0) + 1;
    }

    expect(
      counted,
      "the admin group's `ALL` handlers have changed. The grant check reads an `ALL` match " +
        "at a wildcard template as middleware, so register a handler with its own method, " +
        "or update the count here once the new one is confirmed to serve nothing.",
    ).toEqual(ADMIN_ALL_HANDLERS);
  });
});
