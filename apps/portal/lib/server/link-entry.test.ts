import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  start: vi.fn(),
  writeCookie: vi.fn(),
  heldTokens: vi.fn(),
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
vi.mock("@/lib/server/session-cookie", () => ({
  writeSessionCookie: mocks.writeCookie,
  heldSessionTokens: mocks.heldTokens,
}));
vi.mock("@/lib/server/environment", () => ({ currentBasePath: mocks.basePath }));
vi.mock("@/lib/server/config", async () => import("./config"));

import { GET } from "../../app/l/[token]/route";
import { POST as START_AGAIN } from "../../app/l/[token]/start-again/route";
import { ApiError } from "@/lib/server/api";
import { linkKey } from "./cookie-options";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.heldTokens.mockResolvedValue([]);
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
    const session = {
      sessionId: "ses_created",
      sessionToken: "session-bearer",
      formSlug: "survey",
      expiresAt: "2026-07-20T14:00:00.000Z",
    };
    mocks.start.mockResolvedValue(session);

    const response = await GET(request(), context());
    vi.useRealTimers();

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`http://localhost:7000${basePath}/s/ses_created`);
    expect(mocks.start).toHaveBeenCalledWith({ token: "opaque-link" });
    // SEC-2: the cookie lives as long as the session the API minted, and records its link.
    expect(mocks.writeCookie).toHaveBeenCalledWith(
      { ...session, linkKey: await linkKey("opaque-link") },
      2 * 60 * 60,
    );
    expect(mocks.heldTokens).toHaveBeenCalledWith(await linkKey("opaque-link"));
  });

  it("still sends the respondent on when the cookie cannot be written", async () => {
    mocks.basePath.mockResolvedValue(basePath);
    mocks.writeCookie.mockResolvedValue(false);
    mocks.start.mockResolvedValue({
      sessionId: "ses_unheld",
      sessionToken: "session-bearer",
      formSlug: "survey",
      expiresAt: "2099-01-01T00:00:00.000Z",
    });

    const response = await GET(request(), context());

    expect(response.headers.get("location")).toBe(`http://localhost:7000${basePath}/s/ses_unheld`);
  });

  it("offers the API this environment's held tokens, and lands on the session it resumes", async () => {
    mocks.basePath.mockResolvedValue(basePath);
    mocks.heldTokens.mockResolvedValue(["held-a", "held-b"]);
    mocks.start.mockResolvedValue({
      sessionId: "ses_resumed",
      sessionToken: "session-bearer",
      formSlug: "survey",
      expiresAt: "2099-01-01T00:00:00.000Z",
    });

    const response = await GET(request(), context());

    expect(mocks.start).toHaveBeenCalledWith({
      token: "opaque-link",
      resumeTokens: ["held-a", "held-b"],
    });
    expect(response.headers.get("location")).toBe(`http://localhost:7000${basePath}/s/ses_resumed`);
  });

  it("offers a choice, not the session, when a reusable link resumed one", async () => {
    mocks.basePath.mockResolvedValue(basePath);
    mocks.heldTokens.mockResolvedValue(["held-a"]);
    const session = {
      sessionId: "ses_resumed",
      sessionToken: "session-bearer",
      formSlug: "survey",
      expiresAt: "2099-01-01T00:00:00.000Z",
      restartable: true,
    };
    mocks.start.mockResolvedValue(session);

    const response = await GET(request(), context());

    expect(response.headers.get("location")).toBe(
      `http://localhost:7000${basePath}/l/opaque-link/choose`,
    );
    expect(mocks.writeCookie).toHaveBeenCalledWith(
      { ...session, linkKey: await linkKey("opaque-link") },
      expect.any(Number),
    );
  });

  describe("Start again", () => {
    const post = (origin: string): Request =>
      new Request("http://localhost:7000/l/opaque-link/start-again", {
        method: "POST",
        headers: { origin },
      });

    it("starts afresh from the link, offering no held token", async () => {
      mocks.basePath.mockResolvedValue(basePath);
      mocks.heldTokens.mockResolvedValue(["held-a"]);
      mocks.start.mockResolvedValue({
        sessionId: "ses_fresh",
        sessionToken: "session-bearer",
        formSlug: "survey",
        expiresAt: "2099-01-01T00:00:00.000Z",
        restartable: false,
      });

      const response = await START_AGAIN(post("http://localhost:7000"), context());

      expect(mocks.start).toHaveBeenCalledWith({ token: "opaque-link" });
      expect(mocks.heldTokens).not.toHaveBeenCalled();
      expect(response.headers.get("location")).toBe(`http://localhost:7000${basePath}/s/ses_fresh`);
    });

    it("reports a one-time link as already used rather than starting anything", async () => {
      mocks.basePath.mockResolvedValue(basePath);
      mocks.start.mockRejectedValue(new ApiError("LINK_CONSUMED", 409));

      const response = await START_AGAIN(post("http://localhost:7000"), context());

      expect(response.headers.get("location")).toBe(
        `http://localhost:7000${basePath}/link-error?kind=consumed`,
      );
      expect(mocks.writeCookie).not.toHaveBeenCalled();
    });

    it("sends no challenge token, so a form that requires one answers as the link does", async () => {
      mocks.basePath.mockResolvedValue(basePath);
      mocks.start.mockRejectedValue(new ApiError("CHALLENGE_REQUIRED", 403));
      const form = new FormData();
      form.set("challengeToken", "posted-anyway");

      const response = await START_AGAIN(
        new Request("http://localhost:7000/l/opaque-link/start-again", {
          method: "POST",
          headers: { origin: "http://localhost:7000" },
          body: form,
        }),
        context(),
      );

      expect(mocks.start).toHaveBeenCalledWith({ token: "opaque-link" });
      expect(response.headers.get("location")).toBe(
        `http://localhost:7000${basePath}/link-error?kind=challenge`,
      );
      expect(mocks.writeCookie).not.toHaveBeenCalled();
    });

    it("starts nothing for a cross-site post", async () => {
      mocks.basePath.mockResolvedValue(basePath);

      const response = await START_AGAIN(post("https://evil.example"), context());

      expect(mocks.start).not.toHaveBeenCalled();
      expect(response.headers.get("location")).toBe(
        `http://localhost:7000${basePath}/l/opaque-link/choose`,
      );
    });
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
