import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authApiFetch: vi.fn<() => Promise<Response>>(),
  redirect: vi.fn((path: string): never => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));

vi.mock("next/headers", () => ({
  cookies: () => Promise.resolve(new Map()),
  headers: () => Promise.resolve(new Headers()),
}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("./api.ts", () => ({ authApiFetch: mocks.authApiFetch }));

const { proxiedSession } = await import("./auth-api.ts");

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const SESSION = {
  session: { token: "tok", createdAt: new Date().toISOString() },
  user: { id: "usr_1", email: "admin@qcms.test", name: "Admin", twoFactorEnabled: true },
};

describe("what the admin BFF reads as a sign-out", () => {
  beforeEach(() => {
    mocks.authApiFetch.mockReset();
  });

  it("returns the session the API reported", async () => {
    mocks.authApiFetch.mockResolvedValue(json(SESSION));
    await expect(proxiedSession(new Headers())).resolves.toEqual(SESSION);
  });

  it("reads 200 with a null body as no session", async () => {
    mocks.authApiFetch.mockResolvedValue(json(null));
    await expect(proxiedSession(new Headers())).resolves.toBeUndefined();
  });

  it("reads the mount's 401 for a disabled account as no session", async () => {
    mocks.authApiFetch.mockResolvedValue(json({ error: { code: "unauthorized" } }, 401));
    await expect(proxiedSession(new Headers())).resolves.toBeUndefined();
  });

  it("refuses to read a throttled read as a sign-out", async () => {
    mocks.authApiFetch.mockResolvedValue(json({ message: "Too many requests" }, 429));
    await expect(proxiedSession(new Headers())).rejects.toThrow("HTTP 429");
  });

  it("refuses to read an API failure as a sign-out", async () => {
    mocks.authApiFetch.mockResolvedValue(json({ message: "boom" }, 500));
    await expect(proxiedSession(new Headers())).rejects.toThrow("HTTP 500");
  });
});

describe("the screen a refused session read reaches", () => {
  beforeEach(() => {
    mocks.authApiFetch.mockReset();
    mocks.redirect.mockClear();
    vi.resetModules();
  });

  it("is sign-in when the mount refuses a disabled account, not an error page", async () => {
    mocks.authApiFetch.mockResolvedValue(json({ error: { code: "unauthorized" } }, 401));
    const { requireAdminSession, SIGN_IN_PATH } = await import("./session.ts");

    await expect(requireAdminSession()).rejects.toThrow(`REDIRECT:${SIGN_IN_PATH}`);
    expect(mocks.redirect).toHaveBeenCalledWith(SIGN_IN_PATH);
  });

  it("is an error rather than sign-in when the read was throttled", async () => {
    mocks.authApiFetch.mockResolvedValue(json({ message: "Too many requests" }, 429));
    const { requireAdminSession } = await import("./session.ts");

    await expect(requireAdminSession()).rejects.toThrow("HTTP 429");
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
