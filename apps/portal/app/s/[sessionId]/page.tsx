import type { A2UIStepDocument } from "@roonga/qcms-ui";
import type { Metadata } from "next";
import { cache } from "react";

import { MessageScreen, type MessageTone } from "@/components/message-screen";
import { ProgressiveStep } from "@/components/progressive-step";
import { ApiError, getStep, type StepResponse } from "@/lib/server/api";
import { t, type MessageKey } from "@/lib/i18n/en";
import { stepHeading, stepTitle, viewProgress } from "@/lib/page-title";
import { rosterMap } from "@/lib/rosters";
import { readStepContext } from "@/lib/server/route-helpers";
import { readSessionToken } from "@/lib/server/session-cookie";
import { currentBasePath } from "@/lib/server/environment";
import { newOperationToken } from "@/lib/server/operation-token";

interface PageArgs {
  readonly params: Promise<{ sessionId: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

interface Message {
  readonly tone: MessageTone;
  readonly title: MessageKey;
  readonly body: MessageKey;
}

type StepRead =
  | { readonly kind: "step"; readonly step: StepResponse }
  | { readonly kind: "message"; readonly message: Message };

const LOST: Message = { tone: "error", title: "session.lost.title", body: "session.lost.body" };
const RECOVERY: Message = { tone: "neutral", title: "recovery.title", body: "recovery.body" };

/** A rail link's cursor (ADR-28); anything that is not one serves the first incomplete step. */
function cursorOf(raw: string | string[] | undefined): number | undefined {
  if (typeof raw !== "string" || !/^\d{1,6}$/.test(raw)) return undefined;
  return Number(raw);
}

function failureMessage(error: unknown): Message {
  if (!(error instanceof ApiError)) return LOST;
  switch (error.code) {
    case "SESSION_EXPIRED":
      return { tone: "error", title: "expired.title", body: "expired.body" };
    case "SESSION_SUBMITTED":
      return { tone: "success", title: "completion.title", body: "completion.body" };
    case "UNSUPPORTED_SEMANTICS_VERSION":
      return { tone: "error", title: "formSuperseded.title", body: "formSuperseded.body" };
    case "SESSION_NOT_FOUND":
      return RECOVERY;
    default:
      // Any other 401 is a credential the API would not accept, which the
      // recovery page is written for; everything else is the generic failure.
      return error.status === 401 ? RECOVERY : LOST;
  }
}

/** Once per request, so the title and the page read the same step. */
const readStep = cache(async (sessionId: string, cursor: number | undefined): Promise<StepRead> => {
  const token = await readSessionToken(sessionId);
  if (token === undefined) return { kind: "message", message: RECOVERY };
  try {
    return { kind: "step", step: await getStep(sessionId, token, cursor) };
  } catch (error) {
    return { kind: "message", message: failureMessage(error) };
  }
});

async function readFromArgs({ params, searchParams }: PageArgs): Promise<{
  readonly sessionId: string;
  readonly read: StepRead;
}> {
  const { sessionId } = await params;
  const cursor = cursorOf((await searchParams).step);
  return { sessionId, read: await readStep(sessionId, cursor) };
}

export async function generateMetadata(args: PageArgs): Promise<Metadata> {
  const { read } = await readFromArgs(args);
  if (read.kind === "message") return { title: t(read.message.title) };
  const { step } = read;
  const heading = stepHeading(step.step as unknown as A2UIStepDocument | null);
  return { title: stepTitle(heading, viewProgress(step, rosterMap(step.rosters))) };
}

export default async function FlowPage(args: PageArgs) {
  const { sessionId, read } = await readFromArgs(args);
  if (read.kind === "message") {
    const { message } = read;
    return <MessageScreen tone={message.tone} title={t(message.title)} body={t(message.body)} />;
  }
  const context = await readStepContext();
  // One roster-operation token per render (ADR-43), minted on the server so SSR and
  // the first client render agree. Its only job is to make a doubled post apply once;
  // it is not a credential and is meaningless outside its session.
  return (
    <ProgressiveStep
      sessionId={sessionId}
      initial={read.step}
      context={context}
      opToken={newOperationToken()}
      // Every address the step emits has to stay inside the environment the
      // respondent entered (Q21).
      basePath={await currentBasePath()}
    />
  );
}
