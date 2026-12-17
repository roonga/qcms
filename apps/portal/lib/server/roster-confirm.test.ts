import { beforeEach, describe, expect, it, vi } from "vitest";

vi.stubEnv("QCMS_PORTAL_BASE_URL", "https://forms.qcms.test");
vi.stubEnv("QCMS_API_BASE_URL", "http://api.internal");
vi.stubEnv("QCMS_INTERNAL_TOKEN", "internal-token");

const api = vi.hoisted(() => ({ getStep: vi.fn(), rosterOp: vi.fn() }));

class FakeApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

vi.mock("@/lib/server/api", () => ({
  ApiError: FakeApiError,
  getStep: api.getStep,
  rosterOp: api.rosterOp,
}));
vi.mock("@/lib/server/session-cookie", () => ({
  readSessionToken: () => Promise.resolve("respondent-bearer"),
}));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers({ "sec-fetch-site": "same-origin" })),
}));
vi.mock("./logger", () => ({
  serverLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const SESSION = "ses_c0ffee";
const GROUP = "grp_vehicles";
const LIVE = "ins_a1";

function press(op: string, plate?: string): FormData {
  const form = new FormData();
  form.set("__qsid", SESSION);
  form.set("__qop", op);
  form.set(`__qk__${LIVE}/q_rep_plate`, "string");
  form.set(`${LIVE}/q_rep_plate`, plate ?? "");
  return form;
}

describe("the no-JS remove confirm round trip", () => {
  beforeEach(() => {
    api.getStep.mockReset();
    api.rosterOp.mockReset();
    api.getStep.mockResolvedValue({
      rosters: [{ groupId: GROUP, instances: [LIVE, "ins_a2"] }],
      view: { groupId: null, instanceId: null },
    });
    api.rosterOp.mockResolvedValue({ rosters: [], minted: [], replayed: false });
  });

  it("asks before removing a filled instance and writes nothing", async () => {
    const { rosterOperation } = await import("../../app/s/[sessionId]/roster-action");
    const state = await rosterOperation(
      { values: {} },
      press(`remove:${GROUP}:${LIVE}:op_1`, "ABC"),
    );
    expect(api.rosterOp).not.toHaveBeenCalled();
    expect(state.pendingRemoveId).toBe(LIVE);
    expect(state.values).toEqual({ [`${LIVE}/q_rep_plate`]: "ABC" });
  });

  it("removes an empty instance at once", async () => {
    const { rosterOperation } = await import("../../app/s/[sessionId]/roster-action");
    const state = await rosterOperation({ values: {} }, press(`remove:${GROUP}:${LIVE}:op_1`));
    expect(api.rosterOp).toHaveBeenCalledExactlyOnceWith(SESSION, "respondent-bearer", {
      op: "remove",
      groupId: GROUP,
      instanceId: LIVE,
      opToken: "op_1",
    });
    expect(state.pendingRemoveId).toBeUndefined();
  });

  it("sends a confirmed remove to the API as a plain remove", async () => {
    const { rosterOperation } = await import("../../app/s/[sessionId]/roster-action");
    await rosterOperation({ values: {} }, press(`confirmRemove:${GROUP}:${LIVE}:op_1`, "ABC"));
    expect(api.rosterOp).toHaveBeenCalledExactlyOnceWith(SESSION, "respondent-bearer", {
      op: "remove",
      groupId: GROUP,
      instanceId: LIVE,
      opToken: "op_1",
    });
  });

  it("refuses a forged confirm for an instance not in the session as the API refuses a remove", async () => {
    api.rosterOp.mockRejectedValue(new FakeApiError(404, "REPEAT_INSTANCE_NOT_FOUND"));
    const { rosterOperation } = await import("../../app/s/[sessionId]/roster-action");
    const forged = await rosterOperation(
      { values: {} },
      press(`confirmRemove:${GROUP}:ins_foreign:op_1`, "ABC"),
    );
    const plain = await rosterOperation(
      { values: {} },
      press(`remove:${GROUP}:ins_foreign:op_1`, "ABC"),
    );
    expect(api.rosterOp).toHaveBeenCalledTimes(2);
    expect(forged.message).toBeDefined();
    expect(forged).toEqual(plain);
    expect(forged.pendingRemoveId).toBeUndefined();
  });

  it("cancels without writing and returns focus to Remove", async () => {
    const { rosterOperation } = await import("../../app/s/[sessionId]/roster-action");
    const state = await rosterOperation(
      { values: {} },
      press(`cancelRemove:${GROUP}:${LIVE}:op_1`, "ABC"),
    );
    expect(api.rosterOp).not.toHaveBeenCalled();
    expect(state.autofocusId).toBe(`qcms-repeat-remove-${LIVE}`);
    expect(state.values).toEqual({ [`${LIVE}/q_rep_plate`]: "ABC" });
  });
});
