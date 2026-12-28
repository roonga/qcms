import { formatMessage } from "./messages.ts";

/**
 * The renderer's own chrome: words no stored document carries because they belong to a
 * control rather than to a question. A host passes its catalog's wording (ADR-27), as ICU
 * MessageFormat templates.
 */
export interface RendererMessages {
  /** The single-choice Select's empty option, in both renderings. */
  readonly selectPlaceholder: string;
  /** Visible text of an optional Select's clear button. */
  readonly selectClear: string;
  /** Its accessible name; `{label}` is the question label. */
  readonly selectClearNamed: string;
  /** Asked before removing an instance that holds answers; `{label}` is the instance. */
  readonly repeatRemoveConfirm: string;
  readonly repeatRemoveConfirmAction: string;
  readonly repeatRemoveCancel: string;
  /** A number typed with a comma where the locale's decimal point is a full stop. */
  readonly numberDecimalComma: string;
}

/** The English wording a host that passes no catalog gets. */
export const DEFAULT_RENDERER_MESSAGES: RendererMessages = Object.freeze({
  selectPlaceholder: "Select an option",
  selectClear: "Clear answer",
  selectClearNamed: "Clear answer: {label}",
  repeatRemoveConfirm: "Remove {label} and its answers?",
  repeatRemoveConfirmAction: "Remove",
  repeatRemoveCancel: "Cancel",
  numberDecimalComma: "Use a full stop for the decimal point",
});

/** Fills `{label}`; the template is ICU MessageFormat like the host's own catalog. */
export function withLabel(template: string, label: string): string {
  return formatMessage(template, "en", { label });
}
