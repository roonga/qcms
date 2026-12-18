import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ status: vi.fn(), held: vi.fn(), linkHeld: vi.fn() }));

vi.mock("./api", () => ({ getSessionStatus: mocks.status }));
vi.mock("./session-cookie", () => ({
  readFormSession: mocks.held,
  readLinkSession: mocks.linkHeld,
}));

import { linkKey } from "./cookie-options";
import { resumableLinkSession, resumableSession } from "./resumable-session";

const OPEN = {
  status: "in_progress",
  expiresAt: "2099-01-01T00:00:00.000Z",
  formOpen: true,
  appearance: null,
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.held.mockResolvedValue({ sessionId: "ses_held", token: "aGVsZA.c2ln" });
});

describe("the entry page's Continue (SEC-2)", () => {
  it("offers this browser's own open session on an open form", async () => {
    mocks.status.mockResolvedValue(OPEN);
    expect(await resumableSession("survey")).toBe("/s/ses_held");
    expect(mocks.status).toHaveBeenCalledWith("ses_held", "aGVsZA.c2ln");
  });

  it.each([
    ["a form closed since", { formOpen: false }],
    ["an API that does not say the form is open", { formOpen: undefined }],
    ["a submitted session", { status: "submitted" }],
    ["an expired session", { status: "expired" }],
    ["a session past its expiry", { expiresAt: "2000-01-01T00:00:00.000Z" }],
  ])("offers nothing for %s", async (_label, change) => {
    mocks.status.mockResolvedValue({ ...OPEN, ...change });
    expect(await resumableSession("survey")).toBeUndefined();
  });

  it("offers nothing when no session is held or the API refuses the token", async () => {
    mocks.held.mockResolvedValueOnce(undefined);
    expect(await resumableSession("survey")).toBeUndefined();
    mocks.status.mockRejectedValue(new Error("401"));
    expect(await resumableSession("survey")).toBeUndefined();
  });
});

describe("a reusable link's Continue (SEC-2)", () => {
  beforeEach(() => {
    mocks.linkHeld.mockResolvedValue({ sessionId: "ses_link", token: "bGluaw.c2ln" });
  });

  it("offers the session this link started here, found by the link's digest", async () => {
    mocks.status.mockResolvedValue(OPEN);
    expect(await resumableLinkSession("opaque-link")).toBe("/s/ses_link");
    expect(mocks.linkHeld).toHaveBeenCalledWith(await linkKey("opaque-link"));
    expect(mocks.status).toHaveBeenCalledWith("ses_link", "bGluaw.c2ln");
  });

  it.each([
    ["a form closed since", { formOpen: false }],
    ["a submitted session", { status: "submitted" }],
    ["a session past its expiry", { expiresAt: "2000-01-01T00:00:00.000Z" }],
  ])("offers nothing for %s", async (_label, change) => {
    mocks.status.mockResolvedValue({ ...OPEN, ...change });
    expect(await resumableLinkSession("opaque-link")).toBeUndefined();
  });

  it("offers nothing when this browser holds no session from the link", async () => {
    mocks.linkHeld.mockResolvedValue(undefined);
    expect(await resumableLinkSession("opaque-link")).toBeUndefined();
    expect(mocks.status).not.toHaveBeenCalled();
  });
});
