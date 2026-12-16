import { t } from "@/lib/i18n/en";
import { textOf } from "@/lib/questions/definition";
import type { LocalizedText } from "@/lib/questions/types";

/** The question's label as the page heading, with its id and the version beside it; a blank label falls back to the id. */
export function QuestionHeading({
  questionId,
  label,
  version,
}: {
  readonly questionId: string;
  readonly label: LocalizedText | undefined;
  readonly version: number;
}) {
  const text = textOf(label).trim();
  return (
    <>
      <h1 className="qcms-question-head__label">
        {text === "" ? <span className="qcms-question-id">{questionId}</span> : text}
      </h1>
      <p className="qcms-question-head__meta" data-testid="qcms-question-head-meta">
        {text !== "" && (
          <>
            <span className="qcms-question-id">{questionId}</span>{" "}
            {/* Keep real whitespace around the hidden separator so the line's text does not join the two facts. */}
            <span className="qcms-question-head__sep" aria-hidden="true">
              {"·"}
            </span>{" "}
          </>
        )}
        <span className="qcms-question-head__version">
          {t("questions.detail.version", { version })}
        </span>
      </p>
    </>
  );
}
