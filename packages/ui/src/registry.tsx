import { createRegistry } from "@a2ra/core";
import type { ComponentRegistry } from "@a2ra/core";
import { useMemo, useRef, useState } from "react";
import type { ComponentProps, DOMAttributes, FocusEvent, ReactNode } from "react";
import { FormContext } from "react-aria-components";

import {
  AUTHOR_MESSAGES_PROP,
  AuthorMessagesSchema,
  withAuthorMessages,
} from "./author-messages.ts";
import {
  Checkbox,
  CheckboxGroup,
  CheckboxGroupSchema,
  CheckboxSchema,
} from "./components/a2ui/checkbox/index.ts";
import type { CheckboxGroupNode } from "./components/a2ui/checkbox/index.ts";
import { Consent } from "./consent/Consent.tsx";
import { ConsentSchema } from "./consent/consent.schema.ts";
import type { ConsentNode } from "./consent/consent.schema.ts";
import { DatePicker, DatePickerSchema } from "./components/a2ui/date-picker/index.ts";
import type { DatePickerNode } from "./components/a2ui/date-picker/index.ts";
import { FormSchema } from "./components/a2ui/form/index.ts";
import { Flex, FlexSchema } from "./components/a2ui/layout/index.ts";
import { NumberField, NumberFieldSchema } from "./components/a2ui/number-field/index.ts";
import type { NumberFieldNode } from "./components/a2ui/number-field/index.ts";
import { Radio, RadioGroup, RadioGroupSchema, RadioSchema } from "./components/a2ui/radio/index.ts";
import type { RadioGroupNode } from "./components/a2ui/radio/index.ts";
import { Select, SelectSchema } from "./components/a2ui/select/index.ts";
import type { SelectNode } from "./components/a2ui/select/index.ts";
import { Text, TextSchema } from "./components/a2ui/text/index.ts";
import { TextArea, TextAreaSchema } from "./components/a2ui/text-area/index.ts";
import type { TextAreaNode } from "./components/a2ui/text-area/index.ts";
import { TextField, TextFieldSchema } from "./components/a2ui/text-field/index.ts";
import type { TextFieldNode } from "./components/a2ui/text-field/index.ts";
import { SubmitButton, SubmitButtonSchema } from "./components/submit/index.ts";
import {
  DATE_BOUNDS_PROP,
  DateBoundsSchema,
  dateBoundsOf,
  resolveRelativeDateBound,
} from "./date-bounds.ts";
import type { RelativeDateBound } from "./date-bounds.ts";
import { COMPARISONS_PROP, ComparisonsSchema } from "./comparisons.ts";
import {
  applyExclusiveSelection,
  exclusiveOptionOf,
  withExclusiveOption,
} from "./exclusive-option.ts";
import type { A2UIAnswerValue } from "./field-context.tsx";
import {
  useQcmsField,
  useQcmsLocale,
  useQcmsMessages,
  useQcmsNativeSubmit,
  useQcmsDateBoundsWording,
  useQcmsToday,
} from "./field-context.tsx";
import { FormField } from "./form-field.tsx";
import { Honeypot } from "./honeypot/Honeypot.tsx";
import { HoneypotSchema } from "./honeypot/honeypot.schema.ts";
import { NativeDateField } from "./native-date-field.tsx";
import { withQcmsProps } from "./qcms-props.ts";
import { withLabel } from "./renderer-messages.ts";
import { NativeNumberField } from "./native-number-field.tsx";
import { NativeSelectField } from "./native-select-field.tsx";
import { RepeatCell } from "./repeat/RepeatCell.tsx";
import { RepeatGroup } from "./repeat/RepeatGroup.tsx";
import { RepeatInstance } from "./repeat/RepeatInstance.tsx";
import { RepeatRow } from "./repeat/RepeatRow.tsx";
import { RepeatTable } from "./repeat/RepeatTable.tsx";
import { questionIdOfField } from "./repeat/repeat-node.ts";
import { RepeatGroupSchema, RepeatInstanceSchema } from "./repeat/repeat.schema.ts";
import {
  RepeatCellSchema,
  RepeatRowSchema,
  RepeatTableSchema,
} from "./repeat/repeat-table.schema.ts";
import {
  NATIVE_FIELD_ANSWERED_PREFIX,
  NATIVE_FIELD_ANSWERED_VALUE,
  NATIVE_FIELD_KIND_PREFIX,
  type NativeFieldKind,
} from "./native-submit.ts";
import { toVSafePattern } from "./v-safe-pattern.ts";

/** A2Renderer cannot carry parent-owned values or errors; adapters use context and report clears as undefined. */

function isStringArray(value: A2UIAnswerValue | undefined): value is readonly string[] {
  return Array.isArray(value);
}

/**
 * Absence, never an answer of nothing (ADR-33): an empty text box is the pristine
 * rendering, so the respondent cannot mean the empty value as a value, and posting it
 * would 422 against any constraint while the server kept the old answer.
 */
function absentIfEmptyText(value: string): string | undefined {
  return value === "" ? undefined : value.normalize("NFC");
}

function absentIfNoSelection(values: readonly string[]): readonly string[] | undefined {
  const selected = [...new Set(values)];
  return selected.length > 0 ? selected : undefined;
}

/**
 * Not `undefined`, which react-stately reads as uncontrolled, after which it serves its own last internal value.
 * Not `""` either: it matches no radio, making the group keyboard-unreachable, and is looked up as an invalid
 * option key.
 */
const NO_SELECTION = null;

/**
 * Lets the BFF decode the post without knowing the question (R2). `__qk__` carries the transport kind; `__qa__`
 * marks the question answered, so a marked field arriving empty is the respondent clearing it.
 */
function FieldMarkers({ name, kind }: { readonly name?: string; readonly kind: NativeFieldKind }) {
  const field = useQcmsField(name);
  if (name === undefined) return null;
  return (
    <>
      <input type="hidden" name={`${NATIVE_FIELD_KIND_PREFIX}${name}`} value={kind} />
      {field.value === undefined ? null : (
        <input
          type="hidden"
          name={`${NATIVE_FIELD_ANSWERED_PREFIX}${name}`}
          value={NATIVE_FIELD_ANSWERED_VALUE}
        />
      )}
    </>
  );
}

/**
 * The vendored controls neither forward `onBlur` nor expose a questionId-keyed node, so this supplies both.
 * `display: contents` adds no box and no role; the `id` lets a host target the question for focus. Blur ignores
 * focus moves inside the control.
 */
function FieldBlur({
  name,
  onBlur,
  capture,
  children,
}: {
  readonly name?: string;
  readonly onBlur: (container: HTMLElement) => void;
  /** Capture-phase listeners, which run before the control's own handlers. */
  readonly capture?: CaptureHandlers;
  readonly children: ReactNode;
}) {
  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      onBlur(event.currentTarget);
    }
  };
  return (
    <div
      style={{ display: "contents" }}
      id={name}
      data-qcms-field={name}
      data-qcms-question-id={name === undefined ? undefined : questionIdOfField(name)}
      onBlur={handleBlur}
      {...capture}
    >
      {children}
    </div>
  );
}

/** Key controls by question name: index reconciliation can retain a previous radio group's unreachable focus key. */

type TextFieldProps = NonNullable<TextFieldNode["props"]>;
function TextFieldField(props: Readonly<TextFieldProps>) {
  const field = useQcmsField(props.name);
  const native = useQcmsNativeSubmit();
  const modeProps: Partial<ComponentProps<typeof TextField>> = native
    ? { defaultValue: typeof field.value === "string" ? field.value : undefined }
    : {
        // Not `undefined`, which takes react-aria's uncontrolled path and redisplays
        // the cleared text.
        value: typeof field.value === "string" ? field.value : "",
        onChange: (v: string) => field.setValue(absentIfEmptyText(v)),
      };
  return (
    <FieldBlur name={props.name} onBlur={field.blur}>
      <TextField
        key={props.name}
        {...props}
        // Browsers compile `pattern` with the `v` flag, which rejects class-literal
        // spellings the authored `u` flag accepts. The API is the authority (R2), so an
        // unnormalizable pattern is dropped rather than rendered and logged as invalid.
        pattern={toVSafePattern(props.pattern)}
        {...modeProps}
        isInvalid={field.error != null}
        errorMessage={field.error}
      />
      {native ? <FieldMarkers name={props.name} kind="string" /> : null}
    </FieldBlur>
  );
}

type TextAreaProps = NonNullable<TextAreaNode["props"]>;
function TextAreaField(props: Readonly<TextAreaProps>) {
  const field = useQcmsField(props.name);
  const native = useQcmsNativeSubmit();
  const modeProps: Partial<ComponentProps<typeof TextArea>> = native
    ? { defaultValue: typeof field.value === "string" ? field.value : undefined }
    : {
        value: typeof field.value === "string" ? field.value : "",
        onChange: (v: string) => field.setValue(absentIfEmptyText(v)),
      };
  return (
    <FieldBlur name={props.name} onBlur={field.blur}>
      <TextArea
        key={props.name}
        {...props}
        {...modeProps}
        isInvalid={field.error != null}
        errorMessage={field.error}
      />
      {native ? <FieldMarkers name={props.name} kind="string" /> : null}
    </FieldBlur>
  );
}

type NumberFieldProps = NonNullable<NumberFieldNode["props"]>;

/**
 * The decimal places a finite step spells, in either notation: `0.01` and `1e-2` both give 2.
 * Capped at the 20 `Intl.NumberFormat` accepts, since a document could carry any step.
 */
function decimalPlacesOfStep(step: number): number {
  const [mantissa = "", exponent = "0"] = String(step).split("e");
  const written = (mantissa.split(".")[1] ?? "").length;
  return Math.min(20, Math.max(0, written - Number(exponent)));
}

/**
 * react-aria reads the format, not `step`, so its default admits three fraction digits whatever the
 * question allows. An integer question states none, which also keeps `inputMode` the same either
 * side of hydration, and a scaled one states its own scale as a maximum rather than a minimum, so a
 * value shows as typed rather than padded.
 */
export function numberFieldFormat(step: number | undefined): Intl.NumberFormatOptions | undefined {
  if (step === undefined || !Number.isFinite(step)) return undefined;
  return { maximumFractionDigits: decimalPlacesOfStep(step) };
}

type CaptureHandlers = Pick<
  DOMAttributes<HTMLDivElement>,
  "onFocusCapture" | "onInputCapture" | "onPasteCapture" | "onBlurCapture" | "onKeyDownCapture"
>;

const GROUPED_DECIMAL = /^[-+]?\d{1,3}(,\d{3})+\.\d*$/;
const SHORT_GROUP = /,(?!\d{3})/;

/**
 * Whether react-aria could read a comma in `text` as something other than what the respondent meant. Commas before
 * a full stop group thousands. A comma the respondent inserted is otherwise refused, and a displayed separator is
 * refused once fewer than three digits follow it, since 1,5 left from 1,234 reads as a decimal comma.
 */
function commaIsAmbiguous(text: string, atFocus: string, insertedComma: boolean): boolean {
  const value = text.trim();
  if (!value.includes(",") || value === atFocus.trim()) return false;
  if (GROUPED_DECIMAL.test(value)) return false;
  return insertedComma || SHORT_GROUP.test(value);
}

/** The text an edit put in, found by trimming what the old and new values share at each end. */
function insertedText(before: string, after: string): string {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let end = 0;
  while (
    end < before.length - start &&
    end < after.length - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  ) {
    end++;
  }
  return after.slice(start, after.length - end);
}

function decimalSeparatorOf(locale: string): string {
  const parts = new Intl.NumberFormat(locale).formatToParts(1.5);
  return parts.find((part) => part.type === "decimal")?.value ?? ".";
}

/**
 * Where the decimal point is a full stop, react-aria reads 12,5 as 125, so an edited value holding a comma is refused
 * unless the commas group whole thousands: before a full stop, or in a field that was already showing grouping.
 * Runs before react-aria commits.
 */
function useCommaRefusal(): {
  readonly refused: boolean;
  readonly capture: CaptureHandlers;
  readonly blocksCommit: () => boolean;
} {
  const locale = useQcmsLocale();
  const refuses = useMemo(() => decimalSeparatorOf(locale) !== ",", [locale]);
  const [refused, setRefused] = useState(false);
  const atFocus = useRef("");
  const previous = useRef("");
  const insertedComma = useRef(false);
  const pending = useRef(false);
  const check = (target: EventTarget): void => {
    if (!refuses || !(target instanceof HTMLInputElement)) return;
    const blocked = commaIsAmbiguous(target.value, atFocus.current, insertedComma.current);
    pending.current = blocked;
    setRefused(blocked);
  };
  const capture: CaptureHandlers = {
    onFocusCapture: (event) => {
      if (!(event.target instanceof HTMLInputElement)) return;
      atFocus.current = event.target.value;
      previous.current = event.target.value;
      insertedComma.current = false;
      pending.current = false;
    },
    onInputCapture: (event) => {
      if (!(event.target instanceof HTMLInputElement)) return;
      const next = event.target.value;
      if (insertedText(previous.current, next).includes(",")) insertedComma.current = true;
      previous.current = next;
    },
    onPasteCapture: (event) => {
      // react-aria commits a paste over the whole value at once, before any blur; leave it a plain edit instead.
      const input = event.target;
      if (!refuses || !(input instanceof HTMLInputElement)) return;
      const whole = (input.selectionEnd ?? -1) - (input.selectionStart ?? 0) === input.value.length;
      if (whole && event.clipboardData.getData("text/plain").includes(",")) event.stopPropagation();
    },
    onBlurCapture: (event) => {
      check(event.target);
    },
    onKeyDownCapture: (event) => {
      if (event.key === "Enter") check(event.target);
    },
  };
  const blocksCommit = (): boolean => {
    const blocked = pending.current;
    pending.current = false;
    return blocked;
  };
  return { refused, capture, blocksCommit };
}

/**
 * The vendored NumberField splits one question across an unnamed visible text input and
 * a JavaScript-synced hidden input carrying the form value, so with scripting off
 * keystrokes are never serialized.
 */
function NumberFieldField(props: Readonly<NumberFieldProps>) {
  const field = useQcmsField(props.name);
  const native = useQcmsNativeSubmit();

  if (native) {
    return (
      <FieldBlur name={props.name} onBlur={field.blur}>
        <NativeNumberField
          name={props.name}
          label={props.label}
          description={props.description}
          isRequired={props.isRequired}
          isDisabled={props.isDisabled}
          isReadOnly={props.isReadOnly}
          minValue={props.minValue}
          maxValue={props.maxValue}
          step={props.step}
          defaultValue={typeof field.value === "number" ? field.value : undefined}
          isInvalid={field.error != null}
          errorMessage={field.error}
        />
        <FieldMarkers name={props.name} kind="number" />
      </FieldBlur>
    );
  }

  return <HydratedNumberField {...props} />;
}

function HydratedNumberField(props: Readonly<NumberFieldProps>) {
  const field = useQcmsField(props.name);
  const messages = useQcmsMessages();
  const comma = useCommaRefusal();
  const modeProps: Partial<ComponentProps<typeof NumberField>> = {
    value: typeof field.value === "number" ? field.value : Number.NaN,
    onChange: (n: number) => {
      if (comma.blocksCommit()) return;
      field.setValue(Number.isNaN(n) ? undefined : n);
    },
  };
  const error = comma.refused ? messages.numberDecimalComma : field.error;
  return (
    <FieldBlur name={props.name} onBlur={field.blur} capture={comma.capture}>
      <NumberField
        key={props.name}
        {...props}
        {...modeProps}
        formatOptions={numberFieldFormat(props.step)}
        isInvalid={error != null}
        errorMessage={error}
      />
    </FieldBlur>
  );
}

/**
 * A DOM read of react-aria's styling hooks is the only signal: `onChange` fires when a date becomes complete or
 * every segment is cleared, never in between. No segments at all reports complete, so absence of evidence never
 * manufactures a retraction.
 */
function dateInputIsComplete(container: HTMLElement): boolean {
  const segments = Array.from(container.querySelectorAll<HTMLElement>("[data-type]"));
  return segments.every(
    (segment) => segment.dataset["type"] === "literal" || !segment.hasAttribute("data-placeholder"),
  );
}

type DatePickerProps = NonNullable<DatePickerNode["props"]>;

/**
 * The stored literal bounds, with a relative bound resolved from the SERVER's day
 * (ADR-45). With no day served a relative bound draws nothing rather than falling back
 * on the browser clock, the one clock the respondent could set.
 */
function resolvedBounds(
  props: Readonly<DatePickerProps>,
  today: string | undefined,
): { minValue?: string; maxValue?: string } {
  const relative = dateBoundsOf(props);
  const resolve = (bound: RelativeDateBound | undefined): string | undefined =>
    bound === undefined || today === undefined ? undefined : resolveRelativeDateBound(bound, today);
  const minValue = resolve(relative?.min) ?? props.minValue;
  const maxValue = resolve(relative?.max) ?? props.maxValue;
  return {
    ...(minValue === undefined ? {} : { minValue }),
    ...(maxValue === undefined ? {} : { maxValue }),
  };
}

/**
 * The vendored DatePicker is JS-driven segments plus a `hidden required` input the browser cannot focus, so a
 * required date made the browser refuse the whole step's submit.
 */
function DatePickerField(props: Readonly<DatePickerProps>) {
  const field = useQcmsField(props.name);
  const native = useQcmsNativeSubmit();
  const today = useQcmsToday();
  const bounds = resolvedBounds(props, today);
  const describe = useQcmsDateBoundsWording();
  const relative = today === undefined ? dateBoundsOf(props) : undefined;
  const asWritten = relative === undefined ? undefined : describe?.(relative);
  const description =
    asWritten === undefined
      ? props.description
      : [props.description, asWritten]
          .filter((part) => part !== undefined && part !== "")
          .join(" ");
  // Remount only after an observed clear; uncontrolled react-aria state would otherwise redisplay the old date.
  const [clearedGeneration, setClearedGeneration] = useState(0);

  /** The ADR-31 commit moment, where the clear `onChange` cannot report is observed. */
  const commit = (container: HTMLElement): void => {
    if (typeof field.value === "string" && !dateInputIsComplete(container)) {
      setClearedGeneration((generation) => generation + 1);
      // The value change is the commit; `blur` is deliberately not also fired, so a host
      // that posts on blur cannot re-post the stale value behind it.
      field.setValue(undefined);
      return;
    }
    field.blur();
  };

  if (native) {
    return (
      <FieldBlur name={props.name} onBlur={field.blur}>
        <NativeDateField
          name={props.name}
          label={props.label}
          description={description}
          isRequired={props.isRequired}
          isDisabled={props.isDisabled}
          isReadOnly={props.isReadOnly}
          minValue={bounds.minValue}
          maxValue={bounds.maxValue}
          defaultValue={typeof field.value === "string" ? field.value : undefined}
          isInvalid={field.error != null}
          errorMessage={field.error}
        />
        <FieldMarkers name={props.name} kind="date" />
      </FieldBlur>
    );
  }

  const modeProps: Partial<ComponentProps<typeof DatePicker>> = {
    // `NO_SELECTION` when unanswered, so the date stays controlled like every other
    // adapter here, and a stored value `parseDate` cannot parse renders unselected
    // rather than throwing during render.
    value: typeof field.value === "string" ? field.value : NO_SELECTION,
    onChange: (s: string) => field.setValue(s === "" ? undefined : s),
  };
  return (
    <FieldBlur name={props.name} onBlur={commit}>
      <DatePicker
        key={`${props.name}:${clearedGeneration}`}
        {...props}
        {...bounds}
        {...(description === undefined ? {} : { description })}
        {...modeProps}
        isInvalid={field.error != null}
        errorMessage={field.error}
      />
    </FieldBlur>
  );
}

type RadioGroupProps = NonNullable<RadioGroupNode["props"]> & { readonly children?: ReactNode };
function RadioGroupField(props: RadioGroupProps) {
  const field = useQcmsField(props.name);
  const native = useQcmsNativeSubmit();
  // The answer shape selects a boolean or an option id. Native undefined must not seed vendored form state.
  // Selected radios have no clear gesture; only session erasure unanswers them.
  let controlValue: string | undefined;
  if (field.value === undefined) {
    controlValue = undefined;
  } else if (typeof field.value === "boolean") {
    controlValue = field.value ? "true" : "false";
  } else {
    controlValue = String(field.value);
  }
  const emitChange = (v: string): void => {
    if (v === "true") {
      field.setValue(true);
    } else if (v === "false") {
      field.setValue(false);
    } else {
      field.setValue(v);
    }
  };
  const modeProps: Partial<ComponentProps<typeof RadioGroup>> = native
    ? { defaultValue: controlValue }
    : { value: controlValue ?? NO_SELECTION, onChange: emitChange };
  const group = (
    <RadioGroup
      key={props.name}
      {...props}
      {...modeProps}
      isInvalid={field.error != null}
      errorMessage={field.error}
    />
  );
  return (
    <FieldBlur name={props.name} onBlur={field.blur}>
      {native ? (
        group
      ) : (
        <FormContext.Provider value={ARIA_VALIDATION}>{group}</FormContext.Provider>
      )}
      {native ? <FieldMarkers name={props.name} kind="radio" /> : null}
    </FieldBlur>
  );
}

type CheckboxGroupProps = NonNullable<CheckboxGroupNode["props"]> & {
  readonly children?: ReactNode;
};

/**
 * Native `required` marks a group invalid before any attempt. Hydrated groups and every checkbox group use the
 * ARIA encoding instead, since HTML has no "at least one of these"; the no-JS radio group keeps `required`.
 * `validationBehavior` resolves per control from `props ?? FormContext`, so a context scopes it to one subtree.
 */
const ARIA_VALIDATION = { validationBehavior: "aria" } as const;

function CheckboxGroupField(props: CheckboxGroupProps) {
  const field = useQcmsField(props.name);
  const native = useQcmsNativeSubmit();
  const selected = isStringArray(field.value) ? [...field.value] : [];
  // Without scripting there is no change to intercept, so the server's refusal is the
  // whole of the rule there (ADR-46).
  const exclusiveOptionId = exclusiveOptionOf(props)?.optionId;
  const modeProps: Partial<ComponentProps<typeof CheckboxGroup>> = native
    ? { defaultValue: isStringArray(field.value) ? [...field.value] : undefined }
    : {
        value: selected,
        onChange: (values: string[]) =>
          field.setValue(
            absentIfNoSelection([...applyExclusiveSelection(selected, values, exclusiveOptionId)]),
          ),
      };
  const group = (
    <CheckboxGroup
      key={props.name}
      {...props}
      {...modeProps}
      isInvalid={field.error != null}
      errorMessage={field.error}
    />
  );
  return (
    <FieldBlur name={props.name} onBlur={field.blur}>
      <FormContext.Provider value={ARIA_VALIDATION}>{group}</FormContext.Provider>
      {native ? <FieldMarkers name={props.name} kind="multi" /> : null}
    </FieldBlur>
  );
}

type ConsentProps = NonNullable<ConsentNode["props"]>;

/**
 * ARIA validation rather than native, so an unticked required box still submits: the
 * server is the authority, and a browser that refused the submit would leave a
 * respondent who has agreed and then unticks unable to post the retraction (ADR-33).
 */
function ConsentField(props: Readonly<ConsentProps>) {
  const field = useQcmsField(props.name);
  const native = useQcmsNativeSubmit();
  return (
    <FieldBlur name={props.name} onBlur={field.blur}>
      <FormContext.Provider value={ARIA_VALIDATION}>
        <Consent key={props.name} {...props} />
      </FormContext.Provider>
      {native ? <FieldMarkers name={props.name} kind="consent" /> : null}
    </FieldBlur>
  );
}

type SelectProps = NonNullable<SelectNode["props"]>;

/**
 * The vendored Select renders a real `<select>` inside a clipped `aria-hidden` container behind a trigger only
 * JavaScript opens, so the question is neither visible nor operable and a required one made the browser abandon
 * the submission.
 */
function SelectField(props: Readonly<SelectProps>) {
  const field = useQcmsField(props.name);
  const native = useQcmsNativeSubmit();
  const messages = useQcmsMessages();
  const placeholder = props.placeholder ?? messages.selectPlaceholder;

  if (native) {
    return (
      <FieldBlur name={props.name} onBlur={field.blur}>
        <NativeSelectField
          name={props.name}
          label={props.label}
          description={props.description}
          isRequired={props.isRequired}
          isDisabled={props.isDisabled}
          items={props.items}
          placeholder={placeholder}
          disabledKeys={props.disabledKeys}
          defaultValue={typeof field.value === "string" ? field.value : undefined}
          isInvalid={field.error != null}
          errorMessage={field.error}
        />
        <FieldMarkers name={props.name} kind="string" />
      </FieldBlur>
    );
  }

  const modeProps: Partial<ComponentProps<typeof Select>> = {
    // "" is not a valid option key and breaks RAC's selection manager.
    value: typeof field.value === "string" ? field.value : NO_SELECTION,
    onChange: (v: string | null) => field.setValue(v === null || v === "" ? undefined : v),
  };
  // The vendored Select cannot deselect, so the clear is a sibling. Optional only: a required
  // select returned to its placeholder is refused by the browser on the no-JS path too.
  const clearable =
    typeof field.value === "string" && props.isRequired !== true && props.isDisabled !== true;
  return (
    <FieldBlur name={props.name} onBlur={field.blur}>
      <Select
        key={props.name}
        {...props}
        {...modeProps}
        placeholder={placeholder}
        isInvalid={field.error != null}
        errorMessage={field.error}
      />
      {clearable ? (
        <button
          type="button"
          className="qcms-select__clear"
          data-qcms-select-clear=""
          aria-label={
            props.label === undefined
              ? messages.selectClear
              : withLabel(messages.selectClearNamed, props.label)
          }
          onClick={(event) => {
            // The clear button leaves with the answer, so focus goes where the placeholder
            // now reads out the cleared state.
            const trigger =
              event.currentTarget.parentElement?.querySelector<HTMLElement>(
                "button[aria-haspopup]",
              );
            field.setValue(undefined);
            trigger?.focus();
          }}
        >
          {messages.selectClear}
        </button>
      ) : null}
    </FieldBlur>
  );
}

/**
 * Never `defaultRegistry` (ADR-22), so the surface stays small and auditable. The
 * question controls are wrapped in `withAuthorMessages` because the vendored props
 * objects are `.strict()`; the choice leaves and structural nodes never carry messages.
 * The three types a comparison can read also admit `comparisons` (ADR-47).
 */
function buildV1Registry(): ComponentRegistry {
  return createRegistry(
    {
      Form: { component: FormField, schema: FormSchema },
      Flex: { component: Flex, schema: FlexSchema },
      Text: { component: Text, schema: TextSchema },
      TextField: {
        component: TextFieldField,
        schema: withQcmsProps(TextFieldSchema, {
          [AUTHOR_MESSAGES_PROP]: AuthorMessagesSchema,
          [COMPARISONS_PROP]: ComparisonsSchema,
        }),
      },
      TextArea: { component: TextAreaField, schema: withAuthorMessages(TextAreaSchema) },
      NumberField: {
        component: NumberFieldField,
        schema: withQcmsProps(NumberFieldSchema, {
          [AUTHOR_MESSAGES_PROP]: AuthorMessagesSchema,
          [COMPARISONS_PROP]: ComparisonsSchema,
        }),
      },
      DatePicker: {
        component: DatePickerField,
        schema: withQcmsProps(DatePickerSchema, {
          [AUTHOR_MESSAGES_PROP]: AuthorMessagesSchema,
          [DATE_BOUNDS_PROP]: DateBoundsSchema,
          [COMPARISONS_PROP]: ComparisonsSchema,
        }),
      },
      RadioGroup: { component: RadioGroupField, schema: withAuthorMessages(RadioGroupSchema) },
      Radio: { component: Radio, schema: RadioSchema },
      CheckboxGroup: {
        component: CheckboxGroupField,
        schema: withExclusiveOption(withAuthorMessages(CheckboxGroupSchema)),
      },
      Checkbox: { component: Checkbox, schema: CheckboxSchema },
      // QCMS-owned: no vendored control carries a group name, a description and one
      // checkbox label at once, and the vendored props are `.strict()` (ADR-22, ADR-36).
      Consent: { component: ConsentField, schema: withAuthorMessages(ConsentSchema) },
      Select: { component: SelectField, schema: withAuthorMessages(SelectSchema) },
      Honeypot: { component: Honeypot, schema: HoneypotSchema },
      // `RepeatInstance` exists only after expansion clones the template, so stored bytes never carry one. Both are
      // qcms-owned because nothing upstream describes a container cloned per instance and the vendored props are
      // `.strict()` (ADR-22).
      RepeatGroup: { component: RepeatGroup, schema: RepeatGroupSchema },
      RepeatInstance: { component: RepeatInstance, schema: RepeatInstanceSchema },
      // A native `<table>` has a fixed element nesting and the a2ra renderer adds no wrapper, so each cell element
      // needs a node. Not the vendored `Table`: it renders `role="grid"` and manages focus with script, which ADR-43
      // refuses.
      RepeatTable: { component: RepeatTable, schema: RepeatTableSchema },
      RepeatRow: { component: RepeatRow, schema: RepeatRowSchema },
      RepeatCell: { component: RepeatCell, schema: RepeatCellSchema },
      SubmitButton: { component: SubmitButton, schema: SubmitButtonSchema },
    },
    { strict: true },
  );
}

const V1_REGISTRY = buildV1Registry();

/**
 * Every published A2UI spec version must keep rendering (ADR-18), so a future breaking
 * version branches here rather than migrating stored snapshots.
 */
export function registryForSpecVersion(specVersion?: string): ComponentRegistry {
  // eslint-disable-next-line sonarjs/void-use -- discards an as-yet-unused parameter; the ADR-18 spec-version dispatch seam
  void specVersion;
  return V1_REGISTRY;
}
