"use client";

import { compilesUnderV, resolveRelativeDateBound, toVSafePattern } from "@roonga/qcms-ui";
import { useState } from "react";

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
import { fieldErrorProps, optionalProp } from "@/lib/questions/errors";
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
  readonly constraints: ConstraintsView;
  readonly onChange: (constraints: ConstraintsView) => void;
  readonly issues: ReadonlyMap<string, DefinitionIssue[]>;
  readonly isFrozen: boolean;
  readonly onApplyFormat?: ((name: FormatPatternName) => void) | undefined;
  // The server's day. Absent before a question is saved, when no response has carried one.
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
  field,
  label,
  value,
  constraints,
  onChange,
  issues,
  isFrozen,
  step,
}: PanelProps & {
  readonly field: keyof ConstraintsView;
  readonly label: string;
  readonly value: number | undefined;
  readonly step?: number;
}) {
  return (
    <NumberField
      label={label}
      isDisabled={isFrozen}
      value={numberOrNaN(value)}
      {...optionalProp("step", step)}
      {...fieldErrorProps(issues, `constraints.${field}`)}
      onChange={(next) => {
        onChange({ ...constraints, [field]: numberOrUndefined(next) });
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

function NumberPanel(props: PanelProps) {
  const { constraints, onChange, isFrozen } = props;
  return (
    <div className="qcms-constraints">
      <ConstraintNumber
        {...props}
        field="min"
        label={t("questions.constraint.min")}
        value={typeof constraints.min === "number" ? constraints.min : undefined}
      />
      <ConstraintNumber
        {...props}
        field="max"
        label={t("questions.constraint.max")}
        value={typeof constraints.max === "number" ? constraints.max : undefined}
      />
      <div className="qcms-constraints__wide">
        <Checkbox
          label={t("questions.constraint.integer")}
          isSelected={constraints.integer === true}
          isDisabled={isFrozen}
          onChange={(selected) => {
            onChange({ ...constraints, integer: selected });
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
  return {
    [field]: offset === undefined ? { relativeTo: "today" } : { relativeTo: "today", offset },
  };
}

/* The resolved day is the server's, passed in: resolving a bound on the browser's clock would show the
   author a date the API never judged against. */
function ResolvedBound({
  bound,
  today,
}: {
  readonly bound: RelativeDateBoundView;
  readonly today: string | undefined;
}) {
  if (today === undefined) return null;
  const resolved = resolveRelativeDateBound(bound, today);
  return (
    <p
      aria-live="polite"
      className="text-sm text-(--color-text-muted)"
      data-testid="qcms-bound-resolved"
    >
      {resolved === undefined
        ? t("questions.constraint.boundResolvesPending")
        : t("questions.constraint.boundResolves", {
            value: formatDay(resolved, { locale: DEFAULT_LOCALE, timeZone: "UTC" }, resolved),
          })}
    </p>
  );
}

function DateBoundField({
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
    onChange({ ...constraints, ...patch });
  }

  return (
    <div className="flex flex-col gap-2">
      <Select
        label={`${label}: ${t("questions.constraint.boundMode")}`}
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
          label={label}
          isDisabled={isFrozen}
          value={fixed}
          {...fieldErrorProps(issues, `constraints.${field}`)}
          onChange={(next) => {
            write({ [field]: next === "" ? undefined : next });
          }}
        />
      )}
      {mode === "offset" && (
        <>
          <NumberField
            label={t("questions.constraint.boundAmount")}
            isDisabled={isFrozen}
            step={1}
            minValue={1}
            maxValue={DATE_OFFSET_CAPS[draft.unit]}
            value={numberOrNaN(draft.magnitude)}
            {...fieldErrorProps(issues, `constraints.${field}.offset.amount`)}
            onChange={(next) => {
              write(boundPatch(field, "offset", { ...draft, magnitude: next }, fixed));
            }}
          />
          <Select
            label={t("questions.constraint.boundUnit")}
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
            label={t("questions.constraint.boundDirection")}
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
