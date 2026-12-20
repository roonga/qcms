import { z } from "@hono/zod-openapi";

export const FormIdParam = z.object({
  id: z.string().openapi({ param: { name: "id", in: "path" }, example: "frm_intake" }),
});

export const FormResponseParams = z.object({
  id: z.string().openapi({ param: { name: "id", in: "path" }, example: "frm_intake" }),
  sessionId: z
    .string()
    .openapi({ param: { name: "sessionId", in: "path" }, example: "ses_abc123" }),
});

/** The form segment is what the mutations' scoped queries filter on: a session id alone
 * never established which form the caller was acting within. */
export const FormSessionParams = z.object({
  id: z.string().openapi({ param: { name: "id", in: "path" }, example: "frm_intake" }),
  sessionId: z
    .string()
    .openapi({ param: { name: "sessionId", in: "path" }, example: "ses_abc123" }),
});

/**
 * What a listing narrows by, apart from its page window. The agent's `list_responses` and
 * `count_responses` advertise this same set, typed as a JSON caller sends it rather than as
 * a query string spells it, so a filter gained or lost here fails their own type.
 */
export const ResponseFilterQuery = z.object({
  version: z
    .string()
    .optional()
    .openapi({ param: { name: "version", in: "query" }, example: "2" }),
  from: z
    .string()
    .optional()
    .openapi({ param: { name: "from", in: "query" }, example: "2026-01-01T00:00:00.000Z" }),
  to: z
    .string()
    .optional()
    .openapi({ param: { name: "to", in: "query" }, example: "2026-12-31T23:59:59.999Z" }),
  flagged: z
    .enum(["true", "false"])
    .optional()
    .openapi({ param: { name: "flagged", in: "query" }, example: "true" }),
});

export const ListResponsesQuery = ResponseFilterQuery.extend({
  page: z
    .string()
    .optional()
    .openapi({ param: { name: "page", in: "query" }, example: "1" }),
  pageSize: z
    .string()
    .optional()
    .openapi({ param: { name: "pageSize", in: "query" }, example: "50" }),
});

/**
 * `version` is required for CSV. A wide export's header is the version's `max`, so it
 * grows when `max` does: a consumer pins the version, or takes the long default.
 */
export const ExportQuery = z.object({
  format: z
    .enum(["csv", "json"])
    .optional()
    .openapi({ param: { name: "format", in: "query" }, example: "csv" }),
  shape: z
    .enum(["long", "wide"])
    .optional()
    .openapi({ param: { name: "shape", in: "query" }, example: "long" }),
  version: z
    .string()
    .optional()
    .openapi({ param: { name: "version", in: "query" }, example: "2" }),
  from: z
    .string()
    .optional()
    .openapi({ param: { name: "from", in: "query" } }),
  to: z
    .string()
    .optional()
    .openapi({ param: { name: "to", in: "query" } }),
});

export const ListErasuresQuery = z.object({
  formId: z
    .string()
    .optional()
    .openapi({ param: { name: "formId", in: "query" }, example: "frm_intake" }),
  page: z
    .string()
    .optional()
    .openapi({ param: { name: "page", in: "query" }, example: "1" }),
  pageSize: z
    .string()
    .optional()
    .openapi({ param: { name: "pageSize", in: "query" }, example: "50" }),
});

/** The reasons the admin offers. The single erase still accepts free text, up to the cap. */
export const ERASURE_REASONS = ["subject_request", "retention_policy", "operator_error"] as const;

export const ERASE_REASON_MAX = 200;

export const EraseBody = z
  .strictObject({
    reason: z.string().min(1).max(ERASE_REASON_MAX).openapi({ example: "subject_request" }),
  })
  .openapi("EraseBody");

/** One act over a page's selection, at most a page of it; the API dedupes the list. */
export const ERASE_BATCH_MAX = 100;

export const EraseBatchBody = z
  .strictObject({
    sessionIds: z
      .array(z.string().min(1))
      .min(1)
      .max(ERASE_BATCH_MAX)
      .openapi({ example: ["ses_abc123", "ses_def456"] }),
    reason: z.enum(ERASURE_REASONS).openapi({ example: "subject_request" }),
  })
  .openapi("EraseBatchBody");

const AccessMode = z.enum(["anonymous", "secure_link"]);

export const ResponseListItem = z
  .object({
    sessionId: z.string().openapi({ example: "ses_abc123" }),
    formVersion: z.number().int().positive().openapi({ example: 2 }),
    submittedAt: z.iso.datetime(),
    accessMode: AccessMode,
    flaggedReason: z.string().nullable().openapi({ example: null }),
    answers: z.record(z.string(), z.unknown()),
  })
  .openapi("ResponseListItem");

export const ResponseListResponse = z
  .object({
    responses: z.array(ResponseListItem),
    /**
     * Every version this form's non-erased responses carry, newest first. It is what an
     * export may name, and the only source for it a caller without `form: read` has.
     */
    formVersions: z.array(z.number().int().positive()).openapi({ example: [2, 1] }),
    page: z.number().int().positive().openapi({ example: 1 }),
    pageSize: z.number().int().positive().openapi({ example: 50 }),
    total: z.number().int().nonnegative().openapi({ example: 3 }),
  })
  .openapi("ResponseListResponse");

export const LedgerEntry = z
  .object({
    questionId: z.string().openapi({ example: "q_full_name" }),
    value: z.unknown(),
    retracted: z.boolean().openapi({
      description:
        "True when this revision RETRACTED the answer (the respondent cleared it); `value` is then null and the question became unanswered at this point in the history.",
      example: false,
    }),
    answeredAt: z.iso.datetime(),
  })
  .openapi("LedgerEntry");

export const ResponseDetailResponse = z
  .object({
    sessionId: z.string().openapi({ example: "ses_abc123" }),
    formId: z.string().openapi({ example: "frm_intake" }),
    formVersion: z.number().int().positive().openapi({ example: 2 }),
    submittedAt: z.iso.datetime(),
    accessMode: AccessMode,
    flaggedReason: z.string().nullable(),
    contentHash: z.string().openapi({ example: "a1b2c3…" }),
    answers: z.record(z.string(), z.unknown()),
    ledger: z.array(LedgerEntry),
  })
  .openapi("ResponseDetailResponse");

export const TombstoneItem = z
  .object({
    sessionId: z.string().openapi({ example: "ses_abc123" }),
    formId: z.string().openapi({ example: "frm_intake" }),
    formVersion: z.number().int().positive().openapi({ example: 2 }),
    erasedAt: z.iso.datetime(),
    reason: z.string().openapi({ example: "subject_request" }),
  })
  .openapi("TombstoneItem");

export const ErasuresResponse = z
  .object({ erasures: z.array(TombstoneItem) })
  .openapi("ErasuresResponse");

export const EraseResponse = z
  .object({
    sessionId: z.string().openapi({ example: "ses_abc123" }),
    formId: z.string().openapi({ example: "frm_intake" }),
    formVersion: z.number().int().positive().openapi({ example: 2 }),
    erasedAt: z.iso.datetime(),
    reason: z.string().openapi({ example: "subject_request" }),
    alreadyErased: z.boolean().openapi({ example: false }),
  })
  .openapi("EraseResponse");

export const EraseBatchResponse = z
  .object({ erased: z.array(EraseResponse) })
  .openapi("EraseBatchResponse");

/**
 * Names only environments this caller may erase in, and for each of them existence alone: no
 * answer, version or timestamp crosses an environment boundary, and existence is not disclosed
 * where the caller holds no grant. The selected environment adds its tombstone once erased there,
 * the same content-free record the erase act returns to this caller.
 */
export const ErasureScopeResponse = z
  .object({
    sessionId: z.string().openapi({ example: "ses_abc123" }),
    environment: z.string().openapi({ example: "prod" }),
    alreadyErased: z.boolean().openapi({ example: false }),
    otherEnvironments: z
      .array(
        z.object({
          environment: z.string().openapi({ example: "test" }),
          alreadyErased: z.boolean().openapi({ example: false }),
        }),
      )
      .openapi({ example: [{ environment: "test", alreadyErased: false }] }),
    tombstone: TombstoneItem.optional(),
  })
  .openapi("ErasureScopeResponse");

export const UnflagResponse = z
  .object({
    sessionId: z.string().openapi({ example: "ses_abc123" }),
    released: z.boolean().openapi({ example: true }),
  })
  .openapi("UnflagResponse");
