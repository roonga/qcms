/**
 * The pure projection from a published snapshot to A2UI documents, plus the
 * step-resolver seam (ARCHITECTURE §12). React-free, and never a runtime
 * `@a2ra/core` import.
 */
export { compileForm, compileFormWith } from "./compile.js";

export {
  COMPARISONS_PROP,
  compiledComparisons,
  type CompiledComparison,
  type CompiledComparisons,
} from "./comparisons.js";

export { HONEYPOT_FIELD_NAME, HONEYPOT_NODE_TYPE, honeypotNode } from "./honeypot.js";

export {
  BOOLEAN_AFFIRMATION,
  BOOLEAN_FALSE_VALUE,
  BOOLEAN_TRUE_VALUE,
  CONSENT_NODE_TYPE,
  SINGLE_CHOICE_SELECT_THRESHOLD,
  questionToNode,
  type TextResolver,
} from "./mapping.js";

export {
  REMOVE_LABEL_PLACEHOLDER,
  REPEAT_ACTION_LEXICON,
  REPEAT_GROUP_NODE_TYPE,
  addItemNoun,
  repeatGroupNode,
} from "./repeat-group.js";

export {
  staticStepResolver,
  type StepResolver,
  type StepResolverContext,
} from "./step-resolver.js";

export type { A2UIDocument, A2UINode, CompiledForm } from "./types.js";

export { A2UI_SPEC_VERSION, COMPILER_VERSION } from "./version.js";
