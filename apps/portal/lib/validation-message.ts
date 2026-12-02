import {
  authorMessageFor,
  defaultAnswerMessage,
  firstAnswerRejection,
} from "@roonga/qcms-ui/step-errors";
import type { AnswerRejection } from "@roonga/qcms-ui/step-errors";

export { authorMessageFor, defaultAnswerMessage, firstAnswerRejection };
export type { AnswerRejection };

/**
 * The envelope's shape is known in exactly one place. The BFF forwards the API's typed
 * detail verbatim and adds no meaning of its own (R2).
 */
export function errorDetailsOf(body: unknown): unknown {
  if (typeof body !== "object" || body === null) return undefined;
  const error = (body as { error?: unknown }).error;
  if (typeof error !== "object" || error === null) return undefined;
  return (error as { details?: unknown }).details;
}

/** The API's own vocabulary, forwarded verbatim and never a portal invention (R2). */
export function errorCodeOf(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const error = (body as { error?: unknown }).error;
  if (typeof error !== "object" || error === null) return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}
