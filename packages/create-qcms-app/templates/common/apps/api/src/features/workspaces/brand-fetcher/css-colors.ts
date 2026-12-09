/**
 * Every scan is one forward pass over text already held to the F6 byte caps, and these
 * bound how much of it is examined, so a hostile page costs linear time and no more.
 */
export const SCAN_LIMITS = {
  /** A tag longer than this is skipped unread. */
  maxTagLength: 8_192,
  /** `<link>`, `<meta>` and `<style>` tags read, in document order. */
  maxTags: 4_096,
  /** CSS blocks read, counted at each closing brace. */
  maxRules: 65_536,
  /** Colour tokens weighed for the ranking. */
  maxColorTokens: 16_384,
  /** The longest `rgb()` token read. */
  maxColorFunctionLength: 64,
  /** The longest value a colour is read from. */
  maxColorValueLength: 128,
  /** Selectors read for one rule, so a 10,000-way selector list costs a constant. */
  maxSelectors: 32,
} as const;

function hex2(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .padStart(2, "0");
}

/** A CSS colour as `#rrggbb`, or undefined for anything that is not a plain hex or `rgb()`. */
export function cssColor(value: string | undefined): string | undefined {
  const text = (value ?? "").slice(0, SCAN_LIMITS.maxColorValueLength).trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,8})\b/u.exec(text)?.[1];
  if (hex !== undefined) {
    if (hex.length === 3 || hex.length === 4)
      return `#${[...hex.slice(0, 3)].map((c) => c + c).join("")}`;
    if (hex.length === 6 || hex.length === 8) return `#${hex.slice(0, 6)}`;
    return undefined;
  }
  const inner = /^rgba?\(([^)]*)\)/u.exec(text)?.[1];
  if (inner === undefined) return undefined;
  const channels = inner
    .split(/[\s,/]+/u)
    .filter((part) => part !== "")
    .slice(0, 3)
    .map(Number);
  if (channels.length !== 3 || channels.some((c) => !Number.isInteger(c))) return undefined;
  return `#${channels.map(hex2).join("")}`;
}

export function channels(color: string): [number, number, number] {
  return [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16)) as [
    number,
    number,
    number,
  ];
}

/** Greys, blacks and whites are nobody's brand colour, so they are never a candidate. */
export const CHROMATIC_SPREAD = 48;

export function isChromatic(red: number, green: number, blue: number): boolean {
  return Math.max(red, green, blue) - Math.min(red, green, blue) >= CHROMATIC_SPREAD;
}

export function chromatic(color: string): boolean {
  return isChromatic(...channels(color));
}

export function hexOf(red: number, green: number, blue: number): string {
  return `#${[red, green, blue].map(hex2).join("")}`;
}

export interface Rule {
  readonly selectors: readonly string[];
  readonly declarations: readonly (readonly [string, string])[];
}

/** Innermost blocks only, so a rule inside `@media` reads as its own selector. */
export function rulesOf(css: string): Rule[] {
  const rules: Rule[] = [];
  let from = 0;
  for (let read = 0; read < SCAN_LIMITS.maxRules; read += 1) {
    const end = css.indexOf("}", from);
    if (end === -1) break;
    const piece = css.slice(from, end);
    from = end + 1;
    const open = piece.lastIndexOf("{");
    if (open === -1) continue;
    const head = piece.slice(0, open);
    const selector = head.slice(Math.max(head.lastIndexOf("{"), head.lastIndexOf(";")) + 1);
    rules.push({
      selectors: selector
        .split(",")
        .slice(0, SCAN_LIMITS.maxSelectors)
        .map((part) => part.trim().toLowerCase()),
      declarations: piece
        .slice(open + 1)
        .split(";")
        .map((declaration) => declaration.split(":"))
        .filter((parts) => parts.length >= 2)
        .map((parts) => [parts[0]!.trim().toLowerCase(), parts.slice(1).join(":").trim()] as const),
    });
  }
  return rules;
}

/**
 * What a colour is doing where it was found. A site paints its brand on headers, navigation
 * and buttons; it repeats its text and link colours most, which is why frequency alone
 * reads a link blue as the brand.
 */
const ROLE_WEIGHTS = {
  logo: 11,
  primarySurface: 10,
  themeColor: 9,
  brandProperty: 8,
  surface: 4,
  accent: 3,
  text: 1,
} as const;

export type ColorRole = keyof typeof ROLE_WEIGHTS;

/** Roles a site only gives a colour it means as its own, so agreement between them counts. */
const STRONG_ROLES = new Set<ColorRole>(["logo", "primarySurface", "themeColor", "brandProperty"]);

/** Headers, navigation, buttons and calls to action: where a brand colour is painted. */
const PRIMARY_SURFACE =
  /(?:^|[\s,>+~(])(?:header|nav|button)\b|\bbtn\b|button|\bcta\b|hero|masthead|navbar|navigation|banner|\bbrand\b|primary-(?:bg|background|button|action)/u;

const BACKGROUND_PROPERTIES = new Set(["background", "background-color", "background-image"]);
const TEXT_PROPERTIES = new Set(["color", "-webkit-text-fill-color"]);
const ACCENT_PROPERTIES = new Set(["fill", "stroke", "accent-color", "caret-color"]);

function isBorder(property: string): boolean {
  return property === "border" || property.startsWith("border-");
}

function roleOf(property: string, selectors: readonly string[]): ColorRole | undefined {
  if (BACKGROUND_PROPERTIES.has(property)) {
    return selectors.some((selector) => PRIMARY_SURFACE.test(selector))
      ? "primarySurface"
      : "surface";
  }
  if (ACCENT_PROPERTIES.has(property) || isBorder(property)) return "accent";
  return TEXT_PROPERTIES.has(property) ? "text" : undefined;
}

/** A custom property a site declares its own colour under, which `--*secondary*` is not. */
const BRAND_PROPERTY = /^--(?!.*secondary).*(?:primary|brand|accent)/u;

/** Fixed-width alternatives with no nested quantifier: each start position costs a constant. */
const COLOR_TOKEN = /#[0-9a-f]{3,8}\b|rgba?\(/giu;

/** Every colour in one declaration's value, so a gradient or a shorthand gives up all of them. */
function valueColors(value: string): string[] {
  const text = value.slice(0, SCAN_LIMITS.maxColorValueLength);
  const found: string[] = [];
  for (const match of text.matchAll(COLOR_TOKEN)) {
    const start = match.index;
    let token = match[0];
    if (!token.startsWith("#")) {
      const close = text.indexOf(")", start);
      if (close === -1 || close - start >= SCAN_LIMITS.maxColorFunctionLength) continue;
      token = text.slice(start, close + 1);
    }
    const color = cssColor(token);
    if (color !== undefined) found.push(color);
  }
  return found;
}

interface Tally {
  weight: number;
  readonly strong: Set<ColorRole>;
  count: number;
}

function record(tallies: Map<string, Tally>, color: string, role: ColorRole): void {
  const weight = ROLE_WEIGHTS[role];
  const held = tallies.get(color);
  if (held === undefined) {
    tallies.set(color, {
      weight,
      strong: new Set(STRONG_ROLES.has(role) ? [role] : []),
      count: 1,
    });
    return;
  }
  held.weight = Math.max(held.weight, weight);
  held.count += 1;
  if (STRONG_ROLES.has(role)) held.strong.add(role);
}

const STRONG_ROLES_COUNTED = 3;
const OCCURRENCES_COUNTED = 999;

/** Role first, then how many roles agree, then how often it is used: never frequency alone. */
function score(tally: Tally): number {
  return (
    tally.weight * 1_000_000 +
    Math.min(tally.strong.size, STRONG_ROLES_COUNTED) * 1_000 +
    Math.min(tally.count, OCCURRENCES_COUNTED)
  );
}

/** Two colours this close read as one choice, so the lower-scoring one is not offered again. */
const MERGE_DISTANCE = 32;

function near(left: string, right: string): boolean {
  const a = channels(left);
  const b = channels(right);
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < MERGE_DISTANCE;
}

export const CANDIDATES_MAX = 5;

/**
 * The colours a site might mean as its brand, best first. `themeColor` is what the page
 * declares, `logoColor` the dominant chromatic colour of the logo that was fetched; both
 * are signals beside the stylesheet rather than an override of it.
 */
function declaredRole(property: string, selectors: readonly string[]): ColorRole | undefined {
  if (!property.startsWith("--")) return roleOf(property, selectors);
  return BRAND_PROPERTY.test(property) ? "brandProperty" : undefined;
}

/** Each colour in one rule, with the role its property gives it, bounded by the token cap. */
function tallyRule(tallies: Map<string, Tally>, rule: Rule, read: number): number {
  let counted = read;
  for (const [property, value] of rule.declarations) {
    if (counted > SCAN_LIMITS.maxColorTokens) break;
    const role = declaredRole(property, rule.selectors);
    if (role === undefined) continue;
    for (const color of valueColors(value)) {
      counted += 1;
      if (counted > SCAN_LIMITS.maxColorTokens) break;
      if (chromatic(color)) record(tallies, color, role);
    }
  }
  return counted;
}

function best(tallies: Map<string, Tally>): string[] {
  const ranked = [...tallies.entries()]
    .map(([color, tally]) => ({ color, score: score(tally) }))
    .sort((a, b) => b.score - a.score || a.color.localeCompare(b.color));
  const kept: string[] = [];
  for (const { color } of ranked) {
    if (kept.length >= CANDIDATES_MAX) break;
    if (!kept.some((held) => near(held, color))) kept.push(color);
  }
  return kept;
}

export function rankCandidates(input: {
  readonly themeColor: string | undefined;
  readonly rules: readonly Rule[];
  readonly logoColor: string | undefined;
}): string[] {
  const tallies = new Map<string, Tally>();
  const declared = cssColor(input.themeColor);
  if (declared !== undefined && chromatic(declared)) record(tallies, declared, "themeColor");
  if (input.logoColor !== undefined && chromatic(input.logoColor)) {
    record(tallies, input.logoColor, "logo");
  }
  let read = 0;
  for (const rule of input.rules) read = tallyRule(tallies, rule, read);
  return best(tallies);
}

const ROOT_SELECTORS = new Set(["html", "body", ":root"]);

/** A selector that plainly names a heading, element or class, and nothing that merely contains one. */
const HEADING_SELECTOR = /(?:^|[\s,>+~(])h[1-3]\b|heading|headline/u;

function declarationOn(
  rules: readonly Rule[],
  property: string,
  matches: (selector: string) => boolean,
): string | undefined {
  let found: string | undefined;
  for (const rule of rules) {
    if (!rule.selectors.some(matches)) continue;
    for (const [name, value] of rule.declarations) {
      if (name === property && value !== "") found = value;
    }
  }
  return found;
}

export const FONT_FAMILY_MAX = 500;

/**
 * The face a site sets its headings in, falling back to the root face. The heading face is
 * what a derive is asked for, and a site that sets one rarely sets it on `body`.
 */
export function headingFontFamily(rules: readonly Rule[]): string | undefined {
  const heading = declarationOn(rules, "font-family", (selector) =>
    HEADING_SELECTOR.test(selector),
  );
  const root = declarationOn(rules, "font-family", (selector) => ROOT_SELECTORS.has(selector));
  return (heading ?? root)?.slice(0, FONT_FAMILY_MAX);
}

export function rootDeclarations(rules: readonly Rule[]): Map<string, string> {
  const declarations = new Map<string, string>();
  for (const rule of rules) {
    if (!rule.selectors.some((selector) => ROOT_SELECTORS.has(selector))) continue;
    for (const [property, value] of rule.declarations) declarations.set(property, value);
  }
  return declarations;
}

export function customProperty(
  rules: readonly Rule[],
  names: readonly string[],
): string | undefined {
  const declarations = rules.flatMap((rule) => rule.declarations);
  for (const name of names) {
    for (const [property, value] of declarations) {
      if (property.startsWith("--") && property.includes(name)) {
        const color = cssColor(value);
        if (color !== undefined) return color;
      }
    }
  }
  return undefined;
}
