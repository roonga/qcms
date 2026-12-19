import { answerPreviewText, previewQuestionIds, type PreviewLabels } from "../ops/answers.ts";
import {
  answerFormatsForPins,
  labelsForPins,
  pinsOf,
  type QuestionPin,
} from "../ops/labels.ts";
import type { ResponseListItem } from "../ops/types.ts";
import type { QuestionDetail } from "../questions/types.ts";

import { getFormVersion } from "./forms.ts";
import { getQuestion } from "./questions.ts";
import type { AdminSession } from "./session.ts";

/**
 * Each row's preview, captioned through the form version the row was answered against.
 * Reads one snapshot per version on the page and only the questions a preview shows; a row
 * whose version or question cannot be read keeps its stored identifiers.
 */
export async function responsePreviews(
  session: AdminSession,
  formId: string,
  rows: readonly ResponseListItem[],
  locale: string,
): Promise<Readonly<Record<string, string>>> {
  const answered = rows.filter((row) => previewQuestionIds(row.answers).length > 0);
  const versions = [...new Set(answered.map((row) => row.formVersion))];
  const pinsByVersion = new Map<number, readonly QuestionPin[]>();
  await Promise.all(
    versions.map(async (version) => {
      const snapshot = await getFormVersion(session, formId, version);
      if (snapshot.ok) pinsByVersion.set(version, pinsOf(snapshot.data.definition));
    }),
  );

  const wanted = new Set<string>();
  for (const row of answered) {
    const pins = pinsByVersion.get(row.formVersion);
    if (pins === undefined) continue;
    const pinned = new Set(pins.map((pin) => pin.questionId));
    for (const questionId of previewQuestionIds(row.answers, pins)) {
      if (pinned.has(questionId)) wanted.add(questionId);
    }
  }
  const read = await Promise.all(
    [...wanted].map(async (questionId) => getQuestion(session, questionId)),
  );
  const details = read
    .filter((entry): entry is { ok: true; data: QuestionDetail } => entry.ok)
    .map((entry) => entry.data);

  const labelsByVersion = new Map<number, PreviewLabels>();
  for (const [version, pins] of pinsByVersion) {
    labelsByVersion.set(version, {
      pins,
      labels: labelsForPins(pins, details),
      formats: answerFormatsForPins(pins, details),
    });
  }
  return Object.fromEntries(
    answered.map((row) => [
      row.sessionId,
      answerPreviewText(row.answers, labelsByVersion.get(row.formVersion), locale),
    ]),
  );
}
