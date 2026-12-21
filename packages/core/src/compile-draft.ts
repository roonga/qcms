import {
  comparisonScopeName,
  isComparisonOperatorAllowed,
  laterInOrder,
  type ComparisonScope,
} from "./comparison.js";
import { isRelativeDateBound } from "./date-bound.js";
import { err, ok } from "./errors.js";
import { SEMANTICS_VERSION } from "./evaluate-rules.js";
import type { FormDefinition } from "./form-definition.js";
import {
  isStepId,
  type ComparisonId,
  type GroupId,
  type OptionId,
  type QuestionId,
  type StepId,
} from "./ids.js";
import { isCompleteFor, type LocaleCode, type LocalizedText } from "./localized-text.js";
import type { FrozenSnapshot, PublishError, PublishResult } from "./publish-error.js";
import type { PublishWarning } from "./publish-warning.js";
import {
  authoredMessageKeys,
  isConsentQuestion,
  type QuestionDefinition,
  type QuestionVersionRecord,
} from "./question-definition.js";
import {
  analyzeRuleGraph,
  checkRuleTypes,
  documentOrder,
  ruleGroupReferences,
  ruleReferences,
} from "./rule-graph.js";
import {
  countBounds,
  INSTANCE_LABEL_PLACEHOLDER,
  isRepeatGroup,
  isTableColumnType,
  labelPlaceholders,
  questionGroups,
  repeatGroups,
  TABLE_COLUMN_TYPES,
  type RepeatGroup,
} from "./step.js";
import { classSetAmbiguity } from "./safe-pattern.js";
import { VALIDATION_MESSAGE_KEYS } from "./validation-message.js";
import { CONDITION_MAX_DEPTH, conditionDepth, type Condition } from "./visibility-rule.js";

/**
 * The structural version of the {@link FrozenSnapshot} shape, stamped into every
 * snapshot. A stored snapshot is immutable (R1), so a reader interprets an old
 * row by this stamp rather than by migration.
 */
export const SNAPSHOT_SCHEMA_VERSION = 3;

/**
 * Resolves a pin to its stored question version. Must be a pure lookup over
 * state the caller loaded up front, so that publish stays deterministic.
 */
export type ResolveQuestionVersion = (
  questionId: QuestionId,
  version: number,
) => QuestionVersionRecord | undefined;

/** Everything publish needs, supplied by the caller because core does no I/O. */
export interface DraftInput {
  readonly definition: FormDefinition;
  readonly resolveQuestion: ResolveQuestionVersion;
  /**
   * A pin that resolves but is absent here is refused: only immutable content
   * may be snapshotted (R1). Enforcing the lifecycle itself is storage's job.
   */
  readonly publishedQuestionVersions: ReadonlyMap<QuestionId, ReadonlySet<number>>;
  /**
   * Admin draft preview only: compile a pin to an unpublished question version instead of
   * refusing it, so an author sees the draft being edited. Publish, release and the portal
   * never set it, so R1 is unchanged for every snapshot that is kept.
   */
  readonly allowUnpublishedPins?: boolean;
}

function deepFreeze<T>(value: T): T {
  // eslint-disable-next-line sonarjs/different-types-comparison -- typeof null === "object", explicit null guard required
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.getOwnPropertyNames(value)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

// Re-checked here because the type does not prove the refinements ran, and the
// report must be complete even for a hand-constructed definition.
function checkStructure(definition: FormDefinition): PublishError[] {
  const errors: PublishError[] = [];
  const seenSteps = new Set<StepId>();
  const seenQuestions = new Set<QuestionId>();
  const seenGroups = new Set<GroupId>();
  for (const step of definition.steps) {
    if (seenSteps.has(step.stepId)) {
      errors.push({
        code: "DUPLICATE_STEP_ID",
        message: `Step "${step.stepId}" appears more than once in the form`,
        path: { step: step.stepId },
      });
    } else {
      seenSteps.add(step.stepId);
    }
    const pin = (questionId: QuestionId): void => {
      if (seenQuestions.has(questionId)) {
        errors.push({
          code: "DUPLICATE_QUESTION_IN_FORM",
          message: `Question "${questionId}" is pinned more than once (again in step "${step.stepId}")`,
          path: { step: step.stepId, question: questionId },
        });
      } else {
        seenQuestions.add(questionId);
      }
    };
    for (const item of step.items) {
      if (!isRepeatGroup(item)) {
        pin(item.questionId);
        continue;
      }
      if (seenGroups.has(item.groupId)) {
        errors.push({
          code: "DUPLICATE_GROUP_ID",
          message: `Group "${item.groupId}" appears more than once in the form`,
          path: { group: item.groupId, step: step.stepId },
        });
      } else {
        seenGroups.add(item.groupId);
      }
      // The parser refuses a nested group outright, so this branch only fires
      // for a definition built without `parseFormDefinition`.
      if (item.items.some((member) => isRepeatGroup(member))) {
        errors.push({
          code: "REPEAT_NESTING_NOT_ALLOWED",
          message: `Group "${item.groupId}" contains a repeating group; a group may not contain a group (ADR-42)`,
          path: { group: item.groupId, step: step.stepId },
        });
      }
      for (const member of item.items) {
        pin(member.questionId);
      }
      errors.push(...checkRepeatBounds(item, step.stepId));
      errors.push(...checkInstanceLabel(item));
    }
  }
  for (const rule of definition.rules) {
    const depth = conditionDepth(rule.when);
    if (depth > CONDITION_MAX_DEPTH) {
      errors.push({
        code: "RULE_DEPTH_EXCEEDED",
        message: `Rule "${rule.ruleId}": condition nesting depth ${String(depth)} exceeds the cap of ${String(CONDITION_MAX_DEPTH)} (DOMAIN_SCHEMA §3)`,
        path: { rule: rule.ruleId },
      });
    }
  }
  return errors;
}

// Without `max` a respondent sizes the loop and an `open` group becomes an unbounded write path. How small
// it must be is deliberately unchecked.
function checkRepeatBounds(group: RepeatGroup, stepId: StepId): PublishError[] {
  const errors: PublishError[] = [];
  const bounds = countBounds(group.count);
  if (bounds.max === undefined) {
    errors.push({
      code: "REPEAT_MAX_MISSING",
      message: `Group "${group.groupId}" takes its count from "${group.count.source}" and declares no max; every count source but "fixed" must declare one, because a group's own max is the only bound on how many instances a respondent may create (SEC-16)`,
      path: { group: group.groupId, step: stepId },
    });
    return errors;
  }
  if (bounds.min > bounds.max) {
    errors.push({
      code: "REPEAT_MIN_ABOVE_MAX",
      message: `Group "${group.groupId}" declares min ${String(bounds.min)} above max ${String(bounds.max)}, which no instance count can satisfy`,
      path: { group: group.groupId, step: stepId },
    });
  }
  return errors;
}

// Any other placeholder is refused because nothing substitutes it and the
// respondent reads the braces; every locale fails the same way.
function checkInstanceLabel(group: RepeatGroup): PublishError[] {
  const errors: PublishError[] = [];
  for (const [locale, template] of Object.entries(group.instanceLabel)) {
    for (const placeholder of labelPlaceholders(template)) {
      if (placeholder !== INSTANCE_LABEL_PLACEHOLDER) {
        errors.push({
          code: "INSTANCE_LABEL_PLACEHOLDER_UNKNOWN",
          message: `Group "${group.groupId}" has an instance label in locale "${locale}" carrying the placeholder "{${placeholder}}"; the only placeholder is "{${INSTANCE_LABEL_PLACEHOLDER}}", the live one-based ordinal`,
          // The key of a parsed LocalizedText is a LocaleCode by construction.
          path: { group: group.groupId, locale: locale as LocaleCode, placeholder },
        });
      }
    }
  }
  return errors;
}

// Needs the resolved pin, so it cannot sit with the structural checks. A count
// question the form does not pin is reported by `checkRuleResolution`.
function checkRepeatCountTypes(
  definition: FormDefinition,
  resolved: ReadonlyMap<QuestionId, QuestionVersionRecord>,
): PublishError[] {
  const errors: PublishError[] = [];
  for (const step of definition.steps) {
    for (const item of step.items) {
      if (!isRepeatGroup(item) || item.count.source !== "fromAnswer") {
        continue;
      }
      const record = resolved.get(item.count.questionId);
      if (record === undefined || record.definition.type === "number") {
        continue;
      }
      errors.push({
        code: "REPEAT_COUNT_NOT_A_NUMBER",
        message: `Group "${item.groupId}" takes its instance count from question "${item.count.questionId}", which is ${record.definition.type} rather than number`,
        path: { group: item.groupId, question: item.count.questionId },
      });
    }
  }
  return errors;
}

// Reported per column rather than per group, because a publish report is always
// complete. An unpinned member is skipped, `resolvePins` reporting it.
function checkTableColumnTypes(
  definition: FormDefinition,
  resolved: ReadonlyMap<QuestionId, QuestionVersionRecord>,
): PublishError[] {
  const errors: PublishError[] = [];
  const allowed = TABLE_COLUMN_TYPES.join(", ");
  for (const step of definition.steps) {
    for (const item of step.items) {
      if (!isRepeatGroup(item) || item.presentation !== "table") continue;
      for (const member of item.items) {
        const record = resolved.get(member.questionId);
        if (record === undefined || isTableColumnType(record.definition.type)) continue;
        errors.push({
          code: "TABLE_COLUMN_TYPE_NOT_ALLOWED",
          message: `Group "${item.groupId}" is presented as a table, and its column "${member.questionId}" is ${record.definition.type}; a table column is one of ${allowed}. Present this group as "stacked" instead, which allows every question type.`,
          path: {
            group: item.groupId,
            question: member.questionId,
            step: step.stepId,
            type: record.definition.type,
          },
        });
      }
    }
  }
  return errors;
}

// The checkbox has nothing else to be labelled by: `label` names the group and
// `help` describes it, so without `yesLabel` the control reaches a respondent unnamed.
function checkConsentLabels(
  resolved: ReadonlyMap<QuestionId, QuestionVersionRecord>,
): PublishError[] {
  const errors: PublishError[] = [];
  for (const record of resolved.values()) {
    const question = record.definition;
    if (!isConsentQuestion(question) || question.yesLabel !== undefined) continue;
    errors.push({
      code: "CONSENT_LABEL_MISSING",
      message: `Question "${question.questionId}" must be agreed to and supplies no yesLabel; the agreement itself labels the checkbox, the question's own label naming the group around it`,
      path: { question: question.questionId },
    });
  }
  return errors;
}

// A cell has room for a header and a value, and the control is a group carrying a
// name, a description and one labelled checkbox (ADR-36).
function checkConsentColumns(
  definition: FormDefinition,
  resolved: ReadonlyMap<QuestionId, QuestionVersionRecord>,
): PublishError[] {
  const errors: PublishError[] = [];
  for (const step of definition.steps) {
    for (const item of step.items) {
      if (!isRepeatGroup(item) || item.presentation !== "table") continue;
      for (const member of item.items) {
        const record = resolved.get(member.questionId);
        if (record === undefined || !isConsentQuestion(record.definition)) continue;
        errors.push({
          code: "CONSENT_COLUMN_NOT_ALLOWED",
          message: `Group "${item.groupId}" is presented as a table, and its column "${member.questionId}" must be agreed to; a consent question is a group holding its notice and one labelled checkbox, which a table cell has no room for. Present this group as "stacked" instead, which renders the whole group once per instance.`,
          path: { group: item.groupId, question: member.questionId, step: step.stepId },
        });
      }
    }
  }
  return errors;
}

/**
 * What publish refuses about a comparison (ADR-47): a pair it could never judge.
 * Five shapes, each with its own code, plus the duplicate id the parser also
 * refuses. Reported per comparison and per side, a publish report being complete.
 */
function checkComparisons(
  definition: FormDefinition,
  resolved: ReadonlyMap<QuestionId, QuestionVersionRecord>,
): PublishError[] {
  const { comparisons } = definition;
  if (comparisons === undefined) return [];
  const errors: PublishError[] = [];
  const pinned = new Set<QuestionId>(documentOrder(definition).map((entry) => entry.questionId));
  const groups = questionGroups(definition.steps);
  const scopeOf = (questionId: QuestionId): ComparisonScope => groups.get(questionId) ?? "form";
  const seen = new Set<ComparisonId>();

  for (const comparison of comparisons) {
    const { comparisonId, left, right, operator } = comparison;
    if (seen.has(comparisonId)) {
      errors.push({
        code: "DUPLICATE_COMPARISON_ID",
        message: `Comparison "${comparisonId}" appears more than once in the form`,
        path: { comparison: comparisonId },
      });
    } else {
      seen.add(comparisonId);
    }
    let unpinned = false;
    for (const side of left === right ? [left] : [left, right]) {
      if (!pinned.has(side)) {
        unpinned = true;
        errors.push({
          code: "COMPARISON_QUESTION_NOT_PINNED",
          message: `Comparison "${comparisonId}" reads question "${side}", which the form does not pin; a comparison compares two of this form's own answers`,
          path: { comparison: comparisonId, question: side },
        });
      }
    }
    // The remaining four are vacuous against one question: same scope, same type.
    if (left === right) {
      errors.push({
        code: "COMPARISON_SELF_REFERENCE",
        message: `Comparison "${comparisonId}" compares question "${left}" with itself, which holds or fails for every answer alike and can tell a respondent nothing`,
        path: { comparison: comparisonId, question: left },
      });
      continue;
    }
    // Scope and type are read off questions this form does not have, so an unpinned
    // side would add a second, misleading refusal to the one just reported.
    if (unpinned) continue;
    const leftScope = scopeOf(left);
    const rightScope = scopeOf(right);
    if (leftScope !== rightScope) {
      errors.push({
        code: "COMPARISON_SPANS_SCOPES",
        message: `Comparison "${comparisonId}" reads question "${left}" in ${comparisonScopeName(leftScope)} and question "${right}" in ${comparisonScopeName(rightScope)}; a comparison is checked either outside every repeating group or once per instance inside one group, and a pair spanning two scopes has no instance to be checked within`,
        path: { comparison: comparisonId, left, right, leftScope, rightScope },
      });
    }
    const leftType = resolved.get(left)?.definition.type;
    const rightType = resolved.get(right)?.definition.type;
    // A pinned side whose version does not resolve is reported by `resolvePins`.
    if (leftType === undefined || rightType === undefined) continue;
    if (leftType !== rightType) {
      errors.push({
        code: "COMPARISON_TYPE_MISMATCH",
        message: `Comparison "${comparisonId}" compares question "${left}" (${leftType}) with question "${right}" (${rightType}); a comparison reads two questions of one type`,
        path: { comparison: comparisonId, left, right, leftType, rightType },
      });
      continue;
    }
    if (!isComparisonOperatorAllowed(operator, leftType)) {
      errors.push({
        code: "COMPARISON_OPERATOR_NOT_ALLOWED",
        message: `Comparison "${comparisonId}" applies "${operator}" to ${leftType} questions, which that type does not admit; the ordered operators read number and date, and "equals" reads shortText, number and date`,
        path: { comparison: comparisonId, operator, type: leftType },
      });
    }
  }
  return errors;
}

// A mismatched record counts as unresolvable, so a misbehaving lookup cannot
// smuggle wrong content into an immutable snapshot (R1).
function resolvePins(
  draft: DraftInput,
  resolved: Map<QuestionId, QuestionVersionRecord>,
): PublishError[] {
  const errors: PublishError[] = [];
  for (const step of draft.definition.steps) {
    // A question does not know it is repeated, so a member's pin resolves like
    // a step's own (ADR-42).
    const pins = step.items.flatMap((item) => (isRepeatGroup(item) ? item.items : [item]));
    for (const item of pins) {
      const record = draft.resolveQuestion(item.questionId, item.version);
      if (
        record === undefined ||
        record.questionId !== item.questionId ||
        record.version !== item.version
      ) {
        errors.push({
          code: "DANGLING_QUESTION_REF",
          message: `Step "${step.stepId}" pins question "${item.questionId}"@${String(item.version)}, which does not resolve to a stored question version`,
          path: { question: item.questionId, step: step.stepId },
        });
        continue;
      }
      if (
        draft.allowUnpublishedPins !== true &&
        draft.publishedQuestionVersions.get(item.questionId)?.has(item.version) !== true
      ) {
        errors.push({
          code: "UNPUBLISHED_QUESTION_PIN",
          message: `Step "${step.stepId}" pins question "${item.questionId}"@${String(item.version)}, which is not a published question version (R1)`,
          path: { step: step.stepId, question: item.questionId, version: item.version },
        });
      }
      if (!resolved.has(item.questionId)) {
        resolved.set(item.questionId, record);
      }
    }
  }
  return errors;
}

// An option reference is `checkRuleTypes`'s, needing the pinned version's
// options. A count source is a read by the whole group, so it reports alike.
function checkRuleResolution(definition: FormDefinition): PublishError[] {
  const errors: PublishError[] = [];
  const pinned = new Set<QuestionId>(documentOrder(definition).map((entry) => entry.questionId));
  const steps = new Set<StepId>(definition.steps.map((step) => step.stepId));
  const groups = new Set<GroupId>(repeatGroups(definition.steps).map((group) => group.groupId));
  for (const step of definition.steps) {
    for (const item of step.items) {
      if (!isRepeatGroup(item) || item.count.source !== "fromAnswer") {
        continue;
      }
      if (!pinned.has(item.count.questionId)) {
        errors.push({
          code: "DANGLING_QUESTION_REF",
          message: `Group "${item.groupId}" takes its instance count from question "${item.count.questionId}", which is not pinned in the form`,
          path: { question: item.count.questionId, step: step.stepId },
        });
      }
    }
  }
  for (const rule of definition.rules) {
    for (const groupId of ruleGroupReferences(rule)) {
      if (!groups.has(groupId)) {
        errors.push({
          code: "DANGLING_GROUP_REF",
          message: `Rule "${rule.ruleId}" reads group "${groupId}", which the form does not declare; the rule would publish cleanly and never fire`,
          path: { rule: rule.ruleId, group: groupId },
        });
      }
    }
    for (const questionId of ruleReferences(rule)) {
      if (!pinned.has(questionId)) {
        errors.push({
          code: "DANGLING_QUESTION_REF",
          message: `Rule "${rule.ruleId}" reads question "${questionId}", which is not pinned in the form`,
          path: { question: questionId, rule: rule.ruleId },
        });
      }
    }
    for (const target of rule.show) {
      if (isStepId(target)) {
        if (!steps.has(target)) {
          errors.push({
            code: "DANGLING_STEP_REF",
            message: `Rule "${rule.ruleId}" shows step "${target}", which is not in the form`,
            path: { rule: rule.ruleId, step: target },
          });
        }
      } else if (!pinned.has(target)) {
        errors.push({
          code: "DANGLING_QUESTION_REF",
          message: `Rule "${rule.ruleId}" shows question "${target}", which is not pinned in the form`,
          path: { question: target, rule: rule.ruleId },
        });
      }
    }
  }
  return errors;
}

interface TextSite {
  readonly text: LocalizedText;
  readonly subject: string;
  readonly path: {
    readonly step?: StepId;
    readonly group?: GroupId;
    readonly question?: QuestionId;
    readonly option?: OptionId;
  };
}

// The compile-time resolver throws on a missing default locale, so a gap has to
// surface as a publish error rather than as a compiler crash later.
function questionTextSites(question: QuestionDefinition): TextSite[] {
  const sites: TextSite[] = [];
  const path = { question: question.questionId };
  const at = (text: LocalizedText | undefined, field: string): void => {
    if (text !== undefined) {
      sites.push({ text, subject: `Question "${question.questionId}" ${field}`, path });
    }
  };
  at(question.label, "label");
  at(question.help, "help text");
  for (const key of VALIDATION_MESSAGE_KEYS) {
    at(question.messages?.[key], `validation message "${key}"`);
  }
  if (question.type === "boolean") {
    at(question.yesLabel, "yesLabel");
    at(question.noLabel, "noLabel");
  }
  if (question.type === "singleChoice" || question.type === "multiChoice") {
    for (const option of question.options) {
      sites.push({
        text: option.label,
        subject: `Option "${option.optionId}" of question "${question.questionId}"`,
        path: { question: question.questionId, option: option.optionId },
      });
    }
  }
  return sites;
}

function textSites(
  definition: FormDefinition,
  resolved: ReadonlyMap<QuestionId, QuestionVersionRecord>,
): TextSite[] {
  // Both titles are schema-required, so neither needs an undefined guard.
  const sites: TextSite[] = [{ text: definition.title, subject: "Form title", path: {} }];
  for (const step of definition.steps) {
    sites.push({
      text: step.title,
      subject: `Step "${step.stepId}" title`,
      path: { step: step.stepId },
    });
    // Walking pinned questions alone would miss a group's own two texts.
    for (const item of step.items) {
      if (!isRepeatGroup(item)) {
        continue;
      }
      sites.push({
        text: item.label,
        subject: `Group "${item.groupId}" label`,
        path: { step: step.stepId, group: item.groupId },
      });
      sites.push({
        text: item.instanceLabel,
        subject: `Group "${item.groupId}" instance label`,
        path: { step: step.stepId, group: item.groupId },
      });
    }
  }
  const order = documentOrder(definition);
  for (const comparison of definition.comparisons ?? []) {
    if (comparison.message !== undefined) {
      // The side the message is shown against, so a locale refusal names the question
      // the respondent would have read it under.
      const shownAgainst = laterInOrder(order, comparison.left, comparison.right);
      sites.push({
        text: comparison.message,
        subject: `Comparison "${comparison.comparisonId}" message`,
        path: { question: shownAgainst ?? comparison.left },
      });
    }
  }
  for (const record of resolved.values()) {
    sites.push(...questionTextSites(record.definition));
  }
  return sites;
}

// A multiChoice answer commits on group exit (ADR-31), so a same-step reveal
// lands later than the author drew it. Legal, hence a warning.
function checkMultiChoiceSameStepTargets(
  definition: FormDefinition,
  resolved: ReadonlyMap<QuestionId, QuestionVersionRecord>,
): PublishWarning[] {
  const stepOf = new Map<QuestionId, StepId>();
  for (const { stepId, questionId } of documentOrder(definition)) {
    if (!stepOf.has(questionId)) stepOf.set(questionId, stepId);
  }

  const warnings: PublishWarning[] = [];
  for (const rule of definition.rules) {
    for (const questionId of ruleReferences(rule)) {
      if (resolved.get(questionId)?.definition.type !== "multiChoice") continue;
      const step = stepOf.get(questionId);
      if (step === undefined) continue;
      for (const target of rule.show) {
        if (isStepId(target) || stepOf.get(target) !== step) continue;
        warnings.push({
          code: "MULTICHOICE_SAME_STEP_TARGET",
          message: `Rule "${rule.ruleId}" reads multiChoice question "${questionId}" and shows question "${target}" on the same step "${step}". A multiChoice answer commits on group exit (ADR-31), so the reveal cannot happen while the respondent is still inside the checkbox group; a target on a later step reveals when they advance.`,
          path: { rule: rule.ruleId, question: questionId, target, step },
        });
      }
    }
  }
  return warnings;
}

// A consent answer is `true` or absent, never `false` (ADR-36), so the condition
// publishes cleanly and never fires. Legal, hence a warning.
function checkConsentConditions(
  definition: FormDefinition,
  resolved: ReadonlyMap<QuestionId, QuestionVersionRecord>,
): PublishWarning[] {
  const warnings: PublishWarning[] = [];
  for (const rule of definition.rules) {
    for (const questionId of equalsFalseReferences(rule.when)) {
      const record = resolved.get(questionId);
      if (record === undefined || !isConsentQuestion(record.definition)) continue;
      warnings.push({
        code: "CONSENT_CONDITION_NEVER_MATCHES",
        message: `Rule "${rule.ruleId}" fires when question "${questionId}" equals false, and that question must be agreed to, so its answer is true or absent and the condition can never match. Read it with "answered" instead if the rule means "has not agreed yet".`,
        path: { rule: rule.ruleId, question: questionId },
      });
    }
  }
  return warnings;
}

/** Deduplicated, in first-encounter order. */
function equalsFalseReferences(condition: Condition): readonly QuestionId[] {
  const found: QuestionId[] = [];
  const walk = (node: Condition): void => {
    switch (node.op) {
      case "equals":
        if (node.value === false) found.push(node.questionId);
        return;
      case "and":
      case "or":
        node.conditions.forEach(walk);
        return;
      case "not":
      case "anyInstance":
      case "everyInstance":
        walk(node.condition);
        return;
      default:
        return;
    }
  };
  walk(condition);
  return [...new Set(found)];
}

// Such a pattern compiles under either flag with a different meaning and fails
// nowhere downstream, so authoring is the only layer that can report it.
function checkPatternAmbiguity(
  resolved: ReadonlyMap<QuestionId, QuestionVersionRecord>,
): PublishWarning[] {
  const warnings: PublishWarning[] = [];
  for (const record of resolved.values()) {
    const question = record.definition;
    if (question.type !== "shortText") continue;
    const { pattern } = question.constraints;
    if (pattern === undefined) continue;
    const operator = classSetAmbiguity(pattern);
    if (operator === undefined) continue;
    warnings.push({
      code: "PATTERN_CLASS_SET_AMBIGUOUS",
      message: `Question "${question.questionId}" has a pattern whose character class contains an unescaped "${operator}". A browser reads it as a class-set operator (the 'v' flag) and this kernel reads it as two plain characters (the 'u' flag), so the same pattern accepts different answers in the two places. If the operator was not intended, rewrite the class so the two characters cannot be read as one.`,
      path: { question: question.questionId },
    });
  }
  return warnings;
}

// Two literals and two relative bounds in one unit are judged at parse; every
// other pair takes the day, which publish may not read (ADR-45).
function checkDateBoundComparability(
  resolved: ReadonlyMap<QuestionId, QuestionVersionRecord>,
): PublishWarning[] {
  const warnings: PublishWarning[] = [];
  for (const record of resolved.values()) {
    const question = record.definition;
    if (question.type !== "date") continue;
    const { min, max } = question.constraints;
    if (min === undefined || max === undefined) continue;
    const minRelative = isRelativeDateBound(min);
    const maxRelative = isRelativeDateBound(max);
    if (minRelative !== maxRelative) {
      warnings.push(
        notComparable(
          question.questionId,
          "one bound is a fixed date and the other moves with today",
        ),
      );
      continue;
    }
    if (
      minRelative &&
      maxRelative &&
      min.offset !== undefined &&
      max.offset !== undefined &&
      min.offset.unit !== max.offset.unit
    ) {
      warnings.push(
        notComparable(
          question.questionId,
          `the offsets are in different units ("${min.offset.unit}" and "${max.offset.unit}")`,
        ),
      );
    }
  }
  return warnings;
}

function notComparable(questionId: QuestionId, reason: string): PublishWarning {
  return {
    code: "DATE_BOUNDS_NOT_COMPARABLE",
    message: `Question "${questionId}" has a minimum and a maximum date bound this publish cannot compare, because ${reason}. Publish reads no calendar date, so whether the window is ever empty can only be seen when a respondent answers. Check the pair by hand.`,
    path: { question: questionId },
  };
}

// A message keyed by a constraint the question does not carry can never reach a
// respondent, so it is reported rather than left as dead content (ADR-32).
function checkAuthoredMessages(
  resolved: ReadonlyMap<QuestionId, QuestionVersionRecord>,
): PublishError[] {
  const errors: PublishError[] = [];
  for (const record of resolved.values()) {
    const question = record.definition;
    const { messages } = question;
    if (messages === undefined) continue;
    const carried = new Set(authoredMessageKeys(question));
    for (const key of VALIDATION_MESSAGE_KEYS) {
      if (messages[key] !== undefined && !carried.has(key)) {
        errors.push({
          code: "ORPHAN_MESSAGE_KEY",
          message: `Question "${question.questionId}" supplies a validation message for "${key}", which this question does not carry`,
          path: { question: question.questionId, constraint: key },
        });
      }
    }
  }
  return errors;
}

// Only the default locale is checked, every other resolving through it (ADR-11).
function checkLocaleCompleteness(definition: FormDefinition, sites: readonly TextSite[]) {
  const locale: LocaleCode = definition.defaultLocale;
  const errors: PublishError[] = [];
  for (const site of sites) {
    if (!isCompleteFor(site.text, locale)) {
      errors.push({
        code: "LOCALE_INCOMPLETE",
        message: `${site.subject} is missing the default locale "${locale}"`,
        path: { locale, ...site.path },
      });
    }
  }
  return errors;
}

// Here rather than in `LocalizedText`: a snapshot is re-parsed on the serving
// path, so a tighter schema would stop a published form from serving (R1).
function checkBlankText(sites: readonly TextSite[]): PublishError[] {
  const errors: PublishError[] = [];
  for (const site of sites) {
    for (const [locale, value] of Object.entries(site.text)) {
      if (value.trim() === "") {
        errors.push({
          code: "BLANK_LOCALIZED_TEXT",
          message: `${site.subject} is blank in locale "${locale}": a whitespace-only value would reach a respondent as no text at all`,
          // The key of a parsed LocalizedText is a LocaleCode by construction.
          path: { locale: locale as LocaleCode, ...site.path },
        });
      }
    }
  }
  return errors;
}

/**
 * The atomic publish call (DOMAIN_SCHEMA §4.1): every invariant, every error at
 * once, and on success a deep-frozen clone, so the caller's draft stays mutable
 * and only the snapshot is immutable (I1). A warning never refuses a publish.
 */
export function compileDraft(draft: DraftInput): PublishResult {
  const { definition } = draft;
  const resolved = new Map<QuestionId, QuestionVersionRecord>();

  const errors: PublishError[] = [
    ...checkStructure(definition),
    ...resolvePins(draft, resolved),
    ...checkRuleResolution(definition),
    ...analyzeRuleGraph(definition),
    ...checkRuleTypes(definition, (questionId) => resolved.get(questionId)?.definition),
    ...checkRepeatCountTypes(definition, resolved),
    ...checkTableColumnTypes(definition, resolved),
    ...checkConsentColumns(definition, resolved),
    ...checkConsentLabels(resolved),
    ...checkComparisons(definition, resolved),
  ];
  const sites = textSites(definition, resolved);
  errors.push(...checkLocaleCompleteness(definition, sites));
  errors.push(...checkBlankText(sites));
  errors.push(...checkAuthoredMessages(resolved));
  if (errors.length > 0) {
    return err(errors);
  }

  // Only once the draft is publishable: a warning describes a snapshot that
  // exists.
  const warnings: PublishWarning[] = [
    ...checkMultiChoiceSameStepTargets(definition, resolved),
    ...checkPatternAmbiguity(resolved),
    ...checkDateBoundComparability(resolved),
    ...checkConsentConditions(definition, resolved),
  ];

  const questions: QuestionVersionRecord[] = [];
  const seen = new Set<QuestionId>();
  for (const { questionId } of documentOrder(definition)) {
    const record = resolved.get(questionId);
    if (record !== undefined && !seen.has(questionId)) {
      seen.add(questionId);
      questions.push(record);
    }
  }

  const snapshot: FrozenSnapshot = deepFreeze(
    structuredClone({
      definition,
      questions,
      semanticsVersion: SEMANTICS_VERSION,
      schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    }),
  );
  return ok({ snapshot, warnings });
}
