import { z } from "@hono/zod-openapi";

export const RESUME_TOKENS_MAX = 16;
export const RESUME_TOKEN_MAX_LENGTH = 1024;

const ChallengeToken = z
  .string()
  .optional()
  .openapi({
    description:
      "Challenge solution (e.g. Turnstile token) for a form with challengeRequired set. " +
      "Verified by the environment's provider, or the installation-wide one when the " +
      "environment names none (task 026, Q11).",
  });

/** `strictObject`, so a body naming the other mode's field is refused before the handler. */
export const StartSessionBody = z
  .strictObject({
    formSlug: z.string().min(1).openapi({
      description: "Public form slug for anonymous entry.",
      example: "customer-feedback",
    }),
    challengeToken: ChallengeToken,
  })
  .openapi("StartSessionBody");
export type StartSessionBody = z.infer<typeof StartSessionBody>;

/**
 * The environment is not in this body and never in the token: the address names it and
 * the `secure_links` row decides it.
 */
export const StartLinkSessionBody = z
  .strictObject({
    token: z.string().min(1).openapi({
      description: "Secure-link token for invited entry.",
    }),
    challengeToken: ChallengeToken,
    resumeTokens: z
      .array(z.string().min(1).max(RESUME_TOKEN_MAX_LENGTH))
      .max(RESUME_TOKENS_MAX)
      .optional()
      .openapi({
        description:
          "Session tokens the browser already holds in this environment. A token resumes the " +
          "session it names when that session was started from this same link and is still " +
          "open (SEC-2). Otherwise the link does what it does without them: a used one-time " +
          "link answers LINK_CONSUMED, a reusable one starts a new session.",
      }),
  })
  .openapi("StartLinkSessionBody");
export type StartLinkSessionBody = z.infer<typeof StartLinkSessionBody>;

/** `sessionToken` is the credential every later respondent call must present. */
export const StartSessionResponse = z
  .object({
    sessionId: z.string().openapi({ example: "ses_9f3a2b1c" }),
    sessionToken: z.string(),
    formSlug: z.string().openapi({
      description: "The session's form, so the portal can keep one session per form.",
      example: "customer-feedback",
    }),
    formVersion: z.number().int().positive().openapi({ example: 1 }),
    /**
     * The appearance frozen with the pinned version, or null. Carried here so the first
     * page is drawn in the right theme, and fixed for the life of the session (ADR-07).
     */
    appearance: z.unknown(),
    expiresAt: z.iso.datetime().openapi({ example: "2026-07-21T00:00:00.000Z" }),
    restartable: z.boolean().openapi({
      description:
        "True only when a reusable link resumed a session the browser already held, so the " +
        "respondent may start again from the link instead (SEC-2).",
    }),
  })
  .openapi("StartSessionResponse");
export type StartSessionResponse = z.infer<typeof StartSessionResponse>;

export const SessionParams = z.object({
  id: z.string().openapi({ param: { name: "id", in: "path" }, example: "ses_9f3a2b1c" }),
});

export const SessionStatusResponse = z
  .object({
    sessionId: z.string().openapi({ example: "ses_9f3a2b1c" }),
    status: z.enum(["created", "in_progress", "submitted", "expired"]),
    formVersion: z.number().int().positive(),
    expiresAt: z.iso.datetime(),
    formOpen: z.boolean().openapi({
      description:
        "Whether the form still takes new sessions in this environment. A session already open may still be finished after it closes.",
    }),
    position: z
      .null()
      .openapi({ description: "Reserved for the current flow position (filled by 019)." }),
    appearance: z.unknown().openapi({
      description:
        "The appearance frozen with the pinned version, or null; its logo is null once that logo is taken down. Read without serving a step.",
    }),
    formTitle: z
      .string()
      .nullable()
      .openapi({
        description:
          "The form's own name as the pinned version froze it, resolved in that version's " +
          "default locale, or null where the version cannot be read. The respondent page " +
          "names the form in its header, and no compiled step carries the title.",
        example: "Vehicle insurance quote",
      }),
    formLocale: z
      .string()
      .nullable()
      .openapi({
        description:
          "The pinned version's default locale, the language its compiled steps are written in, " +
          "or null where the version cannot be read. The respondent page marks the form's own " +
          "text with it.",
        example: "en",
      }),
  })
  .openapi("SessionStatusResponse");
export type SessionStatusResponse = z.infer<typeof SessionStatusResponse>;
