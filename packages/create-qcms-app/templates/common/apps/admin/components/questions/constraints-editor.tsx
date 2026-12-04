"use client";

import { compilesUnderV, toVSafePattern } from "@roonga/qcms-ui";
import { useState } from "react";

import { FieldHelp } from "@/components/help-tip";
import { Button, Checkbox, DatePicker, NumberField, Select, TextField } from "@/components/kit";
import { t } from "@/lib/i18n/en";
import { PATTERN_INPUT_LIMIT } from "@/lib/questions/definition";
import { fieldErrorProps, optionalProp } from "@/lib/questions/errors";
import {
  FORMAT_PATTERNS,
  formatPatternNamed,
  type FormatPatternName,
} from "@/lib/questions/format-patterns";
import type { ConstraintsView, DefinitionIssue, QuestionType } from "@/lib/questions/types";

interface PanelProps {
  readonly constraints: ConstraintsView;
  readonly onChange: (constraints: ConstraintsView) => void;
  readonly issues: ReadonlyMap<string, DefinitionIssue[]>;
  readonly isFrozen: boolean;
  readonly onApplyFormat?: ((name: FormatPatternName) => void) | undefined;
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
  field,
  label,
  value,
  constraints,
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
  readonly patch?: (next: number | undefined) => ConstraintsView;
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
      {...fieldErrorProps(issues, `constraints.${field}`)}
      onChange={(next) => {
        const value = numberOrUndefined(next);
        onChange(patch === undefined ? { ...constraints, [field]: value } : patch(value));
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
            onChange({ ...constraints, pattern: next === "" ? undefined : next });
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
          patch={(next) => ({
            ...constraints,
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
            onChange({
              ...constraints,
              integer: selected,
              ...(selected ? { decimalPlaces: undefined } : {}),
            });
          }}
        />
      </div>
    </div>
  );
}

function DatePanel({ constraints, onChange, issues, isFrozen }: PanelProps) {
  return (
    <div className="qcms-constraints">
      {/* Pass null for an unset controlled date; omitting value makes the field uncontrolled. */}
      <DatePicker
        label={t("questions.constraint.earliest")}
        isDisabled={isFrozen}
        value={typeof constraints.min === "string" ? constraints.min : null}
        {...fieldErrorProps(issues, "constraints.min")}
        onChange={(next) => {
          onChange({ ...constraints, min: next === "" ? undefined : next });
        }}
      />
      <DatePicker
        label={t("questions.constraint.latest")}
        isDisabled={isFrozen}
        value={typeof constraints.max === "string" ? constraints.max : null}
        {...fieldErrorProps(issues, "constraints.max")}
        onChange={(next) => {
          onChange({ ...constraints, max: next === "" ? undefined : next });
        }}
      />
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

export function ConstraintsEditor({
  type,
  ...props
}: PanelProps & { readonly type: QuestionType }) {
  const Panel = PANELS[type];
  if (Panel === null) return null;
  return (
    <fieldset className="qcms-fieldset">
      <legend className="qcms-fieldset__legend">{t("questions.editor.constraints")}</legend>
      <Panel {...props} />
    </fieldset>
  );
}
