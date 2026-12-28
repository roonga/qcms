import type { A2UIAnswerValue, A2UIStepDocument } from "@roonga/qcms-ui";
import { INSTANCE_NAME_SEPARATOR } from "@roonga/qcms-ui/repeat-node";
import { NextResponse } from "next/server";

import { splitFieldKey } from "../../../../lib/repeat";
import { currentBasePath } from "@/lib/server/environment";
import {
  ApiError,
  batchAnswers,
  getStep,
  submitSession,
  type BatchRejection,
  type StepResponse,
} from "@/lib/server/api";
import {
  readSubmitRefusal,
  refusalTarget,
  renderedViewOffset,
} from "../../../../lib/submit-refusal";
import {
  apiErrorResponse,
  isSameOriginPost,
  writeReceiptCookie,
  writeStepContext,
  type StepContext,
} from "@/lib/server/route-helpers";
import { rememberCompletionForm } from "@/lib/server/session-appearance";
import { clearSessionToken, readSessionToken } from "@/lib/server/session-cookie";
import { decodeStepForm } from "@/lib/server/step-form";
import { answerMessage, firstAnswerRejection } from "@/lib/validation-message";

/**
 * Prefixed (Q21): `proxy.ts` rewrote this request's path, so `request.url` carries the
 * unprefixed form and an unprefixed redirect would send a non-prod respondent to
 * `prod`'s address, where their session does not exist.
 */
async function backToStep(
  request: Request,
  sessionId: string,
  cursor?: number,
): Promise<NextResponse> {
  const basePath = await currentBasePath();
  const query = cursor === undefined ? "" : `?step=${String(cursor)}`;
  return NextResponse.redirect(new URL(`${basePath}/s/${sessionId}${query}`, request.url), 303);
}

/** The view the native form was rendered on. */
function postedCursor(request: Request): number | undefined {
  const raw = new URL(request.url).searchParams.get("step");
  return raw !== null && /^\d{1,6}$/.test(raw) ? Number(raw) : undefined;
}

/**
 * A refused post stays on its view. A Continue that made the session ready moves one view
 * on, where the API clamps the last view to itself, now labelled Submit: the cursor-less
 * serve would walk back to any earlier step holding an unanswered optional question.
 */
function nextCursor(refused: boolean, ready: boolean, posted?: number): number | undefined {
  if (posted === undefined) return undefined;
  if (refused) return posted;
  return ready ? posted + 1 : undefined;
}

// Omitting `step` serves the first incomplete step, which is what a blocked Submit
// needs (ADR-28).
export async function GET(
  request: Request,
  ctx: { params: Promise<{ sessionId: string }> },
): Promise<NextResponse> {
  const { sessionId } = await ctx.params;
  const token = await readSessionToken(sessionId);
  if (token === undefined) {
    return NextResponse.json({ error: { code: "unauthorized" } }, { status: 401 });
  }
  const raw = new URL(request.url).searchParams.get("step");
  let stepIndex: number | undefined;
  if (raw !== null) {
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 0) {
      return NextResponse.json({ error: { code: "bad_request" } }, { status: 400 });
    }
    stepIndex = parsed;
  }
  try {
    const next = await getStep(sessionId, token, stepIndex);
    return NextResponse.json(next);
  } catch (error) {
    return apiErrorResponse(error);
  }
}

interface Forwarded {
  readonly values: Record<string, A2UIAnswerValue>;
  readonly errors: Record<string, string>;
  readonly constraints: Record<string, string>;
  readonly last: StepResponse | undefined;
  readonly fatal: boolean;
}

/**
 * `QUESTION_NOT_VISIBLE` is not a failure: a whole-step post carries fields rendered
 * before this round's own answers changed a branch, so a field this round hid is
 * dropped, including a clear for it.
 */
function recordBatchRejection(
  rejection: BatchRejection,
  document: A2UIStepDocument | null,
  errors: Record<string, string>,
  constraints: Record<string, string>,
): void {
  if (rejection.code === "QUESTION_NOT_VISIBLE") return;
  const field = fieldKey(rejection.questionId, rejection.instanceId);
  const refused = firstAnswerRejection(rejection.details);
  errors[field] = answerMessage(refused, document, field);
  const constraint = refused?.constraint;
  if (constraint !== undefined) constraints[field] = constraint;
}

function fieldKey(questionId: string, instanceId?: string): string {
  return instanceId === undefined
    ? questionId
    : `${instanceId}${INSTANCE_NAME_SEPARATOR}${questionId}`;
}

// The rate limit is per entry, not per request, so a 429 means nothing was applied.
async function forwardAnswers(
  sessionId: string,
  token: string,
  answers: readonly { questionId: string; value: unknown }[],
): Promise<Forwarded> {
  const values: Record<string, A2UIAnswerValue> = {};
  const errors: Record<string, string> = {};
  const constraints: Record<string, string> = {};
  for (const answer of answers) {
    // A retraction is not recorded as a re-render value: leaving the key absent lets
    // the now-empty stored answer show through and the field renders blank.
    if (answer.value !== null) values[answer.questionId] = answer.value as A2UIAnswerValue;
  }
  if (answers.length === 0) return { values, errors, constraints, last: undefined, fatal: false };
  try {
    const result = await batchAnswers(
      sessionId,
      token,
      answers.map((answer) => ({ ...splitFieldKey(answer.questionId), value: answer.value })),
    );
    // The API's step document, typed by its own schema rather than the renderer's.
    const document = result.step as unknown as A2UIStepDocument | null;
    for (const rejection of result.rejected) {
      recordBatchRejection(rejection, document, errors, constraints);
    }
    return { values, errors, constraints, last: result, fatal: false };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    // A refusal of the whole request wrote nothing, so the caller re-renders the step
    // with what the respondent typed.
    return { values, errors, constraints, last: undefined, fatal: true };
  }
}

function missingOnPostedStep(
  missingRequired: readonly string[],
  fields: readonly string[],
  errors: Readonly<Record<string, string>>,
): readonly string[] {
  const posted = new Set(fields);
  return missingRequired.filter((questionId) => {
    return posted.has(questionId) && !Object.hasOwn(errors, questionId);
  });
}

/**
 * Returns the absence rather than throwing: a failed read costs the round its
 * missing-required report and its readiness verdict, but the refusals and the values
 * the respondent typed are written regardless.
 */
async function projectionOrNone(
  sessionId: string,
  token: string,
): Promise<StepResponse | undefined> {
  try {
    return await getStep(sessionId, token);
  } catch {
    return undefined;
  }
}

export async function POST(
  request: Request,
  ctx: { params: Promise<{ sessionId: string }> },
): Promise<NextResponse> {
  const { sessionId } = await ctx.params;
  // Redirect refusals back to the flow page so the respondent sees their step instead of a bare status code.
  if (!isSameOriginPost(request)) return await backToStep(request, sessionId);

  const token = await readSessionToken(sessionId);
  if (token === undefined) {
    return await backToStep(request, sessionId);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return await backToStep(request, sessionId);
  }
  const { answers, extras, fields, intent } = decodeStepForm(form);
  const cursor = postedCursor(request);
  const { values, errors, constraints, last, fatal } = await forwardAnswers(
    sessionId,
    token,
    answers,
  );

  if (fatal) {
    // Nothing was written, so the typed values are carried into the re-render, with a
    // notice: a step that re-renders unchanged and says nothing is a silent dead end.
    await writeStepContext({
      values,
      errors: {},
      constraints: {},
      missingRequired: [],
      notice: "step.notSaved",
    });
    return await backToStep(request, sessionId, cursor);
  }

  // `missingRequired` and `readyToSubmit` are the API's, never recomputed here (R2).
  const projection = last ?? (await projectionOrNone(sessionId, token));
  const missingRequired =
    projection === undefined
      ? []
      : missingOnPostedStep(projection.flowState.missingRequired, fields, errors);

  const refused =
    projection === undefined || Object.keys(errors).length > 0 || missingRequired.length > 0;
  const ready = !refused && projection.flowState.readyToSubmit;
  if (!ready || intent !== "submit") {
    const context: StepContext = { values, errors, constraints, missingRequired };
    await writeStepContext(context);
    return await backToStep(request, sessionId, nextCursor(refused, ready, cursor));
  }

  try {
    const receipt = await submitSession(sessionId, token, extras);
    await writeReceiptCookie(receipt);
    await rememberCompletionForm(sessionId, token);
    await clearSessionToken(sessionId);
    return NextResponse.redirect(new URL(`${await currentBasePath()}/done`, request.url), 303);
  } catch (error) {
    if (!(error instanceof ApiError)) return await backToStep(request, sessionId);
    return await backToRefusedStep(request, sessionId, values, error, projection);
  }
}

/**
 * Lands the respondent on the step the refusal names, rather than on a step that
 * re-renders in silence. A count refusal has no field to hang a message on, so it
 * keeps the page-level notice, which rides as a catalogue key.
 */
async function backToRefusedStep(
  request: Request,
  sessionId: string,
  values: Record<string, A2UIAnswerValue>,
  error: ApiError,
  projection: StepResponse,
): Promise<NextResponse> {
  const refusal = readSubmitRefusal(error.details);
  if (!refusal.refused) return await backToStep(request, sessionId);

  const errors: Record<string, string> = {};
  const constraints: Record<string, string> = {};
  // The API's step document, typed by its own schema rather than the renderer's.
  const document = projection.step as unknown as A2UIStepDocument | null;
  for (const entry of refusal.invalid) {
    errors[entry.field] = answerMessage(entry, document, entry.field);
    if (entry.constraint !== undefined) constraints[entry.field] = entry.constraint;
  }

  await writeStepContext({
    values,
    errors,
    constraints,
    missingRequired: refusal.missing,
    comparisons: refusal.comparisons,
    ...(refusal.countRefused ? { notice: "step.countOutOfRange" } : {}),
    ...(refusal.countRefused && refusal.countGroupId !== undefined
      ? { noticeGroup: refusal.countGroupId }
      : {}),
  });
  const target = refusalTarget(projection.steps, refusal, {
    cursor: projection.progress.stepIndex,
    viewOffset: renderedViewOffset(projection.view, projection.rosters),
  });
  // A refusal this build cannot place keeps no cursor, which serves the first incomplete
  // view: a guess would land the respondent on a page the refusal says nothing about.
  return await backToStep(request, sessionId, target.kind === "view" ? target.cursor : undefined);
}
