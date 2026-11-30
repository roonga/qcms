import { describe, expect, it } from "vitest";

import { createApp } from "../../app.js";
import { registerGrantCheck } from "../membership/middleware.js";
import { ADMIN_SESSION_HEADER, registerAdminAuth } from "../../middleware/admin-auth.js";
import { internalTokenFor, makeDeps } from "../../test-support.js";
import { registerLinks } from "./route.js";

const ADMIN_ONLY = { public: false, internal: false, admin: true } as const;
const PUBLIC_ONLY = { public: true, internal: false, admin: false } as const;
const adminGroups = { groups: { admin: [registerAdminAuth, registerGrantCheck, registerLinks] } };

interface ErrBody {
  error: { code: string; message: string };
}

describe("links admin auth seam", () => {
  it("rejects a create with no admin session → 401 (before any handler)", async () => {
    const deps = makeDeps();
    const app = createApp(deps, ADMIN_ONLY, adminGroups);
    const res = await app.request("/admin/forms/frm_x/links", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-qcms-internal-token": internalTokenFor(deps.config),
      },
      body: JSON.stringify({ expiresAt: "2026-12-31T00:00:00.000Z" }),
    });
    expect(res.status).toBe(401);
    expect(((await res.json()) as ErrBody).error.code).toBe("unauthorized");
  });

  it("revoke is equally gated with no admin session → 401", async () => {
    const deps = makeDeps();
    const app = createApp(deps, ADMIN_ONLY, adminGroups);
    const res = await app.request("/admin/forms/frm_x/links/lnk_x/revoke", {
      method: "POST",
      headers: { "x-qcms-internal-token": internalTokenFor(deps.config) },
    });
    expect(res.status).toBe(401);
  });
});

describe("links admin group is absent in a public-only process (ADR-09)", () => {
  it("an admin link route 404s - the group is not mounted, not merely forbidden", async () => {
    const deps = makeDeps();
    const app = createApp(deps, PUBLIC_ONLY, adminGroups);
    const res = await app.request("/admin/forms/frm_x/links", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-qcms-internal-token": internalTokenFor(deps.config),
        // Unmounted group: nothing runs, so this value is never verified.
        [ADMIN_SESSION_HEADER]: "any-value-unverified-here",
      },
      body: JSON.stringify({ expiresAt: "2026-12-31T00:00:00.000Z" }),
    });
    expect(res.status).toBe(404);
  });
});
