import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const PORTAL_BASE = "https://forms.qcms.test";

function stubPortalEnv(): void {
  vi.stubEnv("QCMS_PORTAL_BASE_URL", PORTAL_BASE);
  vi.stubEnv("QCMS_API_BASE_URL", "http://api.internal");
  vi.stubEnv("QCMS_INTERNAL_TOKEN", "internal-token");
}

stubPortalEnv();
beforeEach(stubPortalEnv);
afterEach(() => {
  vi.unstubAllEnvs();
});

const api = {
  startSession: vi.fn(),
  batchAnswers: vi.fn(),
  submitSession: vi.fn(),
  getStep: vi.fn(),
};

class FakeApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly details?: unknown,
  ) {
    super(code);
  }
}

vi.mock("@/lib/server/api", () => ({
  ApiError: FakeApiError,
  startSession: api.startSession,
  batchAnswers: api.batchAnswers,
  submitSession: api.submitSession,
  getStep: api.getStep,
}));

vi.mock("@/lib/server/session-cookie", () => ({
  readSessionToken: () => Promise.resolve("respondent-bearer"),
  writeSessionToken: () => Promise.resolve(),
  clearSessionToken: () => Promise.resolve(),
}));

const { cookieJar } = vi.hoisted(() => ({ cookieJar: new Map<string, string>() }));

vi.mock("next/headers", () => ({
  cookies: () =>
    Promise.resolve({
      get: (name: string) => {
        const value = cookieJar.get(name);
        return value === undefined ? undefined : { name, value };
      },
      set: (name: string, value: string) => cookieJar.set(name, value),
    }),
}));

vi.mock("./logger", async () => {
  const { createJsonLogger } = await import("@roonga/qcms-observability/logger");
  return {
    serverLogger: createJsonLogger({ base: { service: "qcms-portal" }, write: () => {} }),
  };
});

vi.mock("@/lib/server/session-appearance", () => ({
  rememberCompletionForm: () => Promise.resolve(),
}));
vi.mock("@/lib/server/config", async () => await import("./config"));
vi.mock("@/lib/server/environment", async () => await import("./environment"));
vi.mock("@/lib/server/route-helpers", async () => await import("./route-helpers"));
vi.mock("@/lib/server/step-form", async () => await import("./step-form"));
vi.mock("@/lib/i18n", async () => await import("../i18n/index.ts"));
vi.mock("@/lib/validation-message", async () => await import("../validation-message"));

const stepRoute = await import("../../app/s/[sessionId]/step/route");
const { STEP_CTX_COOKIE, readStepContext } = await import("./route-helpers");

const SESSION_ID = "ses_920";

/** A projection carrying the API's authoritative missing-required set. */
function projection(options: {
  readonly readyToSubmit?: boolean;
  readonly missingRequired?: readonly string[];
  readonly visibleQuestions?: readonly string[];
  readonly rejected?: readonly {
    readonly questionId: string;
    readonly instanceId?: string;
    readonly code: string;
    readonly details?: unknown;
  }[];
  readonly steps?: readonly {
    readonly stepId: string;
    readonly label: string;
    readonly state: string;
    readonly cursor: number | null;
  }[];
  readonly stepIndex?: number;
  readonly renderedStep?: string;
  readonly view?: { readonly groupId: string | null; readonly instanceId: string | null };
  readonly rosters?: readonly {
    readonly groupId: string;
    readonly instances: readonly string[];
  }[];
}) {
  return {
    step: options.renderedStep === undefined ? null : { stepId: options.renderedStep, root: {} },
    values: {},
    progress: { stepIndex: options.stepIndex ?? 0, totalVisibleSteps: 1 },
    a2uiSpecVersion: "1.0",
    compilerVersion: "0.5.0",
    flowState: {
      readyToSubmit: options.readyToSubmit ?? false,
      visibleQuestions: options.visibleQuestions ?? [],
      missingRequired: options.missingRequired ?? [],
    },
    view: options.view ?? { groupId: null, instanceId: null },
    rosters: options.rosters ?? [],
    rejected: options.rejected ?? [],
    steps: options.steps ?? [],
  };
}

async function postStep(
  fields: readonly (readonly [string, string])[],
  query = "",
): Promise<Response> {
  const body = new FormData();
  for (const [name, value] of fields) body.append(name, value);
  const request = new Request(`${PORTAL_BASE}/s/${SESSION_ID}/step${query}`, {
    method: "POST",
    headers: { "sec-fetch-site": "same-origin" },
    body,
  });
  return await stepRoute.POST(request, { params: Promise.resolve({ sessionId: SESSION_ID }) });
}

function writtenContext(): {
  missingRequired?: unknown;
  errors?: unknown;
  values?: unknown;
  notice?: unknown;
} {
  return JSON.parse(cookieJar.get(STEP_CTX_COOKIE) ?? "{}") as Record<string, unknown>;
}

beforeEach(() => {
  vi.clearAllMocks();
  cookieJar.clear();
});

describe("a required question left blank is reported, not silently reloaded (issue #920)", () => {
  it("carries the API's missing-required set for the fields the posted form asked", async () => {
    api.batchAnswers.mockResolvedValue(
      projection({ missingRequired: ["q_dob"], visibleQuestions: ["q_full_name", "q_dob"] }),
    );

    const response = await postStep([
      ["__qk__q_full_name", "string"],
      ["q_full_name", "Ada Lovelace"],
      ["__qk__q_dob", "string"],
      ["q_dob", ""],
    ]);

    expect(response.status).toBe(303);
    expect(writtenContext().missingRequired).toEqual(["q_dob"]);
    expect(writtenContext().values).toEqual({ q_full_name: "Ada Lovelace" });
  });

  it("reads the projection from a fresh step read when the whole form arrived empty", async () => {
    api.getStep.mockResolvedValue(
      projection({ missingRequired: ["q_dob"], visibleQuestions: ["q_dob"] }),
    );

    await postStep([
      ["__qk__q_dob", "string"],
      ["q_dob", ""],
    ]);

    expect(api.batchAnswers).not.toHaveBeenCalled();
    expect(api.getStep).toHaveBeenCalledTimes(1);
    expect(writtenContext().missingRequired).toEqual(["q_dob"]);
  });

  it("reports a required question the respondent RETRACTED past the browser (issue #127)", async () => {
    api.batchAnswers.mockResolvedValue(
      projection({ missingRequired: ["q_dob"], visibleQuestions: ["q_dob"] }),
    );

    await postStep([
      ["__qk__q_dob", "string"],
      ["__qa__q_dob", "1"],
      ["q_dob", ""],
    ]);

    expect(api.batchAnswers).toHaveBeenCalledWith(SESSION_ID, "respondent-bearer", [
      { questionId: "q_dob", value: null },
    ]);
    expect(writtenContext().missingRequired).toEqual(["q_dob"]);
  });

  it("does not report a required question that was not on the posted form", async () => {
    api.batchAnswers.mockResolvedValue(
      projection({
        missingRequired: ["q_accident_count"],
        visibleQuestions: ["q_at_fault_accident", "q_accident_count"],
      }),
    );

    await postStep([
      ["__qk__q_at_fault_accident", "radio"],
      ["q_at_fault_accident", "true"],
    ]);

    expect(writtenContext().missingRequired).toEqual([]);
  });

  it("leaves a question the API refused with its own 422 message instead", async () => {
    api.batchAnswers.mockResolvedValue(
      projection({
        missingRequired: ["q_dob"],
        visibleQuestions: ["q_dob"],
        rejected: [
          {
            questionId: "q_dob",
            code: "INVALID_ANSWER",
            details: {
              questionId: "q_dob",
              errors: [
                {
                  code: "VALUE_ABOVE_MAX",
                  constraint: "max",
                  message: "Too late",
                  params: { day: "2008-12-31" },
                },
              ],
            },
          },
        ],
      }),
    );

    await postStep([
      ["__qk__q_dob", "string"],
      ["q_dob", "2999-01-01"],
    ]);

    const context = writtenContext();
    expect(context.missingRequired).toEqual([]);
    expect(context.errors).toEqual({ q_dob: "Answer must be no later than 2008-12-31" });
  });

  it("keeps a refusal and the typed value in the same round (reviewer finding)", async () => {
    api.batchAnswers.mockResolvedValue(
      projection({
        visibleQuestions: ["q_full_name"],
        rejected: [
          {
            questionId: "q_full_name",
            code: "INVALID_ANSWER",
            details: {
              questionId: "q_full_name",
              errors: [
                { code: "PATTERN_MISMATCH", constraint: "pattern", message: "Letters only" },
              ],
            },
          },
        ],
      }),
    );

    const response = await postStep([
      ["__qk__q_full_name", "string"],
      ["q_full_name", "Ada1"],
    ]);

    expect(response.status).toBe(303);
    const context = writtenContext();
    expect(context.errors).toEqual({ q_full_name: "Answer does not match the required format" });
    expect(context.values).toEqual({ q_full_name: "Ada1" });
    expect(api.submitSession).not.toHaveBeenCalled();
  });

  it("keeps the typed values when the whole BATCH is refused", async () => {
    api.batchAnswers.mockRejectedValue(new FakeApiError(429, "rate_limited"));

    const response = await postStep([
      ["__qk__q_full_name", "string"],
      ["q_full_name", "Ada Lovelace"],
    ]);

    expect(response.status).toBe(303);
    expect(writtenContext().values).toEqual({ q_full_name: "Ada Lovelace" });
    expect(api.submitSession).not.toHaveBeenCalled();
    expect(writtenContext().notice).toBe("step.notSaved");
    expect(writtenContext().errors).toEqual({});
  });

  it("writes NO notice when the round trip succeeded", async () => {
    api.batchAnswers.mockResolvedValue(
      projection({ visibleQuestions: ["q_full_name"], readyToSubmit: false }),
    );

    await postStep([
      ["__qk__q_full_name", "string"],
      ["q_full_name", "Ada Lovelace"],
    ]);

    expect(writtenContext().notice).toBeUndefined();
  });

  it("carries the typed values on the ordinary not-ready path", async () => {
    api.batchAnswers.mockResolvedValue(
      projection({ visibleQuestions: ["q_full_name"], readyToSubmit: false }),
    );
    api.getStep.mockRejectedValue(new FakeApiError(503, "UPSTREAM"));

    await postStep([
      ["__qk__q_full_name", "string"],
      ["q_full_name", "Ada Lovelace"],
    ]);

    expect(writtenContext().values).toEqual({ q_full_name: "Ada Lovelace" });
    expect(api.getStep).not.toHaveBeenCalled();
    expect(api.submitSession).not.toHaveBeenCalled();
  });

  it("does not submit a Submit press the API does not report ready", async () => {
    api.batchAnswers.mockResolvedValue(
      projection({ visibleQuestions: ["q_full_name"], readyToSubmit: false }),
    );

    const response = await postStep(
      [
        ["__qintent", "submit"],
        ["__qk__q_full_name", "string"],
        ["q_full_name", "Ada Lovelace"],
      ],
      "?step=2",
    );

    expect(api.submitSession).not.toHaveBeenCalled();
    expect(response.headers.get("location")).not.toContain("/done");
    expect(writtenContext().values).toEqual({ q_full_name: "Ada Lovelace" });
  });

  it("submits the session untouched when the API reports no gap", async () => {
    api.batchAnswers.mockResolvedValue(
      projection({ readyToSubmit: true, visibleQuestions: ["q_dob"] }),
    );
    api.submitSession.mockResolvedValue({
      submittedAt: "2026-09-18T00:00:00.000Z",
      contentHash: "a",
    });

    const response = await postStep([
      ["__qintent", "submit"],
      ["__qk__q_dob", "string"],
      ["q_dob", "1990-05-17"],
    ]);

    expect(api.getStep).not.toHaveBeenCalled();
    expect(api.submitSession).toHaveBeenCalledTimes(1);
    expect(response.headers.get("location")).toContain("/done");
  });

  it("round-trips the set through the cookie the flow page reads", async () => {
    api.getStep.mockResolvedValue(
      projection({ missingRequired: ["q_dob"], visibleQuestions: ["q_dob"] }),
    );

    await postStep([
      ["__qk__q_dob", "string"],
      ["q_dob", ""],
    ]);

    expect((await readStepContext())?.missingRequired).toEqual(["q_dob"]);
  });

  it("drops a forged non-string entry rather than failing the whole re-render", async () => {
    cookieJar.set(
      STEP_CTX_COOKIE,
      JSON.stringify({ missingRequired: ["q_dob", 7, { q: 1 }], errors: {}, values: {} }),
    );

    expect((await readStepContext())?.missingRequired).toEqual(["q_dob"]);
  });
});

describe("a Submit refusal lands on the step holding the failing question (task 123)", () => {
  const RAIL = [
    { stepId: "stp_about", label: "About you", state: "completed", cursor: 0 },
    { stepId: "stp_cover", label: "Your cover", state: "current", cursor: null },
  ] as const;

  /** A ready step whose submit the API refuses with `details`. */
  function refusedSubmit(details: unknown, where?: Parameters<typeof projection>[0]): void {
    api.batchAnswers.mockResolvedValue(
      projection({
        readyToSubmit: true,
        visibleQuestions: ["q_cover"],
        steps: RAIL,
        ...where,
      }),
    );
    api.submitSession.mockRejectedValue(new FakeApiError(422, "SUBMISSION_INVALID", details));
  }

  async function postReadyStep(): Promise<Response> {
    return await postStep([
      ["__qintent", "submit"],
      ["__qk__q_cover", "string"],
      ["q_cover", "opt_standard"],
    ]);
  }

  it("takes an invalid answer back to its step, with its message and its constraint", async () => {
    refusedSubmit({
      errors: [
        {
          code: "INVALID_ANSWER",
          questionId: "q_dob",
          stepId: "stp_about",
          errors: [
            {
              code: "VALUE_ABOVE_MAX",
              constraint: "max",
              message: "Too late",
              params: { day: "2008-12-31" },
            },
          ],
        },
      ],
    });

    const response = await postReadyStep();

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toContain("?step=0");
    const context = writtenContext();
    expect(context.errors).toEqual({ q_dob: "Answer must be no later than 2008-12-31" });
    expect((context as { constraints?: unknown }).constraints).toEqual({ q_dob: "max" });
    expect(context.notice).toBeUndefined();
  });

  it("takes a missing required answer back to its step", async () => {
    refusedSubmit({
      errors: [{ code: "MISSING_REQUIRED", questionId: "q_dob", stepId: "stp_about" }],
    });

    const response = await postReadyStep();

    expect(response.headers.get("location")).toContain("?step=0");
    expect(writtenContext().missingRequired).toEqual(["q_dob"]);
    expect(writtenContext().errors).toEqual({});
  });

  it("takes a count refusal back to the group's step, with the page-level notice", async () => {
    refusedSubmit({
      errors: [
        { code: "REPEAT_COUNT_OUT_OF_RANGE", groupId: "grp_pax", stepId: "stp_about", count: 0 },
      ],
    });

    const response = await postReadyStep();

    expect(response.headers.get("location")).toContain("?step=0");
    expect(writtenContext().notice).toBe("step.countOutOfRange");
    expect(writtenContext()).toMatchObject({ noticeGroup: "grp_pax" });
    expect((await readStepContext())?.noticeGroup).toBe("grp_pax");
  });

  it("names the field of a refusal inside a repeating group by its instance", async () => {
    refusedSubmit({
      errors: [
        {
          code: "MISSING_REQUIRED",
          questionId: "q_pax_dob",
          instanceId: "ins_p2",
          stepId: "stp_about",
        },
      ],
    });

    await postReadyStep();

    expect(writtenContext().missingRequired).toEqual(["ins_p2/q_pax_dob"]);
  });

  it("lands on the refused instance's own view, not the step's first", async () => {
    refusedSubmit({
      errors: [
        {
          code: "MISSING_REQUIRED",
          questionId: "q_tsr_plate",
          instanceId: "ins_v2",
          stepId: "stp_about",
          viewOffset: 1,
        },
      ],
    });

    const response = await postReadyStep();

    // `stp_about`'s rail cursor is 0, its FIRST view; the second instance is one past it.
    expect(response.headers.get("location")).toContain("?step=1");
    expect(writtenContext().missingRequired).toEqual(["ins_v2/q_tsr_plate"]);
  });

  it("lands on an earlier view of the step being rendered, which has no rail cursor", async () => {
    refusedSubmit(
      {
        errors: [
          {
            code: "MISSING_REQUIRED",
            questionId: "q_tsr_plate",
            instanceId: "ins_t1",
            stepId: "stp_cover",
            viewOffset: 0,
          },
        ],
      },
      {
        readyToSubmit: true,
        visibleQuestions: ["q_cover"],
        steps: RAIL,
        stepIndex: 3,
        renderedStep: "stp_cover",
        view: { groupId: "grp_tour", instanceId: "ins_t3" },
        rosters: [{ groupId: "grp_tour", instances: ["ins_t1", "ins_t2", "ins_t3"] }],
      },
    );

    const response = await postReadyStep();

    // Standing on the third view, cursor 3, so the step's first view is cursor 1.
    expect(response.headers.get("location")).toContain("?step=1");
    expect(writtenContext().missingRequired).toEqual(["ins_t1/q_tsr_plate"]);
  });

  it("moves no respondent for the two codes that name nothing routable", async () => {
    refusedSubmit({
      errors: [
        { code: "FLOW_EVALUATION_FAILED" },
        { code: "UNKNOWN_QUESTION", questionId: "q_gone" },
      ],
    });

    const response = await postReadyStep();

    expect(response.headers.get("location")).not.toContain("step=");
    const context = writtenContext();
    expect(context.errors).toEqual({});
    expect(context.missingRequired).toEqual([]);
    expect(context.notice).toBeUndefined();
  });

  it("stays on the rendered step when that is the step the refusal names", async () => {
    refusedSubmit({
      errors: [{ code: "MISSING_REQUIRED", questionId: "q_cover", stepId: "stp_cover" }],
    });

    const response = await postReadyStep();

    // `stp_cover` is the rendered step, which carries no cursor by design (ADR-28).
    expect(response.headers.get("location")).not.toContain("step=");
    expect(writtenContext().missingRequired).toEqual(["q_cover"]);
  });

  it("writes no context for a refusal that is not the API's typed one", async () => {
    api.batchAnswers.mockResolvedValue(
      projection({ readyToSubmit: true, visibleQuestions: ["q_cover"], steps: RAIL }),
    );
    api.submitSession.mockRejectedValue(new Error("socket hang up"));

    const response = await postReadyStep();

    expect(response.status).toBe(303);
    expect(cookieJar.get(STEP_CTX_COOKIE)).toBeUndefined();
  });
});

describe("only a press on Submit submits the session (issue #1080)", () => {
  const ANSWER = [
    ["__qk__q_dob", "string"],
    ["q_dob", "1990-05-17"],
  ] as const;

  beforeEach(() => {
    api.batchAnswers.mockResolvedValue(
      projection({ readyToSubmit: true, visibleQuestions: ["q_dob"] }),
    );
    api.submitSession.mockResolvedValue({
      submittedAt: "2026-09-18T00:00:00.000Z",
      contentHash: "a",
    });
  });

  it("saves a Continue that made the session ready and moves one view on", async () => {
    const response = await postStep([["__qintent", "continue"], ...ANSWER], "?step=1");

    expect(api.batchAnswers).toHaveBeenCalledTimes(1);
    expect(api.submitSession).not.toHaveBeenCalled();
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`${PORTAL_BASE}/s/${SESSION_ID}?step=2`);
  });

  it("never submits a post that carries no intent", async () => {
    const response = await postStep(ANSWER, "?step=1");

    expect(api.submitSession).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBe(`${PORTAL_BASE}/s/${SESSION_ID}?step=2`);
  });

  it("serves the first incomplete view when the post names no view", async () => {
    const response = await postStep([["__qintent", "continue"], ...ANSWER]);

    expect(api.submitSession).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBe(`${PORTAL_BASE}/s/${SESSION_ID}`);
  });

  it("keeps the cursor-less walk for a Continue that leaves the session not ready", async () => {
    api.batchAnswers.mockResolvedValue(
      projection({ readyToSubmit: false, visibleQuestions: ["q_dob"] }),
    );

    const response = await postStep([["__qintent", "continue"], ...ANSWER], "?step=1");

    expect(response.headers.get("location")).toBe(`${PORTAL_BASE}/s/${SESSION_ID}`);
  });

  it("submits on a Submit press, as before", async () => {
    const response = await postStep([["__qintent", "submit"], ...ANSWER], "?step=1");

    expect(api.submitSession).toHaveBeenCalledTimes(1);
    expect(response.headers.get("location")).toContain("/done");
  });
});

describe("a refused step post stays on the step it was posted from (issue #1487)", () => {
  const REFUSED_OPTIONAL = projection({
    readyToSubmit: false,
    missingRequired: ["q_body_type"],
    visibleQuestions: ["q_annual_km"],
    rejected: [
      {
        questionId: "q_annual_km",
        code: "INVALID_ANSWER",
        details: {
          questionId: "q_annual_km",
          errors: [
            {
              code: "VALUE_ABOVE_MAX",
              constraint: "max",
              message: "Too far",
              params: { limit: 50000 },
            },
          ],
        },
      },
    ],
  });

  it("returns to the posted view when the only refusal is an optional question's", async () => {
    api.batchAnswers.mockResolvedValue(REFUSED_OPTIONAL);

    const response = await postStep(
      [
        ["__qintent", "continue"],
        ["__qk__q_annual_km", "number"],
        ["q_annual_km", "200001"],
      ],
      "?step=1",
    );

    expect(response.headers.get("location")).toBe(`${PORTAL_BASE}/s/${SESSION_ID}?step=1`);
    expect(writtenContext().errors).toEqual({ q_annual_km: "Answer must be at most 50000" });
    expect(api.submitSession).not.toHaveBeenCalled();
  });

  it("returns to the posted view when a required question is left blank", async () => {
    api.batchAnswers.mockResolvedValue(
      projection({ missingRequired: ["q_dob"], visibleQuestions: ["q_full_name", "q_dob"] }),
    );

    const response = await postStep(
      [
        ["__qk__q_full_name", "string"],
        ["q_full_name", "Ada Lovelace"],
        ["__qk__q_dob", "string"],
        ["q_dob", ""],
      ],
      "?step=0",
    );

    expect(response.headers.get("location")).toBe(`${PORTAL_BASE}/s/${SESSION_ID}?step=0`);
  });
});
