import { IntlMessageFormat } from "intl-messageformat";

/** The values a template's arguments take. A number is written as typed, never grouped. */
export type MessageParams = Readonly<Record<string, string | number>>;

/** One ICU MessageFormat template per key: the shape every language's catalog for an app shares. */
export type Catalog<K extends string> = Readonly<Record<K, string>>;

export type Translate<K extends string> = (key: K, params?: MessageParams) => string;

interface AstNode {
  readonly type: number;
  readonly value?: unknown;
  readonly options?: Readonly<Record<string, { readonly value: readonly AstNode[] }>>;
  readonly children?: readonly AstNode[];
}

// The parser's element type numbers: 1 is a plain `{name}` argument.
const ARGUMENT = 1;

function plainArguments(nodes: readonly AstNode[], into: Set<string>): Set<string> {
  for (const node of nodes) {
    if (node.type === ARGUMENT && typeof node.value === "string") into.add(node.value);
    for (const option of Object.values(node.options ?? {})) plainArguments(option.value, into);
    if (node.children !== undefined) plainArguments(node.children, into);
  }
  return into;
}

interface Compiled {
  readonly format: IntlMessageFormat;
  readonly plain: ReadonlySet<string>;
}

function compile(template: string, language: string): Compiled | undefined {
  try {
    // Tags are text here: a catalog value is plain copy, never markup.
    const format = new IntlMessageFormat(template, language, undefined, { ignoreTag: true });
    // The parser's AST is not part of the library's typed surface.
    const plain = plainArguments(format.getAst() as unknown as readonly AstNode[], new Set());
    return { format, plain };
  } catch {
    return undefined;
  }
}

/**
 * A missing plain argument stays as its literal `{name}` so it is visible in review, and a
 * template that cannot be parsed or formatted is returned as written rather than throwing.
 */
function run(compiled: Compiled | undefined, template: string, params: MessageParams): string {
  if (compiled === undefined) return template;
  const values: Record<string, string | number> = { ...params };
  for (const name of compiled.plain) {
    if (!Object.hasOwn(values, name)) values[name] = `{${name}}`;
  }
  try {
    return String(compiled.format.format(values));
  } catch {
    return template;
  }
}

/** Whether a template parses as ICU MessageFormat, for a catalog's own tests. */
export function isMessageTemplate(template: string, language: string): boolean {
  return compile(template, language) !== undefined;
}

/** Formats one template on its own, for wording a host hands over outside a catalog. */
export function formatMessage(
  template: string,
  language: string,
  params: MessageParams = {},
): string {
  return run(compile(template, language), template, params);
}

/**
 * A `t` over one catalog. `language` is the catalog's own language, which picks the plural
 * forms; it is not the formatting locale. `defaults` fill arguments a call does not pass.
 */
export function createTranslator<K extends string>(
  catalog: Catalog<K>,
  language: string,
  defaults: MessageParams = {},
): Translate<K> {
  const cache = new Map<K, Compiled | undefined>();
  return (key, params) => {
    const template = catalog[key];
    let compiled = cache.get(key);
    if (compiled === undefined && !cache.has(key)) {
      compiled = compile(template, language);
      cache.set(key, compiled);
    }
    return run(compiled, template, { ...defaults, ...params });
  };
}
