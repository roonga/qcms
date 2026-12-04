import type { A2UIStepDocument } from "@roonga/qcms-ui";
import { documentForVisible } from "@roonga/qcms-ui";
import {
  instanceLabels,
  messagesOf,
  questionLabels,
  questionMessages,
  questionPositions,
} from "@roonga/qcms-ui/step-errors";

export {
  documentForVisible,
  instanceLabels,
  messagesOf,
  questionLabels,
  questionMessages,
  questionPositions,
};

interface MutableNode {
  type: string;
  props?: Record<string, unknown>;
  children?: MutableNode | MutableNode[] | string;
}

function questionName(node: MutableNode): string | undefined {
  const name = node.props?.name;
  return typeof name === "string" ? name : undefined;
}

function forEachNode(node: MutableNode, visit: (node: MutableNode) => void): void {
  visit(node);
  const { children } = node;
  if (children === undefined || typeof children === "string") return;
  if (Array.isArray(children)) {
    for (const child of children) forEachNode(child, visit);
    return;
  }
  forEachNode(children, visit);
}

export type CommitMoment = "change" | "completion" | "blur" | "groupExit";

const COMMIT_MOMENT_BY_CONTROL: ReadonlyMap<string, CommitMoment> = new Map<string, CommitMoment>([
  ["RadioGroup", "change"],
  ["Select", "change"],
  ["DatePicker", "completion"],
  ["NumberField", "blur"],
  ["TextArea", "blur"],
  ["TextField", "blur"],
  ["CheckboxGroup", "groupExit"],
  // One box, so the tick IS the whole answer: `change`, as for the other discrete
  // controls. `groupExit` is the checkbox GROUP's moment because there the answer is the
  // set, and a respondent who has not finished ticking has not answered yet (ADR-31).
  ["Consent", "change"],
]);

// The conservative default for a control the map above does not name, so an unrecognised
// one can never post mid-entry.
export const DEFAULT_COMMIT_MOMENT: CommitMoment = "blur";

/**
 * Reading the control kind out of the compiled document is what separates a
 * `singleChoice`, which commits on change, from a `date` or a `longText`, which are also
 * strings and commit later. Presentation over the API's projection, never rule
 * evaluation (R2).
 */
export function commitMoments(document: A2UIStepDocument): ReadonlyMap<string, CommitMoment> {
  const moments = new Map<string, CommitMoment>();
  forEachNode(document.root, (node) => {
    const name = questionName(node);
    if (name === undefined) return;
    const moment = COMMIT_MOMENT_BY_CONTROL.get(node.type);
    if (moment !== undefined) moments.set(name, moment);
  });
  return moments;
}
