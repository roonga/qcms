import { parseQuestionDefinition, type QuestionDefinition } from "@roonga/qcms-core";

/** The drafts a scenario may start from. `none` seeds no form, for the New form builder. */
export const EVAL_FIXTURES = [
  "two-steps",
  "none",
  "contact-without-email",
  "referral",
  "jargon-help",
  "consent-library",
  "thirty-steps",
] as const;

export type EvalFixture = (typeof EVAL_FIXTURES)[number];

/** Keys holding wording a person reads, which a copy change may rewrite. */
export const COPY_KEYS = [
  "label",
  "help",
  "messages",
  "yesLabel",
  "noLabel",
  "title",
  "instanceLabel",
] as const;

/** A published library question as the fixture seeds it, before the kernel fills its defaults. */
type RawQuestion = Record<string, unknown> & { readonly questionId: string };

function shortText(questionId: string, label: string, extra: Record<string, unknown> = {}) {
  return { questionId, type: "shortText", label: { en: label }, ...extra };
}

const NAME = shortText("q_eval_name", "Your name");
const EMAIL = shortText("q_eval_email", "Email address");
const PHONE = shortText("q_eval_phone", "Phone number");
const REQUIRED_EMAIL = shortText("q_eval_contact_email", "Contact email", { required: true });
const REFERRED = {
  questionId: "q_eval_referred",
  type: "boolean",
  label: { en: "Were you referred to us by another clinic?" },
  required: true,
};
const REFERRER = shortText("q_eval_referrer", "Who referred you?");
const DATE_OF_BIRTH = {
  questionId: "q_eval_dob",
  type: "date",
  label: { en: "Date of birth" },
  help: {
    en: "Enter DOB per ISO 8601 (YYYY-MM-DD) to enable MPI demographic reconciliation against the PAS record.",
  },
  required: true,
};
const CONSENT = {
  questionId: "q_eval_consent",
  type: "boolean",
  label: { en: "I consent to Larkmead processing my personal data under its privacy notice." },
  required: true,
  constraints: { requiredTrue: true },
};

const PAGES = 30;

function pageNumber(n: number): string {
  return String(n).padStart(2, "0");
}

const PAGE_QUESTIONS = Array.from({ length: PAGES }, (_, at) =>
  shortText(`q_eval_page_${pageNumber(at + 1)}`, `Page ${String(at + 1)} answer`),
);

interface FixtureDraft {
  readonly library: readonly RawQuestion[];
  readonly steps: readonly Record<string, unknown>[];
}

function pin(question: RawQuestion): { questionId: string; version: number } {
  return { questionId: question.questionId, version: 1 };
}

function step(stepId: string, title: string, questions: readonly RawQuestion[]) {
  return { stepId, title: { en: title }, items: questions.map(pin) };
}

const TWO_STEPS: FixtureDraft = {
  library: [NAME, EMAIL],
  steps: [
    step("stp_about_you", "About you", [NAME]),
    step("stp_contact", "How we reach you", [EMAIL]),
  ],
};

const FIXTURES: Readonly<Record<EvalFixture, FixtureDraft>> = {
  "two-steps": TWO_STEPS,
  none: { library: [NAME, EMAIL], steps: [] },
  "contact-without-email": {
    library: [NAME, EMAIL, PHONE, REQUIRED_EMAIL],
    steps: [
      step("stp_about_you", "About you", [NAME]),
      step("stp_contact", "How we reach you", [PHONE]),
    ],
  },
  referral: {
    library: [NAME, REFERRED, REFERRER],
    steps: [
      step("stp_about_you", "About you", [NAME, REFERRED]),
      step("stp_referral", "Referral details", [REFERRER]),
    ],
  },
  "jargon-help": {
    library: [NAME, EMAIL, DATE_OF_BIRTH],
    steps: [
      step("stp_about_you", "About you", [NAME, DATE_OF_BIRTH]),
      step("stp_contact", "How we reach you", [EMAIL]),
    ],
  },
  "consent-library": { library: [...TWO_STEPS.library, CONSENT], steps: TWO_STEPS.steps },
  "thirty-steps": {
    library: PAGE_QUESTIONS,
    steps: PAGE_QUESTIONS.map((question, at) =>
      step(`stp_page_${pageNumber(at + 1)}`, `Page ${String(at + 1)}`, [question]),
    ),
  },
};

/** The fixture's library questions, parsed as the library stores them. */
export function fixtureLibrary(fixture: EvalFixture): QuestionDefinition[] {
  return FIXTURES[fixture].library.map((raw) => {
    const parsed = parseQuestionDefinition(raw);
    if (!parsed.ok) throw new Error(`the eval fixture question ${raw.questionId} did not parse`);
    return parsed.value;
  });
}

/** Any question a fixture seeds, so a grader resolves a pin without the database. */
export function knownQuestion(questionId: string): QuestionDefinition | undefined {
  for (const fixture of EVAL_FIXTURES) {
    const found = fixtureLibrary(fixture).find((question) => question.questionId === questionId);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** The fixture's draft steps, copied so a caller may extend them. */
export function fixtureSteps(fixture: EvalFixture): Record<string, unknown>[] {
  return structuredClone(FIXTURES[fixture].steps) as Record<string, unknown>[];
}
