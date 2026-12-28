/**
 * The `@roonga/qcms-core` public surface: pure functions over immutable data,
 * with no I/O beyond WebCrypto and no dependency beyond zod (R3).
 */

export { QcmsError, ok, err, qcmsError, type Result } from "./errors.js";

export {
  QuestionId,
  FormId,
  StepId,
  OptionId,
  RuleId,
  ComparisonId,
  SessionId,
  LinkId,
  GroupId,
  InstanceId,
  InstanceAnswerKey,
  type AnswerKey,
  ANSWER_KEY_SEPARATOR,
  answerKey,
  answerKeyParts,
  parseQuestionId,
  parseFormId,
  parseStepId,
  parseOptionId,
  parseRuleId,
  parseComparisonId,
  parseSessionId,
  parseLinkId,
  isQuestionId,
  isFormId,
  isStepId,
  isOptionId,
  isRuleId,
  isComparisonId,
  isSessionId,
  isLinkId,
  parseGroupId,
  parseInstanceId,
  isGroupId,
  isInstanceId,
  isInstanceAnswerKey,
} from "./ids.js";

export {
  LocaleCode,
  LocalizedText,
  parseLocaleCode,
  parseLocalizedText,
  isLocaleCode,
  isLocalizedText,
  resolveText,
  isCompleteFor,
} from "./localized-text.js";

export {
  TextAnswerValue,
  NumberAnswerValue,
  DateAnswerValue,
  BooleanAnswerValue,
  SingleChoiceAnswerValue,
  MultiChoiceAnswerValue,
  AnswerValue,
  Comparable,
  type Ordering,
  parseTextAnswerValue,
  parseNumberAnswerValue,
  parseDateAnswerValue,
  parseBooleanAnswerValue,
  parseSingleChoiceAnswerValue,
  parseMultiChoiceAnswerValue,
  parseAnswerValue,
  parseComparable,
  isDateAnswerValue,
  isAnswerValue,
  isBlankAnswerValue,
  isComparable,
  compareValues,
  valuesEqual,
} from "./answer-value.js";

export {
  SAFE_PATTERN_MAX_LENGTH,
  SAFE_PATTERN_MAX_BOUND,
  SAFE_PATTERN_MAX_COMPOSITE_BOUND,
  type ClassSetOperator,
  type SafePatternIssue,
  type SafePatternIssueCode,
  checkSafePattern,
  classSetAmbiguity,
  compilesUnderV,
  isSafePattern,
  toVSafePattern,
} from "./safe-pattern.js";

export {
  FORMAT_PATTERNS,
  FORMAT_PATTERN_NAMES,
  type FormatPattern,
  type FormatPatternName,
} from "./format-patterns.js";

export {
  ChoiceOption,
  QuestionBase,
  QuestionDefinition,
  QuestionDefinitionError,
  QuestionDefinitionErrorCode,
  QuestionVersionRecord,
  QUESTION_TYPES,
  type BooleanQuestionDefinition,
  type ConsentQuestionDefinition,
  type QuestionType,
  authoredMessageKeys,
  exclusiveOptionIdOf,
  isConsentQuestion,
  optionIdsOf,
  parseQuestionDefinition,
  parseQuestionVersionRecord,
  isQuestionDefinition,
  isQuestionVersionRecord,
} from "./question-definition.js";

export {
  CONDITION_MAX_DEPTH,
  INSTANCE_COUNT_COMPARISONS,
  InstanceCountComparison,
  Condition,
  VisibilityRule,
  VisibilityRuleError,
  VisibilityRuleErrorCode,
  conditionDepth,
  parseCondition,
  parseVisibilityRule,
  isCondition,
  isVisibilityRule,
} from "./visibility-rule.js";

export {
  COMPARISON_OPERATORS,
  COMPARISON_OPERATOR_TYPES,
  Comparison,
  ComparisonOperator,
  ComparisonScope,
  comparisonHolds,
  comparisonScopeName,
  isComparison,
  isComparisonOperatorAllowed,
  laterInOrder,
} from "./comparison.js";

export {
  type DocumentPosition,
  type ResolveQuestion,
  type RuleGraphFinding,
  type RuleTypeFinding,
  documentOrder,
  ruleReferences,
  ruleGroupReferences,
  ruleTargets,
  analyzeRuleGraph,
  checkRuleTypes,
} from "./rule-graph.js";

export {
  QuestionRef as QuestionRefSchema,
  RepeatCount,
  RepeatGroup,
  RepeatPresentation,
  StepItem,
  REPEAT_EVALUATION_BUDGET,
  INSTANCE_LABEL_PLACEHOLDER,
  TABLE_COLUMN_TYPES,
  countBounds,
  isRepeatGroup,
  isTableColumnType,
  labelPlaceholders,
  questionGroups,
  repeatGroups,
  stepQuestionRefs,
} from "./step.js";

export {
  QuestionRef,
  Step,
  FormDefinition,
  FormDefinitionError,
  FormDefinitionErrorCode,
  parseFormDefinition,
  isFormDefinition,
} from "./form-definition.js";

export {
  SEMANTICS_VERSION,
  SUPPORTED_SEMANTICS_VERSIONS,
  EvalErrorCode,
  EvalError,
  FlowState,
  type AnswerMap,
  type RosterMap,
  evaluateRules,
} from "./evaluate-rules.js";

export {
  PublishErrorCode,
  PublishError,
  type PublishErrorOf,
  type FrozenSnapshot,
  type PublishOutcome,
  type PublishResult,
  publishErrorLocation,
} from "./publish-error.js";

export {
  PublishWarningCode,
  PublishWarning,
  type PublishWarningOf,
  publishWarningLocation,
} from "./publish-warning.js";

export {
  SNAPSHOT_SCHEMA_VERSION,
  type DraftInput,
  type ResolveQuestionVersion,
  compileDraft,
} from "./compile-draft.js";

export {
  CONSENT_REFUSAL_MESSAGE,
  ValidationConstraint,
  ValidationErrorCode,
  ValidationError,
  ValidationParams,
  type ValidationContext,
  validateAnswer,
} from "./validate-answer.js";

export {
  DATE_OFFSET_CAPS,
  DATE_OFFSET_UNITS,
  DateBound,
  DateOffset,
  DateOffsetUnit,
  RelativeDateBound,
  addDateOffset,
  dateOffsetAmount,
  isRelativeDateBound,
  resolveDateBound,
} from "./date-bound.js";

export {
  ValidationMessageKey,
  ValidationMessages,
  VALIDATION_MESSAGE_KEYS,
} from "./validation-message.js";

export {
  SubmissionErrorCode,
  SubmissionError,
  LockedAnswer,
  LockedSubmission,
  canonicalJson,
  computeContentHash,
  prepareSubmission,
} from "./prepare-submission.js";

export {
  TOKEN_PURPOSES,
  TokenPurpose,
  CompactTokenErrorCode,
  CompactTokenError,
  type CompactTokenClaims,
  COMPACT_TOKEN_KEY_ALGORITHM,
  COMPACT_TOKEN_MIN_KEY_BYTES,
  importCompactTokenKey,
  signCompactToken,
  verifyCompactToken,
} from "./compact-token.js";

export {
  LinkClaims,
  LinkErrorCode,
  LinkError,
  mintSecureLink,
  verifySecureLink,
} from "./secure-link.js";

export { EraseRequest, EraseOutcome, EraseErrorCode } from "./erasure.js";

export {
  CONTRAST_THRESHOLDS,
  CONTRAST_PAIRS,
  HexColor,
  APPEARANCE_COLOR_TOKENS,
  type AppearanceColorToken,
  AppearancePalette,
  AppearancePalettes,
  PALETTE_KINDS,
  type PaletteKind,
  APPEARANCE_FACES,
  SYSTEM_FACE,
  AppearanceFace,
  APPEARANCE_CORNERS,
  type AppearanceCorners,
  APPEARANCE_DENSITIES,
  PROGRESS_MODES,
  TEXT_SIZE_MIN,
  TEXT_SIZE_MAX,
  LogoKey,
  RASTER_LOGO_CONTENT_TYPES,
  type RasterLogoContentType,
  sniffRasterLogo,
  Appearance,
  parseAppearance,
  relativeLuminance,
  contrastRatio,
  requiredRatio,
  type ContrastPair,
  type ContrastFailure,
  checkPalette,
  checkPalettes,
  mapFace,
  matchFaces,
  FACE_MATCH_KINDS,
  type FaceMatch,
  type FaceMatchKind,
  AppearanceSeed,
  type AppearanceCorrection,
  type DerivationReport,
  type DerivedAppearance,
  deriveAppearance,
} from "./appearance.js";

export {
  TEMPLATE_VERSION,
  STYLE_HOOK_PREFIX,
  STYLE_SECTIONS,
  type StyleSection,
  STYLE_TEMPLATE_SECTIONS,
  STYLE_HOOK_GROUPS,
  type StyleHookGroup,
  STYLE_LENGTH_UNITS,
  type StyleLengthUnit,
  type StyleHookType,
  type StyleHookDefault,
  type CornerRadius,
  type StyleHook,
  CORNER_RADII,
  MODE_SECTIONS,
  STYLE_HOOKS,
  styleHookByName,
  isLiveStyleHook,
} from "./style-hooks.js";

export {
  STYLE_LIMITS,
  STYLE_CONTRAST_MARGIN,
  StyleData,
  parseStyleData,
  type StyleValueResult,
  validateStyleValue,
  STYLE_FINDING_CODES,
  type StyleFindingCode,
  type StyleFinding,
  type StyleDeclaration,
  type StyleCheck,
  type StyleCheckOptions,
  canonicalStyleData,
  serializeStyleData,
  servableStyleEntry,
  servableStyleData,
  checkStyleDeclarations,
  styleDeclarationsOf,
  checkStyleData,
  type StyleContrastPair,
  STYLE_CONTRAST_PAIRS,
  styleRequiredRatio,
  styleColorResolver,
  checkStyleContrast,
  styleDefaultValue,
} from "./style.js";

export {
  STYLE_TARGETS,
  type StyleTarget,
  generateStyleCss,
  matchesStyleOutputGrammar,
  styleTemplateHeader,
  readStyleTemplateVersion,
  type StyleTemplateOptions,
  exportStyleTemplate,
  blankStyleTemplate,
} from "./style-css.js";

export { renderStyleHookReference } from "./style-reference.js";
