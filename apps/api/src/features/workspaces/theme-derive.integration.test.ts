import pngjs from "pngjs";
import { listAccessAudit } from "@roonga/qcms-db";
import { CONTAINER_BOOT_TIMEOUT_MS, startTestDb, type TestDb } from "@roonga/qcms-db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createApp } from "../../app.js";
import type { Deps } from "../../deps.js";
import { ADMIN_SESSION_HEADER, registerAdminAuth } from "../../middleware/admin-auth.js";
import { registerRequestEnvironment } from "../../middleware/request-environment.js";
import {
  internalTokenFor,
  makeDeps,
  seedAdminSession,
  seedGrants,
  validEnv,
} from "../../test-support.js";
import { registerLogos } from "../logos/route.js";
import { registerGrantCheck } from "../membership/middleware.js";
import { FakeBrandFetcher } from "./brand-fetcher/fake.js";
import { DeriveResult } from "./schema.js";
import { registerWorkspaces } from "./route.js";
import { registerThemeDerive } from "./theme-derive.js";

const TIMEOUT_MS = 30_000;
const ADMIN_ONLY = { public: false, internal: false, admin: true } as const;
const PUBLIC_ONLY = { public: true, internal: false, admin: false } as const;
const FLAGS_ON = { QCMS_FLAG_AGENT_AUTHORING: "fake", QCMS_FLAG_THEME_DERIVE: "on" } as const;

function logoPng(): Buffer {
  const image = new pngjs.PNG({ width: 4, height: 4 });
  image.data.fill(0x5a);
  return pngjs.PNG.sync.write(image);
}

const PAGE = `<!doctype html><html><head><title>Brand home</title>
<meta name="theme-color" content="#0f766e">
<link rel="apple-touch-icon" href="/touch.png">
<style>body{color:#111111;background:#ffffff;font-family:Inter,sans-serif}</style>
</head><body><img alt="Brand logo" src="/touch.png"></body></html>`;

function site(): FakeBrandFetcher {
  return new FakeBrandFetcher()
    .serve("https://brand.example/", { contentType: "text/html", body: PAGE })
    .serve("https://brand.example/touch.png", { contentType: "image/png", body: logoPng() })
    .serve("https://brand.example/json", { contentType: "application/json", body: "{}" })
    .serve("https://svg.brand.example/", {
      contentType: "text/html",
      body: '<!doctype html><meta name="theme-color" content="#123456"><link rel="icon" type="image/png" href="/i.png">',
    })
    .serve("https://svg.brand.example/i.png", { contentType: "image/svg+xml", body: "<svg/>" })
    .serve("https://sheet.brand.example/", {
      contentType: "text/html",
      body: '<!doctype html><meta name="theme-color" content="#123456"><link rel="stylesheet" href="/s.css">',
    })
    .serve("https://sheet.brand.example/s.css", {
      contentType: "text/html",
      body: "<!doctype html>",
    })
    .redirect("https://www.hops.example/", "https://hops.example/home")
    .serve("https://hops.example/home", {
      contentType: "text/html",
      body:
        '<!doctype html><meta name="theme-color" content="#0f766e">' +
        '<link rel="stylesheet" href="https://static.hops.example/s.css">' +
        '<link rel="icon" type="image/png" href="https://img.hops.example/l.png">',
    })
    .serve("https://static.hops.example/s.css", { contentType: "text/css", body: "a{}" })
    .serve("https://img.hops.example/l.png", { contentType: "image/png", body: logoPng() });
}

let testDb: TestDb;
let internalToken: string;
let editor: { token: string; userId: string };
let siteAdmin: { token: string; userId: string };

/** One set of synthetic keys, so every composition accepts the same channel token. */
const BASE_ENV = validEnv(FLAGS_ON);

function compose(
  env: Record<string, string | undefined>,
  fetcher: FakeBrandFetcher,
): { app: ReturnType<typeof createApp>; deps: Deps } {
  const deps = makeDeps({ db: testDb.db, env: { ...BASE_ENV, ...env }, brandFetcher: fetcher });
  const app = createApp(deps, ADMIN_ONLY, {
    groups: {
      admin: [
        registerAdminAuth,
        registerRequestEnvironment,
        registerGrantCheck,
        registerWorkspaces,
        registerThemeDerive,
      ],
    },
  });
  return { app, deps };
}

let fetcher: FakeBrandFetcher;
let on: ReturnType<typeof compose>;

/** A composition with its own fetcher and limiter, so its requests are its own. */
function fresh(): ReturnType<typeof compose> & { readonly fetcher: FakeBrandFetcher } {
  const own = site();
  return { ...compose({}, own), fetcher: own };
}

beforeAll(async () => {
  testDb = await startTestDb();
  fetcher = site();
  on = compose({}, fetcher);
  internalToken = internalTokenFor(on.deps.config);
  editor = await seedAdminSession(testDb.db, { label: "derive-editor" });
  siteAdmin = await seedAdminSession(testDb.db, {
    label: "derive-site",
    siteAdministrator: true,
    membership: false,
  });
}, CONTAINER_BOOT_TIMEOUT_MS);

afterAll(async () => {
  await testDb?.teardown();
}, CONTAINER_BOOT_TIMEOUT_MS);

async function as(
  app: ReturnType<typeof createApp>,
  token: string,
  method: string,
  path: string,
  body?: unknown,
): Promise<Response> {
  return app.request(`/admin${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      "x-qcms-internal-token": internalTokenFor(on.deps.config),
      [ADMIN_SESSION_HEADER]: token,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function derive(
  workspaceId: string,
  url: string,
  token: string = editor.token,
  app: ReturnType<typeof createApp> = on.app,
): Promise<Response> {
  return as(app, token, "POST", `/workspaces/${workspaceId}/themes/derive`, { url });
}

let counter = 0;

async function newWorkspace(label: string): Promise<string> {
  counter += 1;
  const slug = `${label}-${String(counter)}`;
  const res = await as(on.app, siteAdmin.token, "POST", "/workspaces", { name: slug, slug });
  expect(res.status, await res.clone().text()).toBe(201);
  const { workspace } = (await res.json()) as { workspace: { workspaceId: string } };
  await seedGrants(testDb.db, { userId: editor.userId, workspaceId: workspace.workspaceId });
  return workspace.workspaceId;
}

async function deriveRows(workspaceId: string): Promise<{ actor: string; detail: string }[]> {
  const { rows } = await listAccessAudit(testDb.db, workspaceId, { kind: "derive", limit: 50 });
  return rows.map((row) => ({ actor: row.actor ?? "", detail: row.detail ?? "" }));
}

describe("the derive route's own flag (SEC-18 S1)", { timeout: TIMEOUT_MS }, () => {
  it("is 404 with the agent flag on and the SEC-18 flag off", async () => {
    const workspaceId = await newWorkspace("derive-flag-off");
    const offFetcher = site();
    const off = compose({ QCMS_FLAG_THEME_DERIVE: undefined }, offFetcher);
    expect(off.deps.config.flags.agentAuthoring).toBe("fake");
    expect(off.deps.config.flags.themeDerive).toBe("off");
    const res = await derive(workspaceId, "https://brand.example/", editor.token, off.app);
    expect(res.status).toBe(404);
    expect(offFetcher.requests).toStrictEqual([]);
    expect(await deriveRows(workspaceId)).toStrictEqual([]);
  });
});

describe("deriving a theme (criterion 119)", { timeout: TIMEOUT_MS }, () => {
  it("derives for an Edit forms holder, stores the re-encoded logo and writes a row per fetch", async () => {
    const workspaceId = await newWorkspace("derive-ok");
    const res = await derive(workspaceId, "https://brand.example/");
    expect(res.status, await res.clone().text()).toBe(200);
    const { derived } = (await res.json()) as { derived: unknown };
    const parsed = DeriveResult.parse(derived);
    expect(parsed.face).toBe("inter");
    expect(parsed.logoKey).toMatch(/^[0-9a-f]{64}$/u);
    const text = JSON.stringify(derived);
    expect(text).not.toContain("Brand home");
    expect(text).not.toContain("Brand logo");

    const respondent = createApp(on.deps, PUBLIC_ONLY, { groups: { respondent: [registerLogos] } });
    const served = await respondent.request(`/logos/${parsed.logoKey ?? ""}`, {
      headers: { "x-qcms-internal-token": internalToken },
    });
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("image/png");

    expect(await deriveRows(workspaceId)).toStrictEqual([
      { actor: editor.userId, detail: "host=brand.example" },
      { actor: editor.userId, detail: "host=brand.example" },
    ]);
  });

  it("writes one row per fetch, a refused fetch included, and none for an address never fetched", async () => {
    const workspaceId = await newWorkspace("derive-rows");
    expect((await derive(workspaceId, "https://brand.example/json")).status).toBe(422);
    expect((await derive(workspaceId, "http://brand.example/")).status).toBe(422);
    expect(await deriveRows(workspaceId)).toStrictEqual([
      { actor: editor.userId, detail: "host=brand.example" },
    ]);
  });

  it("names every host contacted: the typed host, the redirect target, the stylesheet's and the logo's (SEC-18 W4)", async () => {
    const workspaceId = await newWorkspace("derive-hosts");
    const res = await derive(workspaceId, "https://www.hops.example/");
    expect(res.status, await res.clone().text()).toBe(200);
    const rows = await deriveRows(workspaceId);
    expect(rows.map((row) => row.detail).sort()).toStrictEqual([
      "host=hops.example",
      "host=img.hops.example",
      "host=static.hops.example",
      "host=www.hops.example",
    ]);
    expect(new Set(rows.map((row) => row.actor))).toStrictEqual(new Set([editor.userId]));
  });

  it("derives without a logo when the logo fetch is refused, and refuses when a stylesheet is", async () => {
    const workspaceId = await newWorkspace("derive-degrade");
    const withoutLogo = await derive(workspaceId, "https://svg.brand.example/");
    expect(withoutLogo.status, await withoutLogo.clone().text()).toBe(200);
    const { derived } = (await withoutLogo.json()) as { derived: unknown };
    expect(DeriveResult.parse(derived).logoKey).toBeNull();

    const badSheet = await derive(workspaceId, "https://sheet.brand.example/");
    expect(badSheet.status).toBe(422);
    expect(await badSheet.text()).toMatch(/THEME_DERIVE_REFUSED/u);
  });

  it("fetches exactly the URL the user typed, first, and nothing the server chose in its place (SEC-18 W2)", async () => {
    const workspaceId = await newWorkspace("derive-typed");
    const typed = fresh();
    const res = await derive(
      workspaceId,
      "https://brand.example/?from=typed",
      editor.token,
      typed.app,
    );
    expect(res.status).toBe(422);
    expect(typed.fetcher.requests).toStrictEqual([
      { url: "https://brand.example/?from=typed", kind: "page" },
    ]);
    const body = await as(
      typed.app,
      editor.token,
      "POST",
      `/workspaces/${workspaceId}/themes/derive`,
      { url: "https://brand.example/", suggestedUrl: "https://svg.brand.example/" },
    );
    expect(body.status).toBe(400);
    expect(typed.fetcher.requests).toHaveLength(1);
  });

  it.each([
    ["a View forms holder", { grants: ["forms.viewer"], owner: false }],
    ["a Publish forms holder", { grants: ["forms.publisher"], owner: false }],
    ["a Workspace administrator with no Edit forms grant", { grants: [], owner: true }],
  ])("refuses %s, and fetches nothing", async (label, grant) => {
    const workspaceId = await newWorkspace("derive-refused");
    const caller = await seedAdminSession(testDb.db, {
      label: `derive-${label.replaceAll(/\W+/gu, "-").toLowerCase()}`,
      workspaceId,
      ...grant,
    });
    const before = fetcher.requests.length;
    const res = await derive(workspaceId, "https://brand.example/", caller.token);
    expect(res.status).toBe(403);
    expect(fetcher.requests.length).toBe(before);
    expect(await deriveRows(workspaceId)).toStrictEqual([]);
  });

  it("refuses a Site administrator holding no Edit forms grant there, and an editor of another workspace", async () => {
    const workspaceId = await newWorkspace("derive-site-admin");
    const elsewhere = await newWorkspace("derive-elsewhere");
    const siteAdministrator = await seedAdminSession(testDb.db, {
      label: "derive-site-admin",
      siteAdministrator: true,
      membership: false,
    });
    const otherEditor = await seedAdminSession(testDb.db, {
      label: "derive-other-editor",
      owner: false,
      workspaceId: elsewhere,
      grants: ["forms.editor"],
    });
    for (const token of [siteAdministrator.token, otherEditor.token]) {
      expect((await derive(workspaceId, "https://brand.example/", token)).status).toBe(403);
    }
    expect(await deriveRows(workspaceId)).toStrictEqual([]);
  });
});

describe("a derived theme is a savable theme", { timeout: TIMEOUT_MS }, () => {
  it("saves the derive's own output, logo key and all, and reads it back unchanged", async () => {
    const workspaceId = await newWorkspace("derive-round-trip");
    const res = await derive(workspaceId, "https://brand.example/");
    expect(res.status, await res.clone().text()).toBe(200);
    const { derived } = (await res.json()) as { derived: unknown };
    const parsed = DeriveResult.parse(derived);
    expect(parsed.logoKey).toMatch(/^[0-9a-f]{64}$/u);

    // The body the drawer sends: the derive's colours, face and logo, under a name.
    const saved = await as(on.app, editor.token, "POST", `/workspaces/${workspaceId}/themes`, {
      name: "From the site",
      palettes: parsed.palettes,
      face: parsed.face,
      corners: "subtle",
      pageTint: parsed.pageTint,
      logoKey: parsed.logoKey,
      sourceHost: "brand.example",
    });
    expect(saved.status, await saved.clone().text()).toBe(201);
    const { theme } = (await saved.json()) as {
      theme: { themeId: string; name: string; palettes: unknown; face: string; logoKey: string };
    };
    expect(theme.name).toBe("From the site");
    expect(theme.palettes).toStrictEqual(parsed.palettes);
    expect(theme.face).toBe(parsed.face);
    expect(theme.logoKey).toBe(parsed.logoKey);

    const read = await as(
      on.app,
      editor.token,
      "GET",
      `/workspaces/${workspaceId}/themes/${theme.themeId}`,
    );
    expect(read.status).toBe(200);
    expect(((await read.json()) as { theme: { palettes: unknown } }).theme.palettes).toStrictEqual(
      parsed.palettes,
    );
  });
});

describe("one refusal for every cause (SEC-18 F10)", { timeout: TIMEOUT_MS }, () => {
  it("answers byte-identical bodies whatever refused the fetch", async () => {
    const workspaceId = await newWorkspace("derive-uniform");
    // Its own limiter, so the earlier suites' derives leave this one's budget whole.
    const fresh = compose({}, site());
    const causes = [
      "http://brand.example/",
      "https://brand.example:8443/",
      "https://user:pw@brand.example/",
      "https://10.0.0.1/",
      "https://[::1]/",
      "https://unknown.example/",
      "https://brand.example/json",
      "https://sheet.brand.example/",
      "not a url",
    ];
    const answers = await Promise.all(
      causes.map(async (url) => {
        const res = await derive(workspaceId, url, editor.token, fresh.app);
        return `${String(res.status)} ${await res.text()}`;
      }),
    );
    expect([...new Set(answers)]).toStrictEqual([answers[0]]);
    expect(answers[0]).toMatch(/^422 .*THEME_DERIVE_REFUSED/u);
  });
});

describe("rate limits per user and per workspace (SEC-18 W3)", { timeout: TIMEOUT_MS }, () => {
  it("refuses past the per-user budget, and past the workspace's across users", async () => {
    const limited = compose(
      {
        QCMS_RL_THEME_DERIVE_USER_MAX: "2",
        QCMS_RL_THEME_DERIVE_WORKSPACE_MAX: "3",
      },
      site(),
    );
    const workspaceId = await newWorkspace("derive-limits");
    const second = await seedAdminSession(testDb.db, {
      label: "derive-second-editor",
      owner: false,
      workspaceId,
      grants: ["forms.editor"],
    });
    const statuses: number[] = [];
    for (const token of [editor.token, editor.token, editor.token, second.token, second.token]) {
      statuses.push(
        (await derive(workspaceId, "https://brand.example/", token, limited.app)).status,
      );
    }
    expect(statuses).toStrictEqual([200, 200, 429, 200, 429]);
  });

  it("spends none of the workspace's budget on a method the path does not serve", async () => {
    const limited = compose({ QCMS_RL_THEME_DERIVE_WORKSPACE_MAX: "2" }, site());
    const workspaceId = await newWorkspace("derive-unrouted");
    const stranger = await seedAdminSession(testDb.db, { label: "derive-stranger" });

    // Only the two limiters are mounted at this path, both as `ALL`, so a method with no
    // route of its own must still be refused by the grant check before either of them runs.
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const refused = await as(
        limited.app,
        stranger.token,
        "PATCH",
        `/workspaces/${workspaceId}/themes/derive`,
        { url: "https://brand.example/" },
      );
      expect(refused.status).toBe(403);
      const body = (await refused.json()) as { error?: { code?: string } };
      expect(body.error?.code).toBe("ROUTE_NOT_AUTHORIZED");
    }

    const statuses: number[] = [];
    for (let attempt = 0; attempt < 3; attempt += 1) {
      statuses.push(
        (await derive(workspaceId, "https://brand.example/", editor.token, limited.app)).status,
      );
    }
    expect(statuses).toStrictEqual([200, 200, 429]);
  });
});
