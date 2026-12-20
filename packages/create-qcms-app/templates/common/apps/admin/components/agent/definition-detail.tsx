"use client";

import { localeName } from "@/lib/agent/card-copy";
import { t, type MessageKey } from "@/lib/i18n/en";
import { relativeBoundOf, relativeBoundPhrase } from "@/lib/questions/date-bounds";
import { QUESTION_TYPES, type QuestionType } from "@/lib/questions/types";

/* The digest binds the whole definition, so `full` shows every field of it: a field nobody saw is
   a field nobody confirmed. */

interface Line {
  readonly label: string;
  readonly value: string;
  readonly mono: boolean;
}

/* One locale is the form's own, so its text stands alone; several are told apart by the
   language's name rather than by the tag the definition carries. */
function localized(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const entries = Object.entries(value as Record<string, unknown>);
  // Localized text is strings under locale tags; any other object is a value of its own.
  if (entries.some(([, text]) => typeof text !== "string")) return undefined;
  const [sole] = entries;
  if (sole === undefined) return undefined;
  if (entries.length === 1) return String(sole[1]);
  return entries
    .map(([locale, text]) => `${localeName(locale) ?? locale}: ${String(text)}`)
    .join(" / ");
}

function scalar(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value) ?? "";
}

const HEAD_FIELDS: readonly string[] = ["type", "label", "help", "required"];

function isQuestionType(raw: unknown): raw is QuestionType {
  return typeof raw === "string" && (QUESTION_TYPES as readonly string[]).includes(raw);
}

/* The card writes a question the way the question screens write it, so a type is its own name
   and whether an answer is required is the editor's own sentence. */
function headValue(name: string, raw: unknown): string | undefined {
  if (name === "label" || name === "help") return localized(raw);
  if (name === "type" && isQuestionType(raw)) return t(`questions.type.${raw}` as MessageKey);
  if (name === "required" && typeof raw === "boolean") {
    return t(raw ? "forms.assist.definition.requiredYes" : "forms.assist.definition.requiredNo");
  }
  return scalar(raw);
}

function headText(definition: Readonly<Record<string, unknown>>, name: string): string | undefined {
  const raw = definition[name];
  if (raw === undefined) return undefined;
  const value = headValue(name, raw);
  return value === undefined || value === "" ? undefined : value;
}

/* The question as its own screens head it: type and requirement as tags, then its label and help. */
function QuestionHead({
  definition,
}: {
  readonly definition: Readonly<Record<string, unknown>>;
}): React.ReactElement | null {
  const type = headText(definition, "type");
  const label = headText(definition, "label");
  const help = headText(definition, "help");
  const required = headText(definition, "required");
  if (type === undefined && label === undefined && help === undefined && required === undefined) {
    return null;
  }
  return (
    <div className="qcms-acard__qhead" data-testid="qcms-acard-definition-head">
      {label === undefined ? null : (
        <p className="qcms-acard__qlabel">
          <span className="qcms-visually-hidden">{t("forms.assist.definition.label")} </span>
          {label}
        </p>
      )}
      {help === undefined ? null : (
        <p className="qcms-acard__qhelp">
          <span className="qcms-visually-hidden">{t("forms.assist.definition.help")} </span>
          {help}
        </p>
      )}
      {type === undefined && required === undefined ? null : (
        <p className="qcms-acard__qtags">
          {type === undefined ? null : (
            <span className="qcms-tag qcms-tag--info">
              <span className="qcms-visually-hidden">{t("forms.assist.definition.type")} </span>
              {type}
            </span>
          )}
          {required === undefined ? null : (
            <span className="qcms-tag qcms-tag--muted">{required}</span>
          )}
        </p>
      )}
    </div>
  );
}

const FIELD_KEYS: ReadonlySet<string> = new Set([
  "minLength",
  "maxLength",
  "pattern",
  "integer",
  "decimalPlaces",
  "min",
  "max",
  "minSelected",
  "maxSelected",
  "exclusive",
  "required",
  "requiredTrue",
  "yesLabel",
  "noLabel",
]);

const DATED_KEYS: Readonly<Record<string, string>> = { min: "dateMin", max: "dateMax" };

/** `min` and `max` are a date on a date question and a number everywhere else. */
function fieldLabel(name: string, type: unknown): string {
  if (!FIELD_KEYS.has(name)) return name;
  const key = (type === "date" ? DATED_KEYS[name] : undefined) ?? name;
  return t(`forms.assist.definition.field.${key}` as MessageKey);
}

/* A length limit reads as its number; the sentence a respondent gets for breaking it says the
   same thing again, so it takes no line. */
const UNSHOWN_MESSAGES: ReadonlySet<string> = new Set(["minLength", "maxLength"]);

function mapLines(
  raw: unknown,
  type: unknown,
  unshown: ReadonlySet<string> = new Set(),
  patternAsWords = true,
): readonly Line[] {
  if (typeof raw !== "object" || raw === null) return [];
  const shown = Object.entries(raw as Record<string, unknown>).filter(
    ([name]) => !unshown.has(name),
  );
  return shown.map(([name, value]) => ({
    label: fieldLabel(name, type),
    value: lineValue(name, value, type, patternAsWords),
    mono: false,
  }));
}

function lineValue(name: string, value: unknown, type: unknown, patternAsWords: boolean): string {
  // A format check is a regular expression, which is not a thing to read and confirm.
  if (name === "pattern" && patternAsWords) return t("forms.assist.definition.patternSet");
  const bound =
    type === "date" && (name === "min" || name === "max") ? relativeBoundOf(value) : undefined;
  if (bound !== undefined) return relativeBoundPhrase(bound);
  return localized(value) ?? scalar(value);
}

interface Option {
  readonly optionId: string;
  readonly label: string;
  readonly standsAlone: boolean;
}

function options(raw: unknown): readonly Option[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    if (typeof entry !== "object" || entry === null) return [];
    const row = entry as Record<string, unknown>;
    const optionId = typeof row["optionId"] === "string" ? row["optionId"] : "";
    return [
      {
        optionId,
        label: localized(row["label"]) ?? "",
        standsAlone: row["exclusive"] === true,
      },
    ];
  });
}

const GROUPED: readonly string[] = [
  ...HEAD_FIELDS,
  "questionId",
  "constraints",
  "messages",
  "options",
];

/* Whatever the kernel allows that the groups above do not name, so no field goes unshown. */
function remainder(definition: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(definition).filter(([name]) => !GROUPED.includes(name)));
}

function Group({
  heading,
  lines,
}: {
  readonly heading: string;
  readonly lines: readonly Line[];
}): React.ReactElement | null {
  if (lines.length === 0) return null;
  return (
    <>
      <dt className="qcms-acard__subhead">{heading}</dt>
      {lines.map((line, at) => (
        <dd key={`${heading}:${String(at)}:${line.label}`}>
          {line.label === "" ? null : (
            <>
              <span className="qcms-acard__label">{line.label}</span>{" "}
            </>
          )}
          {line.mono ? <code>{line.value}</code> : <span>{line.value}</span>}
        </dd>
      ))}
    </>
  );
}

/* Answers are named by their labels; the ids behind them sit under the question, small, for
   support. The question's own id follows from the identifier the step already shows. */
function DefinitionIds({
  questionId,
  choices,
}: {
  readonly questionId: string | undefined;
  readonly choices: readonly Option[];
}): React.ReactElement | null {
  const withIds = choices.filter((option) => option.optionId !== "");
  if (questionId === undefined && withIds.length === 0) return null;
  return (
    <p className="qcms-acard__ids" data-testid="qcms-acard-definition-ids">
      {questionId === undefined ? null : (
        <span>
          {t("forms.assist.definition.questionId")} <code>{questionId}</code>
        </span>
      )}
      {withIds.map((option, at) => (
        <span key={`${option.optionId}:${String(at)}`}>
          {option.label} <code>{option.optionId}</code>
        </span>
      ))}
    </p>
  );
}

/** One question definition, field by field; `full` leaves no field in a shorter form. */
export function DefinitionDetail({
  definition,
  full = false,
}: {
  readonly definition: unknown;
  readonly full?: boolean;
}): React.ReactElement | null {
  if (typeof definition !== "object" || definition === null) return null;
  const fields = definition as Record<string, unknown>;
  const choices = options(fields["options"]);

  return (
    <div className="qcms-acard__definition" data-testid="qcms-acard-definition">
      <QuestionHead definition={fields} />
      <dl className="qcms-acard__deflist">
        <Group
          heading={t("forms.assist.definition.constraints")}
          lines={mapLines(fields["constraints"], fields["type"], undefined, !full)}
        />
        <Group
          heading={t("forms.assist.definition.messages")}
          lines={mapLines(
            fields["messages"],
            fields["type"],
            full ? undefined : UNSHOWN_MESSAGES,
            false,
          )}
        />
        {choices.length === 0 ? null : (
          <>
            <dt className="qcms-acard__subhead">{t("forms.assist.definition.options")}</dt>
            <dd className="qcms-acard__qoptions">
              {choices.map((option, at) => (
                <span className="qcms-tag" key={`${option.optionId}:${String(at)}`}>
                  {option.standsAlone
                    ? `${option.label} (${t("forms.assist.definition.optionStandsAlone")})`
                    : option.label}
                </span>
              ))}
            </dd>
          </>
        )}
        <Group
          heading={t("forms.assist.definition.other")}
          lines={mapLines(remainder(fields), fields["type"])}
        />
      </dl>
      <DefinitionIds
        questionId={
          full && typeof fields["questionId"] === "string" ? fields["questionId"] : undefined
        }
        choices={choices}
      />
    </div>
  );
}
