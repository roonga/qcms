import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ authApiFetch: vi.fn<() => Promise<Response>>() }));

vi.mock("next/headers", () => ({ cookies: () => Promise.resolve(new Map()) }));
vi.mock("./api.ts", () => ({ authApiFetch: mocks.authApiFetch }));

const { proxiedSession } = await import("./auth-api.ts");

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const SESSION = {
  session: { token: "tok", createdAt: "2026-01-01T00:00:00.000Z" },
  user: { id: "usr_1", email: "admin@qcms.test", name: "Admin" },
};

describe("reading the admin session through the API", () => {
  beforeEach(() => {
    mocks.authApiFetch.mockReset();
  });

  it("returns the session the API reported", async () => {
    mocks.authApiFetch.mockResolvedValue(json(SESSION));
    await expect(proxiedSession(new Headers())).resolves.toEqual(SESSION);
  });

  it("reads 200 with a null body as no session, which is the only sign-out answer", async () => {
    mocks.authApiFetch.mockResolvedValue(json(null));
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

  it("refuses to read a failed session refresh as a sign-out", async () => {
    mocks.authApiFetch.mockResolvedValue(json({ message: "unauthorized" }, 401));
    await expect(proxiedSession(new Headers())).rejects.toThrow("HTTP 401");
  });
});
