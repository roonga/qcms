import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface Written {
  readonly value: string;
  readonly path: string;
}

const mocks = vi.hoisted(() => ({ start: vi.fn() }));
let requestHeaders = new Headers();
const jar = new Map<string, Written>();

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(requestHeaders),
  cookies: () =>
    Promise.resolve({
      get: (name: string) => {
        const held = jar.get(name);
        return held === undefined ? undefined : { name, value: held.value };
      },
      getAll: () => [...jar].map(([name, held]) => ({ name, value: held.value })),
      set: (name: string, value: string, options: { path: string }) =>
        jar.set(name, { value, path: options.path }),
      delete: (options: { name: string; path: string }) => {
        if (jar.get(options.name)?.path === options.path) jar.delete(options.name);
      },
    }),
}));
vi.mock("@/lib/server/api", () => ({
  startLinkSession: mocks.start,
  ApiError: class extends Error {},
}));
vi.mock("@/lib/server/config", async () => import("./config"));
vi.mock("@/lib/server/environment", async () => import("./environment"));
vi.mock("@/lib/server/session-cookie", async () => import("./session-cookie"));

const { GET } = await import("../../app/l/[token]/route");
const { ENVIRONMENT_HEADER } = await import("./environment");

beforeEach(() => {
  jar.clear();
  mocks.start.mockReset();
  vi.stubEnv("QCMS_PORTAL_BASE_URL", "http://localhost:7000");
});
afterEach(() => vi.unstubAllEnvs());

/** A one-time link through the route, as the browser would open it twice. */
async function open(): Promise<string | null> {
  const response = await GET(new Request("http://portal.invalid/l/opaque-link"), {
    params: Promise.resolve({ token: "opaque-link" }),
  });
  return response.headers.get("location");
}

describe.each([33, 48])("a one-time link in a %i-character environment (SEC-2)", (length) => {
  const environment = `e${"3".repeat(length - 1)}`;

  it("holds the session at the environment's path and offers it back when the link is reopened", async () => {
    requestHeaders = new Headers({ [ENVIRONMENT_HEADER]: environment });
    const session = {
      sessionId: "ses_long",
      sessionToken: "bG9uZw.c2ln",
      formSlug: "survey",
      expiresAt: "2099-01-01T00:00:00.000Z",
    };
    mocks.start.mockResolvedValue(session);

    expect(await open()).toBe(`http://localhost:7000/${environment}/s/ses_long`);
    expect([...jar.values()].map((held) => held.path)).toEqual([`/${environment}`]);

    expect(await open()).toBe(`http://localhost:7000/${environment}/s/ses_long`);
    expect(mocks.start).toHaveBeenLastCalledWith({
      token: "opaque-link",
      resumeTokens: [session.sessionToken],
    });
  });
});
