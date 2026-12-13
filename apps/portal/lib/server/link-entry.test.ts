import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  start: vi.fn(),
  writeCookie: vi.fn(),
  basePath: vi.fn(),
}));

vi.mock("@/lib/server/api", () => ({
  startLinkSession: mocks.start,
  ApiError: class extends Error {
    constructor(
      readonly code: string,
      readonly status: number,
    ) {
      super(code);
    }
  },
}));
vi.mock("@/lib/server/session-cookie", () => ({ writeSessionToken: mocks.writeCookie }));
vi.mock("@/lib/server/environment", () => ({ currentBasePath: mocks.basePath }));
vi.mock("@/lib/server/config", async () => import("./config"));

import { GET } from "../../app/l/[token]/route";
import { ApiError } from "@/lib/server/api";

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("QCMS_PORTAL_BASE_URL", "http://localhost:7000");
});
afterEach(() => vi.unstubAllEnvs());

describe.each(["", "/test"])("secure-link redirects with prefix '%s'", (basePath) => {
  const request = (): Request => new Request("http://0.0.0.0:3000/l/opaque-link");
  const context = (): { params: Promise<{ token: string }> } => ({
    params: Promise.resolve({ token: "opaque-link" }),
  });

  it("redirects a new session to the public portal, preserving the environment", async () => {
    mocks.basePath.mockResolvedValue(basePath);
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-20T12:00:00.000Z"));
    mocks.start.mockResolvedValue({
      sessionId: "ses_created",
      sessionToken: "session-bearer",
      expiresAt: "2026-07-20T14:00:00.000Z",
    });

    const response = await GET(request(), context());
    vi.useRealTimers();

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`http://localhost:7000${basePath}/s/ses_created`);
    expect(mocks.start).toHaveBeenCalledWith({ token: "opaque-link" });
    // SEC-2: the cookie lives as long as the session the API minted, not a fixed day.
    expect(mocks.writeCookie).toHaveBeenCalledWith("session-bearer", 2 * 60 * 60);
  });

  it.each([
    ["LINK_EXPIRED", 409, "expired"],
    ["FORM_CLOSED", 409, "closed"],
    ["LINK_WRONG_ENVIRONMENT", 409, "invalid"],
    ["CHALLENGE_REQUIRED", 403, "challenge"],
    ["internal", 503, "unavailable"],
    ["rate_limited", 429, "unavailable"],
  ])("redirects %s to a public error page", async (code, status, kind) => {
    mocks.basePath.mockResolvedValue(basePath);
    mocks.start.mockRejectedValue(new ApiError(code, status));

    const response = await GET(request(), context());

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      `http://localhost:7000${basePath}/link-error?kind=${kind}`,
    );
    expect(mocks.writeCookie).not.toHaveBeenCalled();
  });

  it("reports a redemption that never reached the API as unavailable", async () => {
    mocks.basePath.mockResolvedValue(basePath);
    mocks.start.mockRejectedValue(new TypeError("fetch failed"));

    const response = await GET(request(), context());

    expect(response.headers.get("location")).toBe(
      `http://localhost:7000${basePath}/link-error?kind=unavailable`,
    );
  });
});
