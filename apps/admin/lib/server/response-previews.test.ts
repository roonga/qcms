import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ResponseListItem } from "../ops/types.ts";

const SESSION = {
  userId: "u_1",
  email: "admin@qcms.test",
  name: "Admin",
  role: "admin",
  twoFactorEnabled: true,
  mustChangePassword: false,
  token: "tok_test",
};

const versionReads: number[] = [];
const questionReads: string[] = [];
let refuseVersions = false;

function definitionOf(version: number): unknown {
  return {
    steps: [
      {
        stepId: "stp_one",
        items: [
          { questionId: "q_email", version },
          { questionId: "q_days", version: 1 },
          { questionId: "q_notes", version: 1 },
        ],
      },
    ],
  };
}

function question(questionId: string, versions: readonly unknown[]): unknown {
  return { ok: true, data: { questionId, slug: questionId, createdAt: "", today: "", versions } };
}

const QUESTIONS: Readonly<Record<string, unknown>> = {
  q_email: question("q_email", [
    {
      questionId: "q_email",
      version: 1,
      status: "published",
      publishedAt: null,
      definition: { questionId: "q_email", type: "shortText", label: { en: "Email" } },
    },
    {
      questionId: "q_email",
      version: 2,
      status: "published",
      publishedAt: null,
      definition: { questionId: "q_email", type: "shortText", label: { en: "Email address" } },
    },
  ]),
  q_days: question("q_days", [
    {
      questionId: "q_days",
      version: 1,
      status: "published",
      publishedAt: null,
      definition: {
        questionId: "q_days",
        type: "multiChoice",
        label: { en: "Days you can help" },
        options: [
          { optionId: "opt_tuesday", label: { en: "Tuesday" } },
          { optionId: "opt_saturday", label: { en: "Saturday" } },
        ],
      },
    },
  ]),
};

vi.mock("./forms.ts", () => ({
  getFormVersion: (_session: unknown, _formId: string, version: number) => {
    versionReads.push(version);
    return Promise.resolve(
      refuseVersions
        ? { ok: false, code: "FORBIDDEN", message: "", issues: [] }
        : { ok: true, data: { definition: definitionOf(version) } },
    );
  },
}));
vi.mock("./questions.ts", () => ({
  getQuestion: (_session: unknown, questionId: string) => {
    questionReads.push(questionId);
    return Promise.resolve(
      QUESTIONS[questionId] ?? { ok: false, code: "QUESTION_NOT_FOUND", message: "", issues: [] },
    );
  },
}));

const { responsePreviews } = await import("./response-previews.ts");

function row(
  sessionId: string,
  formVersion: number,
  answers: Record<string, unknown>,
): ResponseListItem {
  return {
    sessionId,
    formVersion,
    submittedAt: "2026-08-01T10:00:00.000Z",
    accessMode: "anonymous",
    flaggedReason: null,
    answers,
  };
}

beforeEach(() => {
  versionReads.length = 0;
  questionReads.length = 0;
  refuseVersions = false;
});

describe("the responses list's answer previews", () => {
  it("captions each row through the version it was answered against", async () => {
    const previews = await responsePreviews(
      SESSION,
      "frm_eoi",
      [
        row("ses_old", 1, { q_email: "a@qcms.test" }),
        row("ses_new", 2, { q_days: ["opt_tuesday", "opt_saturday"], q_email: "b@qcms.test" }),
      ],
      "en",
    );

    expect(previews).toEqual({
      ses_old: "Email: a@qcms.test",
      ses_new: "Email address: b@qcms.test · Days you can help: Tuesday; Saturday",
    });
  });

  it("reads each version once and only the questions a preview shows", async () => {
    await responsePreviews(
      SESSION,
      "frm_eoi",
      [
        row("ses_a", 2, { q_email: "a@qcms.test", q_days: ["opt_tuesday"], q_notes: "long" }),
        row("ses_b", 2, { q_email: "b@qcms.test" }),
        row("ses_c", 2, {}),
      ],
      "en",
    );

    expect(versionReads).toEqual([2]);
    expect([...questionReads].sort()).toEqual(["q_days", "q_email"]);
  });

  it("reads nothing for a page with no answers", async () => {
    expect(await responsePreviews(SESSION, "frm_eoi", [row("ses_a", 1, {})], "en")).toEqual({});
    expect(versionReads).toEqual([]);
    expect(questionReads).toEqual([]);
  });

  it("keeps the stored identifiers when the version cannot be read", async () => {
    refuseVersions = true;

    const previews = await responsePreviews(
      SESSION,
      "frm_eoi",
      [row("ses_a", 1, { q_email: "a@qcms.test", q_days: ["opt_tuesday"] })],
      "en",
    );

    expect(previews).toEqual({ ses_a: "q_days: opt_tuesday · q_email: a@qcms.test" });
    expect(questionReads).toEqual([]);
  });
});
