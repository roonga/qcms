import { questionIdOfField } from "@roonga/qcms-ui/repeat-node";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function childList(node: Record<string, unknown>): readonly unknown[] {
  const children = node["children"];
  if (Array.isArray(children)) return children;
  return children === undefined ? [] : [children];
}

/**
 * The question's own label as the compiled step spells it. Read from the document rather than the
 * drawn control, whose first label can belong to one of the question's options.
 */
export function questionLabelInStep(root: unknown, questionId: string): string | undefined {
  const queue: unknown[] = [root];
  while (queue.length > 0) {
    const node = queue.shift();
    if (!isRecord(node)) continue;
    const props = node["props"];
    if (isRecord(props)) {
      const name = props["name"];
      const label = props["label"];
      if (
        typeof name === "string" &&
        typeof label === "string" &&
        label !== "" &&
        questionIdOfField(name) === questionId
      ) {
        return label;
      }
    }
    queue.push(...childList(node));
  }
  return undefined;
}
