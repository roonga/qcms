export { A2UIStepRenderer } from "./A2UIStepRenderer.tsx";
export type { A2UIStepDocument, A2UIStepRendererProps } from "./A2UIStepRenderer.tsx";

export {
  NATIVE_FIELD_ANSWERED_PREFIX,
  NATIVE_FIELD_ANSWERED_VALUE,
  NATIVE_FIELD_KIND_PREFIX,
  SUBMIT_NODE_TYPE,
  withNativeSubmit,
} from "./native-submit.ts";
export type { NativeFieldKind, NativeFormAction, NativeSubmitOptions } from "./native-submit.ts";

export { withDemotedHeadings } from "./heading-demotion.ts";

export { DEFAULT_RENDERER_MESSAGES } from "./renderer-messages.ts";
export type { RendererMessages } from "./renderer-messages.ts";

export {
  QcmsFieldContext,
  useQcmsField,
  useQcmsFormAction,
  useQcmsLocale,
  useQcmsToday,
  useQcmsValues,
} from "./field-context.tsx";
export type {
  A2UIAnswerValue,
  A2UIErrors,
  A2UIValues,
  QcmsField,
  QcmsFieldContextValue,
} from "./field-context.tsx";

export { registryForSpecVersion } from "./registry.tsx";

export {
  AUTHOR_MESSAGES_PROP,
  AuthorMessagesSchema,
  authorMessagesOf,
  withAuthorMessages,
} from "./author-messages.ts";
export type { AuthorMessages } from "./author-messages.ts";

export {
  DATE_BOUNDS_PROP,
  DateBoundsSchema,
  dateBoundsOf,
  resolveRelativeDateBound,
  withDateBounds,
} from "./date-bounds.ts";
export type { DateBounds, RelativeDateBound } from "./date-bounds.ts";

export {
  COMPARISONS_PROP,
  COMPARISON_OPERATORS,
  ComparisonsSchema,
  CompiledComparisonSchema,
  comparisonFieldErrors,
  comparisonsOf,
  readingOperator,
} from "./comparisons.ts";
export type { ComparisonFailure, ComparisonOperator, CompiledComparison } from "./comparisons.ts";

export { qcmsPropOf, withQcmsProps } from "./qcms-props.ts";
export type { QcmsPropSchemas } from "./qcms-props.ts";

export {
  EXCLUSIVE_OPTION_PROP,
  ExclusiveOptionSchema,
  applyExclusiveSelection,
  exclusiveOptionOf,
  withExclusiveOption,
} from "./exclusive-option.ts";
export type { ExclusiveOption } from "./exclusive-option.ts";

export { documentForVisible } from "./visible.ts";

export {
  answerRejectionMessage,
  authorMessageFor,
  codedRejectionOf,
  consentQuestions,
  DEFAULT_ANSWER_MESSAGES,
  errorSummaryEntries,
  firstAnswerRejection,
  optionLabelIn,
  refusedAnswerMessage,
  instanceLabels,
  messagesOf,
  missingOnStep,
  missingRequiredEntries,
  orderedEntries,
  questionLabels,
  questionMessages,
  questionPositions,
  refusalsOnStep,
  requiredFieldErrors,
  stepSummaryEntries,
} from "./step-errors.ts";
export type {
  AnswerMessages,
  AnswerRejection,
  CodedRejection,
  ErrorSummaryEntry,
  ErrorSummaryText,
} from "./step-errors.ts";

/** Public so an authoring surface can offer the rewrite rather than repair it per render. */
export { compilesUnderV, toVSafePattern } from "./v-safe-pattern.ts";

export { HoneypotSchema } from "./honeypot/honeypot.schema.ts";
export type { HoneypotNode } from "./honeypot/honeypot.schema.ts";

export { CONSENT_NODE_TYPE, CONSENT_TRUE_VALUE, Consent, ConsentSchema } from "./consent/index.ts";
export type { ConsentNode } from "./consent/index.ts";

/**
 * The node vocabulary is also published on the React-free `./repeat-node` subpath,
 * because a Server Component decoding `__qop` must not pull a client component in
 * through a transitive import.
 */
export {
  QcmsRepeatContext,
  RepeatCell,
  RepeatCellSchema,
  RepeatGroup,
  RepeatGroupSchema,
  RepeatInstance,
  RepeatInstanceSchema,
  RepeatRow,
  RepeatRowSchema,
  RepeatTable,
  RepeatTableSchema,
  expandRepeatGroups,
  hasRepeatGroup,
  repeatTableNode,
  useQcmsRepeat,
} from "./repeat/index.ts";
export type {
  QcmsRepeatContextValue,
  RepeatCellNode,
  RepeatColumn,
  RepeatExpansion,
  RepeatGroupNode,
  RepeatInstanceNode,
  RepeatRowNode,
  RepeatTableInput,
  RepeatTableNode,
} from "./repeat/index.ts";
export {
  addButtonId,
  INSTANCE_NAME_SEPARATOR,
  INSTANCE_ORDINAL_PLACEHOLDER,
  REMOVE_LABEL_PLACEHOLDER,
  REPEAT_GROUP_NODE_TYPE,
  REPEAT_INSTANCE_NODE_TYPE,
  ROSTER_OPS,
  ROSTER_OP_FIELD,
  instanceHoldsAnswers,
  instanceLabelFor,
  parseRosterOpValue,
  qualifiedFieldName,
  removeButtonId,
  removeCancelId,
  removeLabelFor,
  rosterOpValue,
} from "./repeat/repeat-node.ts";
export type { RemoveStage, RosterOp, RosterOpRequest } from "./repeat/repeat-node.ts";
/**
 * `REPEAT_ROW_NODE_TYPE` is public because a table-presented group carries an
 * instance's label on its row rather than on an instance card.
 */
export {
  REPEAT_CELL_NODE_TYPE,
  REPEAT_ROW_NODE_TYPE,
  REPEAT_TABLE_LEXICON,
  REPEAT_TABLE_NODE_TYPE,
  actionColumnLabel,
  cellLabelFor,
  instanceNoun,
  totalLabelFor,
} from "./repeat/index.ts";
