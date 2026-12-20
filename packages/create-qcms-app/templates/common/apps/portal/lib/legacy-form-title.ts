/** The first compiler of generation `v6`, which stopped opening the first step with the form title. */
const FORM_TITLE_DROPPED_IN = [0, 5, 0] as const;

interface Node {
  readonly type?: unknown;
  readonly props?: { readonly as?: unknown };
  readonly children?: unknown;
}

function compiledBeforeV6(compilerVersion: string): boolean {
  const match = /^(\d+)\.(\d+)\.(\d+)$/u.exec(compilerVersion);
  if (match === null) return false;
  const parts = match.slice(1).map(Number);
  for (const [index, floor] of FORM_TITLE_DROPPED_IN.entries()) {
    const part = parts[index] ?? 0;
    if (part !== floor) return part < floor;
  }
  return false;
}

function isNode(value: unknown): value is Node {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function childrenOf(node: Node): readonly unknown[] | undefined {
  return Array.isArray(node.children) ? (node.children as readonly unknown[]) : undefined;
}

/**
 * A step as drawn: before `v6` the first step opened with the form title, which the header
 * now names, so the root's first child loses its leading `h1`, the node `v6` dropped
 * (`golden-corpus.test.ts`). Any other shape is drawn as stored; the store is never changed.
 */
export function withoutLegacyFormTitle<Document extends { readonly root: unknown } | null>(
  document: Document,
  compilerVersion: string,
): Document {
  if (document === null || !compiledBeforeV6(compilerVersion) || !isNode(document.root)) {
    return document;
  }
  const root = document.root;
  const [flex, ...siblings] = childrenOf(root) ?? [];
  if (!isNode(flex)) return document;
  const [head, ...rest] = childrenOf(flex) ?? [];
  if (!isNode(head) || head.type !== "Text" || head.props?.as !== "h1") return document;
  return { ...document, root: { ...root, children: [{ ...flex, children: rest }, ...siblings] } };
}
