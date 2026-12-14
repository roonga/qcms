"use client";

import { compilesUnderV, resolveRelativeDateBound, toVSafePattern } from "@roonga/qcms-ui";
import { useId, useState } from "react";

import { FieldHelp } from "@/components/help-tip";
import { Button, Checkbox, DatePicker, NumberField, Select, TextField } from "@/components/kit";
import { t, type MessageKey } from "@/lib/i18n/en";
import { DEFAULT_LOCALE, formatDay } from "@/lib/i18n/format";
import {
  DATE_BOUND_MODES,
  DATE_OFFSET_CAPS,
  dateBoundMode,
  fixedBoundOf,
  offsetDraftOf,
  offsetFromDraft,
  relativeBoundOf,
  type DateBoundMode,
  type OffsetDraft,
} from "@/lib/questions/date-bounds";
import { PATTERN_INPUT_LIMIT } from "@/lib/questions/definition";
import { fieldError, fieldErrorProps, optionalProp } from "@/lib/questions/errors";
import {
  FORMAT_PATTERNS,
  formatPatternNamed,
  type FormatPatternName,
} from "@/lib/questions/format-patterns";
import {
  DATE_OFFSET_UNITS,
  type ConstraintsView,
  type DateOffsetUnit,
  type DefinitionIssue,
  type QuestionType,
  type RelativeDateBoundView,
} from "@/lib/questions/types";

interface PanelProps {
  // An engine code reads differently per type, so the panel's refusals need it.
  readonly type: QuestionType;
  readonly constraints: ConstraintsView;
  // An updater, not a value: two controls changing in one tick would each spread the same
  // render-captured constraints, and the later write would drop the earlier one.
  readonly onChange: (update: (previous: ConstraintsView) => ConstraintsView) => void;
  readonly issues: ReadonlyMap<string, DefinitionIssue[]>;
  readonly isFrozen: boolean;
  readonly onApplyFormat?: ((name: FormatPatternName) => void) | undefined;
  // Absent before a question is saved, when no response has carried a day yet.
  readonly today?: string | undefined;
}

/* A cleared NumberField reports NaN, meaning no constraint rather than zero. */
function numberOrUndefined(value: number): number | undefined {
  return Number.isNaN(value) ? undefined : value;
}

/* Keep the empty value controlled; omitting it changes control mode on the first edit and can lose input. */
function numberOrNaN(value: number | undefined): number {
  return value ?? Number.NaN;
}

function ConstraintNumber({
  type,
  field,
  label,
  value,
  onChange,
  issues,
  isFrozen,
  step,
  minValue,
  maxValue,
  formatOptions,
  patch,
}: PanelProps & {
  readonly field: keyof ConstraintsView;
  readonly label: string;
  readonly value: number | undefined;
  readonly step?: number;
  readonly minValue?: number;
  readonly maxValue?: number;
  readonly formatOptions?: Intl.NumberFormatOptions;
  /* What else changes when this field does, for a constraint that excludes another. */
  readonly patch?: (previous: ConstraintsView, next: number | undefined) => ConstraintsView;
}) {
  return (
    <NumberField
      label={label}
      isDisabled={isFrozen}
      value={numberOrNaN(value)}
      {...optionalProp("step", step)}
      {...optionalProp("minValue", minValue)}
      {...optionalProp("maxValue", maxValue)}
      {...optionalProp("formatOptions", formatOptions)}
      {...fieldErrorProps(issues, `constraints.${field}`, type)}
      onChange={(next) => {
        const value = numberOrUndefined(next);
        onChange((previous) =>
          patch === undefined ? { ...previous, [field]: value } : patch(previous, value),
        );
      }}
    />
  );
}

function vSafeNote(pattern: string): string {
  if (pattern === "" || compilesUnderV(pattern)) return "";
  const suggestion = toVSafePattern(pattern);
  return suggestion === undefined
    ? t("questions.constraint.patternVUnsafe")
    : t("questions.constraint.patternVSuggestion", { suggestion });
}

/* The pattern and its message move together, so the picker reports what it wrote: the message field it filled
   is on a different panel and the author cannot see it change. */
function FormatPicker({
  onApplyFormat,
}: {
  readonly onApplyFormat: (name: FormatPatternName) => void;
}) {
  const [chosen, setChosen] = useState<FormatPatternName | null>(null);
  const [applied, setApplied] = useState("");
  const format = formatPatternNamed(chosen);

  return (
    <div className="flex flex-col gap-2">
      <FieldHelp help={t("questions.constraint.formatHint")}>
        <Select
          label={t("questions.constraint.format")}
          placeholder={t("questions.constraint.formatPlaceholder")}
          value={chosen}
          items={FORMAT_PATTERNS.map((entry) => ({
            label: t(`questions.format.${entry.name}`),
            value: entry.name,
          }))}
          {...optionalProp(
            "description",
            format === undefined
              ? undefined
              : t("questions.constraint.formatExample", { example: format.example }),
          )}
          onChange={(next) => {
            setChosen(next as FormatPatternName);
            setApplied("");
          }}
        />
      </FieldHelp>
      <div>
        <Button
          type="button"
          variant="secondary"
          isDisabled={format === undefined}
          onPress={() => {
            if (format === undefined) return;
            onApplyFormat(format.name);
            setApplied(
              t("questions.constraint.formatApplied", {
                label: t(`questions.format.${format.name}`),
              }),
            );
          }}
        >
          {t("questions.constraint.formatApply")}
        </Button>
      </div>
      <p
        aria-live="polite"
        className="text-sm text-(--color-text-muted)"
        data-testid="qcms-format-applied"
      >
        {applied}
      </p>
    </div>
  );
}

/* This browser regex test is only a convenience; the kernel's restricted RE2-safe validation remains
   authoritative. */
function PatternField({ constraints, onChange, issues, isFrozen, onApplyFormat }: PanelProps) {
  const [sample, setSample] = useState("");
  const pattern = typeof constraints.pattern === "string" ? constraints.pattern : "";

  let verdict = "";
  if (pattern !== "" && sample !== "") {
    try {
      verdict = new RegExp(pattern, "u").test(sample)
        ? t("questions.constraint.patternMatch")
        : t("questions.constraint.patternNoMatch");
    } catch {
      verdict = t("questions.constraint.patternUnreadable");
    }
  }

  const vNote = isFrozen ? "" : vSafeNote(pattern);

  return (
    <div className="flex flex-col gap-2">
      {!isFrozen && onApplyFormat !== undefined && <FormatPicker onApplyFormat={onApplyFormat} />}
      <FieldHelp help={t("questions.constraint.patternHint")}>
        <TextField
          label={t("questions.constraint.pattern")}
          value={pattern}
          maxLength={PATTERN_INPUT_LIMIT}
          isDisabled={isFrozen}
          {...fieldErrorProps(issues, "constraints.pattern")}
          onChange={(next) => {
            onChange((previous) => ({ ...previous, pattern: next === "" ? undefined : next }));
          }}
        />
      </FieldHelp>
      {vNote !== "" && (
        <p
          aria-live="polite"
          className="text-sm text-(--color-text-muted)"
          data-testid="qcms-pattern-v-note"
        >
          {vNote}
        </p>
      )}
      {!isFrozen && (
        <>
          <TextField
            label={t("questions.constraint.patternSample")}
            value={sample}
            maxLength={PATTERN_INPUT_LIMIT}
            onChange={setSample}
          />
          {/* Use a polite region for keystroke updates so the operator is not interrupted mid-word. */}
          <p
            aria-live="polite"
            className="text-sm text-(--color-text-muted)"
            data-testid="qcms-pattern-verdict"
          >
            {verdict}
          </p>
        </>
      )}
    </div>
  );
}

function ShortTextPanel(props: PanelProps) {
  return (
    <div className="qcms-constraints">
      <ConstraintNumber
        {...props}
        field="minLength"
        label={t("questions.constraint.minLength")}
        value={props.constraints.minLength}
        step={1}
      />
      <ConstraintNumber
        {...props}
        field="maxLength"
        label={t("questions.constraint.maxLength")}
        value={props.constraints.maxLength}
        step={1}
      />
      <div className="qcms-constraints__wide">
        <PatternField {...props} />
      </div>
    </div>
  );
}

function LongTextPanel(props: PanelProps) {
  return (
    <div className="qcms-constraints">
      <ConstraintNumber
        {...props}
        field="minLength"
        label={t("questions.constraint.minLength")}
        value={props.constraints.minLength}
        step={1}
      />
      <ConstraintNumber
        {...props}
        field="maxLength"
        label={t("questions.constraint.maxLength")}
        value={props.constraints.maxLength}
        step={1}
      />
    </div>
  );
}

/* Small magnitudes reach String() in exponent notation, where the exponent is the count. */
function fractionDigitsOf(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return 0;
  const text = String(value);
  const exponent = /e-(\d+)$/i.exec(text);
  const decimals = text.split(".")[1]?.replace(/e[+-]?\d+$/i, "").length ?? 0;
  return decimals + (exponent === null ? 0 : Number(exponent[1]));
}

/* A bound has to be expressible on the question's own scale, and the field commits what it formats,
   so a narrower format would silently round the author's bound away, whether the author is typing it
   or the saved bound outlives a scale that was later lowered. Intl refuses more than 20 digits. */
export function boundFormat(
  decimalPlaces: number | undefined,
  value?: number,
): Intl.NumberFormatOptions {
  return {
    maximumFractionDigits: Math.min(20, Math.max(3, decimalPlaces ?? 3, fractionDigitsOf(value))),
  };
}

/* Whole numbers and a decimal scale are two spellings of the same thing, and the kernel
   refuses a definition carrying both, so choosing one here clears the other. */
function NumberPanel(props: PanelProps) {
  const { constraints, onChange, isFrozen } = props;
  const min = typeof constraints.min === "number" ? constraints.min : undefined;
  const max = typeof constraints.max === "number" ? constraints.max : undefined;
  return (
    <div className="qcms-constraints">
      <ConstraintNumber
        {...props}
        field="min"
        label={t("questions.constraint.min")}
        value={min}
        formatOptions={boundFormat(constraints.decimalPlaces, min)}
      />
      <ConstraintNumber
        {...props}
        field="max"
        label={t("questions.constraint.max")}
        value={max}
        formatOptions={boundFormat(constraints.decimalPlaces, max)}
      />
      <FieldHelp help={t("questions.constraint.decimalPlacesHint")}>
        <ConstraintNumber
          {...props}
          field="decimalPlaces"
          label={t("questions.constraint.decimalPlaces")}
          value={constraints.decimalPlaces}
          step={1}
          minValue={1}
          maxValue={6}
          patch={(previous, next) => ({
            ...previous,
            decimalPlaces: next,
            ...(next === undefined ? {} : { integer: false }),
          })}
        />
      </FieldHelp>
      <div className="qcms-constraints__wide">
        <Checkbox
          label={t("questions.constraint.integer")}
          isSelected={constraints.integer === true}
          isDisabled={isFrozen}
          onChange={(selected) => {
            onChange((previous) => ({
              ...previous,
              integer: selected,
              ...(selected ? { decimalPlaces: undefined } : {}),
            }));
          }}
        />
      </div>
    </div>
  );
}

const BOUND_MODE_LABELS: Readonly<Record<DateBoundMode, MessageKey>> = {
  none: "questions.constraint.boundModeNone",
  fixed: "questions.constraint.boundModeFixed",
  today: "questions.constraint.boundModeToday",
  offset: "questions.constraint.boundModeOffset",
};

/* A patch rather than a bound: one end's value is a day or a relative object, and a single
   returned shape keeps the two out of one union. */
function boundPatch(
  field: "min" | "max",
  mode: DateBoundMode,
  draft: OffsetDraft,
  fixed: string | null,
): Partial<ConstraintsView> {
  if (mode === "none") return { [field]: undefined };
  if (mode === "fixed") return { [field]: fixed ?? undefined };
  if (mode === "today") return { [field]: { relativeTo: "today" } };
  const offset = offsetFromDraft(draft);
  // An amount the author has cleared or zeroed is no interval, and today itself is a
  // different bound from the one the boxes are showing: leave the stored bound alone
  // until there is a whole number to store, so the two can never disagree.
  if (offset === undefined) return {};
  return { [field]: { relativeTo: "today", offset } };
}

function ResolvedBound({
  bound,
  today,
}: {
  readonly bound: RelativeDateBoundView;
  readonly today: string | undefined;
}) {
  // No day to resolve against draws nothing at all: an unresolved line would have to
  // name a date, and the only honest date is the one the API would judge against.
  const resolved = today === undefined ? undefined : resolveRelativeDateBound(bound, today);
  if (resolved === undefined) return null;
  return (
    <p
      aria-live="polite"
      className="text-sm text-(--color-text-muted)"
      data-testid="qcms-bound-resolved"
    >
      {t("questions.constraint.boundResolves", {
        value: formatDay(resolved, { locale: DEFAULT_LOCALE, timeZone: "UTC" }, resolved),
      })}
    </p>
  );
}

function DateBoundField({
  type,
  field,
  label,
  constraints,
  onChange,
  issues,
  isFrozen,
  today,
}: PanelProps & { readonly field: "min" | "max"; readonly label: string }) {
  const value = constraints[field];
  const [mode, setMode] = useState<DateBoundMode>(dateBoundMode(value));
  const draft = offsetDraftOf(value);
  const fixed = fixedBoundOf(value);
  const relative = relativeBoundOf(value);

  function write(patch: Partial<ConstraintsView>): void {
    onChange((previous) => ({ ...previous, ...patch }));
  }

  const named = (control: MessageKey): string =>
    t("questions.constraint.boundControl", { bound: label, control: t(control) });

  // A bound is one setting over several controls, and an inverted window's refusal names
  // the bound rather than any one of them, so the group carries it in every mode: three
  // of the four modes render no single control that could.
  const groupMessage = fieldError(issues, `constraints.${field}`, type);
  const messageId = `${useId()}-bound-error`;

  return (
    <div
      role="group"
      aria-label={label}
      className="flex flex-col gap-2"
      {...(groupMessage === undefined
        ? {}
        : { "aria-invalid": true, "aria-describedby": messageId })}
    >
      <Select
        label={named("questions.constraint.boundMode")}
        isDisabled={isFrozen}
        value={mode}
        items={DATE_BOUND_MODES.map((one) => ({ label: t(BOUND_MODE_LABELS[one]), value: one }))}
        onChange={(next) => {
          const chosen = next as DateBoundMode;
          setMode(chosen);
          write(boundPatch(field, chosen, draft, fixed));
        }}
      />
      {mode === "fixed" && (
        /* Pass null for an unset controlled date; omitting value makes the field uncontrolled. */
        <DatePicker
          label={named("questions.constraint.boundFixedDate")}
          isDisabled={isFrozen}
          value={fixed}
          onChange={(next) => {
            write({ [field]: next === "" ? undefined : next });
          }}
        />
      )}
      {mode === "offset" && (
        <>
          <NumberField
            label={named("questions.constraint.boundAmount")}
            isDisabled={isFrozen}
            step={1}
            minValue={1}
            maxValue={DATE_OFFSET_CAPS[draft.unit]}
            value={numberOrNaN(draft.magnitude)}
            {...fieldErrorProps(issues, `constraints.${field}.offset.amount`, type)}
            onChange={(next) => {
              write(boundPatch(field, "offset", { ...draft, magnitude: next }, fixed));
            }}
          />
          <Select
            label={named("questions.constraint.boundUnit")}
            isDisabled={isFrozen}
            value={draft.unit}
            items={DATE_OFFSET_UNITS.map((unit) => ({
              label: t(`questions.constraint.boundUnit${UNIT_SUFFIX[unit]}`),
              value: unit,
            }))}
            onChange={(next) => {
              write(boundPatch(field, "offset", { ...draft, unit: next as DateOffsetUnit }, fixed));
            }}
          />
          <Select
            label={named("questions.constraint.boundDirection")}
            isDisabled={isFrozen}
            value={draft.direction}
            items={[
              {
                label: t("questions.constraint.boundDirectionBefore"),
                value: "before",
              },
              { label: t("questions.constraint.boundDirectionAfter"), value: "after" },
            ]}
            onChange={(next) => {
              write(
                boundPatch(
                  field,
                  "offset",
                  { ...draft, direction: next === "before" ? "before" : "after" },
                  fixed,
                ),
              );
            }}
          />
        </>
      )}
      {relative !== undefined && <ResolvedBound bound={relative} today={today} />}
      {groupMessage !== undefined && (
        <p
          className="text-sm text-(--color-danger-fg)"
          data-testid="qcms-bound-error"
          id={messageId}
        >
          {groupMessage}
        </p>
      )}
    </div>
  );
}

const UNIT_SUFFIX: Readonly<Record<DateOffsetUnit, "Days" | "Months" | "Years">> = {
  days: "Days",
  months: "Months",
  years: "Years",
};

function DatePanel(props: PanelProps) {
  return (
    <div className="qcms-constraints">
      <DateBoundField {...props} field="min" label={t("questions.constraint.earliest")} />
      <DateBoundField {...props} field="max" label={t("questions.constraint.latest")} />
      <p className="qcms-constraints__wide text-sm text-(--color-text-muted)">
        {t("questions.constraint.boundHint")}
      </p>
    </div>
  );
}

function MultiChoicePanel(props: PanelProps) {
  return (
    <div className="qcms-constraints">
      <ConstraintNumber
        {...props}
        field="minSelected"
        label={t("questions.constraint.minSelected")}
        value={props.constraints.minSelected}
        step={1}
      />
      <ConstraintNumber
        {...props}
        field="maxSelected"
        label={t("questions.constraint.maxSelected")}
        value={props.constraints.maxSelected}
        step={1}
      />
    </div>
  );
}

const PANELS: Readonly<Record<QuestionType, ((props: PanelProps) => React.JSX.Element) | null>> = {
  shortText: ShortTextPanel,
  longText: LongTextPanel,
  number: NumberPanel,
  date: DatePanel,
  boolean: null,
  singleChoice: null,
  multiChoice: MultiChoicePanel,
};

export function ConstraintsEditor(props: PanelProps) {
  const Panel = PANELS[props.type];
  if (Panel === null) return null;
  return (
    <fieldset className="qcms-fieldset">
      <legend className="qcms-fieldset__legend">{t("questions.editor.constraints")}</legend>
      <Panel {...props} />
    </fieldset>
  );
}
