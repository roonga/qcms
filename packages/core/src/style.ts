import { z } from "zod";

import {
  type Appearance,
  type AppearanceColorToken,
  type AppearancePalette,
  CONTRAST_PAIRS,
  CONTRAST_THRESHOLDS,
  contrastRatio,
  PALETTE_KINDS,
  type PaletteKind,
} from "./appearance.js";
import type { Result } from "./errors.js";
import { parseWithCode } from "./internal/parse.js";
import {
  CORNER_RADII,
  isLiveStyleHook,
  STYLE_HOOK_PREFIX,
  STYLE_HOOKS,
  STYLE_SECTIONS,
  type StyleHook,
  type StyleHookType,
  type StyleSection,
  styleHookByName,
  TEMPLATE_VERSION,
} from "./style-hooks.js";

/** Decision 32, file half: the uploaded file, its declarations, and the stored typed data. */
export const STYLE_LIMITS = {
  fileBytes: 65_536,
  declarations: 400,
  storedBytes: 32_768,
} as const;

/** A measured pair this close above its minimum is reported as a warning. */
export const STYLE_CONTRAST_MARGIN = 0.3;

const HOOK_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;
/** The characters a canonical value can hold: a hex colour, a number with its unit, a keyword. */
const STORED_VALUE = /^[#a-z0-9.-]{1,64}$/u;
const SectionValues = z.record(z.string().max(64).regex(HOOK_NAME), z.string().regex(STORED_VALUE));

/** A style sheet as QCMS stores it: canonical values by section and hook name. */
export const StyleData = z.strictObject({
  templateVersion: z.number().int().min(1),
  sections: z.strictObject(
    // Object.fromEntries widens the keys; the entries are exactly STYLE_SECTIONS.
    Object.fromEntries(
      STYLE_SECTIONS.map((section) => [section, SectionValues.optional()]),
    ) as Record<StyleSection, z.ZodOptional<typeof SectionValues>>,
  ),
});
export type StyleData = z.infer<typeof StyleData>;

export function parseStyleData(value: unknown): Result<StyleData> {
  return parseWithCode(StyleData, "INVALID_STYLE_DATA", "StyleData", value);
}

export type StyleValueResult =
  | { readonly ok: true; readonly value: string }
  | { readonly ok: false; readonly code: "INVALID_VALUE"; readonly expected: string }
  | {
      readonly ok: false;
      readonly code: "OUT_OF_RANGE";
      readonly min: string;
      readonly max: string;
    };

const HEX = /^#[0-9a-f]{6}$/u;
const DECIMAL = /^(\d{1,4}(?:\.\d{1,4})?|\.\d{1,4})([a-z]*)$/u;
const INTEGER = /^\d{1,4}$/u;

function canonicalNumber(text: string): number {
  return Number(text);
}

function measured(
  type: { readonly min: number; readonly max: number; readonly unit: string },
  text: string,
): StyleValueResult {
  const match = DECIMAL.exec(text);
  const amount = match?.[1];
  const unit = match?.[2] ?? "";
  const expected = `a number in ${type.unit}`;
  if (amount === undefined) return { ok: false, code: "INVALID_VALUE", expected };
  const number = canonicalNumber(amount);
  if (unit !== type.unit && !(unit === "" && number === 0)) {
    return { ok: false, code: "INVALID_VALUE", expected };
  }
  if (number < type.min || number > type.max) {
    return {
      ok: false,
      code: "OUT_OF_RANGE",
      min: `${String(type.min)}${type.unit}`,
      max: `${String(type.max)}${type.unit}`,
    };
  }
  return { ok: true, value: `${String(number)}${type.unit}` };
}

function counted(type: Extract<StyleHookType, { kind: "number" }>, text: string): StyleValueResult {
  const match = type.integer ? INTEGER.exec(text) : DECIMAL.exec(text);
  const expected = type.integer ? "a whole number" : "a number";
  if (match === null || (match[2] ?? "") !== "") {
    return { ok: false, code: "INVALID_VALUE", expected };
  }
  const number = canonicalNumber(match[1] ?? match[0]);
  if (number < type.min || number > type.max) {
    return { ok: false, code: "OUT_OF_RANGE", min: String(type.min), max: String(type.max) };
  }
  return { ok: true, value: String(number) };
}

/** One value against one hook type: its canonical text, or why it is refused. Never echoes the value. */
export function validateStyleValue(type: StyleHookType, raw: string): StyleValueResult {
  const text = raw.trim().toLowerCase();
  switch (type.kind) {
    case "color":
      return HEX.test(text)
        ? { ok: true, value: text }
        : { ok: false, code: "INVALID_VALUE", expected: "a 6-digit hex colour" };
    case "length":
    case "time":
      return measured(type, text);
    case "number":
      return counted(type, text);
    case "keyword":
      return type.values.includes(text)
        ? { ok: true, value: text }
        : { ok: false, code: "INVALID_VALUE", expected: `one of ${type.values.join(", ")}` };
    default: {
      const unreachable: never = type;
      return unreachable;
    }
  }
}

export const STYLE_FINDING_CODES = [
  "TEMPLATE_VERSION_UNSUPPORTED",
  "TOO_MANY_DECLARATIONS",
  "STORED_DATA_TOO_LARGE",
  "UNKNOWN_HOOK",
  "HOOK_REMOVED",
  "SECTION_NOT_ALLOWED",
  "DUPLICATE_HOOK",
  "INVALID_VALUE",
  "OUT_OF_RANGE",
  "CONTRAST_TOO_LOW",
  "CONTRAST_NEAR_THRESHOLD",
  "DEPRECATED_HOOK",
] as const;
export type StyleFindingCode = (typeof STYLE_FINDING_CODES)[number];

/** One finding of a style check. It names hooks, sections, bounds and ratios, never a value. */
export interface StyleFinding {
  readonly severity: "error" | "warning";
  readonly code: StyleFindingCode;
  readonly message: string;
  readonly hook?: string;
  readonly section?: StyleSection;
  readonly line?: number;
  readonly column?: number;
  readonly expected?: string;
  readonly min?: string;
  readonly max?: string;
  readonly mode?: PaletteKind;
  readonly against?: string;
  readonly ratio?: number;
  readonly required?: number;
}

/** One `--qcms-*` declaration as a parser read it, with where it was in the file. */
export interface StyleDeclaration {
  readonly section: StyleSection;
  readonly property: string;
  readonly value: string;
  readonly line?: number;
  readonly column?: number;
}

export interface StyleCheck {
  /** The canonical data, or null when any finding is an error. */
  readonly data: StyleData | null;
  readonly findings: readonly StyleFinding[];
}

export interface StyleCheckOptions {
  /** The version the file's header declares; the current version when it declares none. */
  readonly templateVersion?: number;
}

function error(
  code: StyleFindingCode,
  message: string,
  at: Partial<StyleFinding> = {},
): StyleFinding {
  return { ...at, severity: "error", code, message };
}

function located(declaration: StyleDeclaration, name?: string): Partial<StyleFinding> {
  return {
    section: declaration.section,
    ...(name === undefined ? {} : { hook: name }),
    ...(declaration.line === undefined ? {} : { line: declaration.line }),
    ...(declaration.column === undefined ? {} : { column: declaration.column }),
  };
}

function hookOf(
  declaration: StyleDeclaration,
): { readonly entry: StyleHook; readonly name: string } | StyleFinding {
  const name = declaration.property.startsWith(STYLE_HOOK_PREFIX)
    ? declaration.property.slice(STYLE_HOOK_PREFIX.length)
    : undefined;
  const entry = name === undefined ? undefined : styleHookByName(name);
  if (name === undefined || entry === undefined) {
    return error("UNKNOWN_HOOK", "Not a hook of the style template.", located(declaration));
  }
  if (!isLiveStyleHook(entry)) {
    return error(
      "HOOK_REMOVED",
      `--qcms-${name} was removed in template version ${String(entry.removedIn)}.`,
      located(declaration, name),
    );
  }
  return { entry, name };
}

function valueFinding(
  result: Exclude<StyleValueResult, { ok: true }>,
  name: string,
  at: Partial<StyleFinding>,
): StyleFinding {
  return result.code === "OUT_OF_RANGE"
    ? error("OUT_OF_RANGE", `--qcms-${name} must be ${result.min} to ${result.max}.`, {
        ...at,
        min: result.min,
        max: result.max,
      })
    : error("INVALID_VALUE", `--qcms-${name} takes ${result.expected}.`, {
        ...at,
        expected: result.expected,
      });
}

interface Accepted {
  readonly section: StyleSection;
  readonly name: string;
  readonly value: string;
}

function acceptDeclaration(
  declaration: StyleDeclaration,
  seen: Set<string>,
  findings: StyleFinding[],
): Accepted | undefined {
  const found = hookOf(declaration);
  if ("severity" in found) {
    findings.push(found);
    return undefined;
  }
  const { entry } = found;
  const at = located(declaration, found.name);
  if (entry.deprecatedIn !== undefined && entry.deprecatedIn <= TEMPLATE_VERSION) {
    const instead = entry.replacedBy === undefined ? "" : ` Use --qcms-${entry.replacedBy}.`;
    findings.push({
      ...at,
      severity: "warning",
      code: "DEPRECATED_HOOK",
      message: `--qcms-${found.name} is deprecated.${instead}`,
    });
  }
  const target = entry.replacedBy === undefined ? entry : styleHookByName(entry.replacedBy);
  if (target === undefined || !target.sections.includes(declaration.section)) {
    findings.push(
      error(
        "SECTION_NOT_ALLOWED",
        `--qcms-${found.name} is not allowed in the ${declaration.section} section.`,
        at,
      ),
    );
    return undefined;
  }
  const key = `${declaration.section} ${target.name}`;
  if (seen.has(key)) {
    findings.push(
      error("DUPLICATE_HOOK", `--qcms-${target.name} is set twice in one section.`, at),
    );
    return undefined;
  }
  seen.add(key);
  const result = validateStyleValue(target.type, declaration.value);
  if (!result.ok) {
    findings.push(valueFinding(result, found.name, at));
    return undefined;
  }
  return { section: declaration.section, name: target.name, value: result.value };
}

const HOOK_ORDER = new Map(STYLE_HOOKS.map((entry, index) => [entry.name, index]));

function orderOf(name: string): number {
  return HOOK_ORDER.get(name) ?? Number.MAX_SAFE_INTEGER;
}

function codeUnitOrder(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** The data with sections and hooks in registry order and empty sections left out. */
export function canonicalStyleData(data: StyleData): StyleData {
  const sections: Partial<Record<StyleSection, Record<string, string>>> = {};
  for (const section of STYLE_SECTIONS) {
    const values = data.sections[section];
    if (values === undefined) continue;
    const names = Object.keys(values).sort(
      (a, b) => orderOf(a) - orderOf(b) || codeUnitOrder(a, b),
    );
    if (names.length === 0) continue;
    sections[section] = Object.fromEntries(names.map((name) => [name, values[name] ?? ""]));
  }
  return { templateVersion: data.templateVersion, sections };
}

/** A stored entry under the live hook that honours it, with its canonical value, or undefined. */
export function servableStyleEntry(
  section: StyleSection,
  name: string,
  raw: string,
): { readonly entry: StyleHook; readonly value: string } | undefined {
  const named = styleHookByName(name);
  if (named === undefined || !isLiveStyleHook(named)) return undefined;
  const entry = named.replacedBy === undefined ? named : styleHookByName(named.replacedBy);
  if (entry === undefined || !isLiveStyleHook(entry) || !entry.sections.includes(section)) {
    return undefined;
  }
  const result = validateStyleValue(entry.type, raw);
  return result.ok ? { entry, value: result.value } : undefined;
}

/**
 * The entries the current registry still honours, renamed and canonical, the first of a hook in a
 * section kept. Stored data passes through it before anything is measured, served or exported.
 */
export function servableStyleData(data: StyleData): StyleData {
  const sections: Partial<Record<StyleSection, Record<string, string>>> = {};
  for (const section of STYLE_SECTIONS) {
    const values: Record<string, string> = {};
    for (const [name, raw] of Object.entries(canonicalStyleData(data).sections[section] ?? {})) {
      const served = servableStyleEntry(section, name, raw);
      if (served !== undefined && values[served.entry.name] === undefined) {
        values[served.entry.name] = served.value;
      }
    }
    sections[section] = values;
  }
  return canonicalStyleData({ templateVersion: data.templateVersion, sections });
}

/** The canonical JSON a style sheet is stored and keyed as. */
export function serializeStyleData(data: StyleData): string {
  return JSON.stringify(canonicalStyleData(data));
}

function buildData(accepted: readonly Accepted[]): StyleData {
  const sections: Partial<Record<StyleSection, Record<string, string>>> = {};
  for (const entry of accepted) {
    const values = sections[entry.section] ?? {};
    values[entry.name] = entry.value;
    sections[entry.section] = values;
  }
  return canonicalStyleData({ templateVersion: TEMPLATE_VERSION, sections });
}

/**
 * Checks a file's declarations against the registry, the limits and the static contrast pairs
 * over the form's appearance. Every finding is reported, not only the first.
 */
export function checkStyleDeclarations(
  declarations: readonly StyleDeclaration[],
  appearance: Appearance,
  options: StyleCheckOptions = {},
): StyleCheck {
  const version = options.templateVersion ?? TEMPLATE_VERSION;
  if (!Number.isInteger(version) || version < 1 || version > TEMPLATE_VERSION) {
    return {
      data: null,
      findings: [
        error(
          "TEMPLATE_VERSION_UNSUPPORTED",
          `This release reads style template versions 1 to ${String(TEMPLATE_VERSION)}.`,
        ),
      ],
    };
  }
  const findings: StyleFinding[] = [];
  if (declarations.length > STYLE_LIMITS.declarations) {
    findings.push(
      error(
        "TOO_MANY_DECLARATIONS",
        `A style sheet holds at most ${String(STYLE_LIMITS.declarations)} declarations.`,
      ),
    );
  }
  const seen = new Set<string>();
  const accepted = declarations.flatMap((declaration) => {
    const entry = acceptDeclaration(declaration, seen, findings);
    return entry === undefined ? [] : [entry];
  });
  const data = buildData(accepted);
  const bytes = new TextEncoder().encode(serializeStyleData(data)).length;
  if (bytes > STYLE_LIMITS.storedBytes) {
    findings.push(
      error(
        "STORED_DATA_TOO_LARGE",
        `A style sheet's stored data holds at most ${String(STYLE_LIMITS.storedBytes)} bytes.`,
      ),
    );
  }
  findings.push(...checkStyleContrast(data, appearance));
  const failed = findings.some((finding) => finding.severity === "error");
  return { data: failed ? null : data, findings };
}

/** The data as declarations, so stored data is re-checked by the same path as a file. */
export function styleDeclarationsOf(data: StyleData): StyleDeclaration[] {
  return STYLE_SECTIONS.flatMap((section) =>
    Object.entries(data.sections[section] ?? {}).map(([name, text]) => ({
      section,
      property: `${STYLE_HOOK_PREFIX}${name}`,
      value: text,
    })),
  );
}

/** Re-validates stored data against the current registry, as a draft save and publish do. */
export function checkStyleData(data: StyleData, appearance: Appearance): readonly StyleFinding[] {
  return checkStyleDeclarations(styleDeclarationsOf(data), appearance, {
    templateVersion: data.templateVersion,
  }).findings;
}

export interface StyleContrastPair {
  readonly foreground: string;
  readonly background: string;
  readonly kind: "text" | "non-text";
}

function pairs(
  kind: StyleContrastPair["kind"],
  foregrounds: readonly string[],
  backgrounds: readonly string[],
): StyleContrastPair[] {
  return foregrounds.flatMap((foreground) =>
    backgrounds.map((background) => ({ foreground, background, kind })),
  );
}

const CARD_TEXT = [
  "step-title-color",
  "label-color",
  "hint-color",
  "required-mark-color",
  "field-error-color",
];
const CARD_EDGES = [
  "focus-ring-color",
  "button-secondary-edge-color",
  "choice-selected-mark",
  "error-summary-edge-color",
];
const CARD_BACKGROUNDS = ["card-background", "group-card-background"];
/** Vendored option text and the Appearance control read these directly and take no hook. */
const PALETTE_TEXT = ["color-text", "color-text-muted"];

/**
 * The pairs the part hooks add, by hook name, measured beside the kernel's `CONTRAST_PAIRS` and
 * never inside it, so a stored appearance keeps its verdict.
 */
export const STYLE_CONTRAST_PAIRS: readonly StyleContrastPair[] = [
  ...pairs(
    "text",
    ["header-brand-color", "header-form-name-color", "progress-text-color"],
    ["header-background"],
  ),
  ...pairs("text", ["rail-marker-done-text"], ["rail-marker-done-background"]),
  // A vendored field's error message and required mark read color-danger directly.
  ...pairs("text", [...CARD_TEXT, ...PALETTE_TEXT, "color-danger"], CARD_BACKGROUNDS),
  ...pairs("text", PALETTE_TEXT, ["header-background"]),
  ...pairs("text", ["control-text", "control-placeholder"], ["control-background"]),
  // The vendored select, date field and number field draw their text, chevron and steppers in these.
  ...pairs("text", PALETTE_TEXT, ["control-background"]),
  ...pairs("text", ["color-primary-foreground"], ["choice-selected-fill"]),
  ...pairs(
    "text",
    ["button-primary-text"],
    [
      "button-primary-background",
      "button-primary-hover-background",
      "button-primary-active-background",
    ],
  ),
  ...pairs(
    "text",
    ["button-secondary-text"],
    ["button-secondary-background", "button-secondary-hover-background"],
  ),
  ...pairs("text", ["error-summary-text"], ["error-summary-background"]),
  ...pairs("text", PALETTE_TEXT, ["group-table-head-background", "receipt-background"]),
  // A table's required mark sits in its head row, and its column heads are labels.
  ...pairs(
    "text",
    ["color-danger", "label-color", "hint-color", "required-mark-color"],
    ["group-table-head-background"],
  ),
  ...pairs("text", PALETTE_TEXT, ["color-ghost-hover"]),
  // The roster refusal is drawn straight on the card.
  ...pairs("text", ["color-danger-fg"], ["card-background"]),
  ...pairs("text", ["progress-text-color"], ["color-surface"]),
  // Retry in the flow-failure box is a Back-style button; those boxes may keep the palette fill.
  ...pairs("text", ["button-secondary-text"], ["error-summary-background", "color-danger-subtle"]),
  ...pairs(
    "non-text",
    ["button-secondary-edge-color"],
    ["error-summary-background", "color-danger-subtle"],
  ),
  ...pairs("non-text", ["rail-marker-current-color"], ["color-surface"]),
  ...pairs("non-text", ["rail-marker-upcoming-color"], ["color-background", "color-surface"]),
  ...pairs(
    "non-text",
    ["focus-ring-color"],
    ["color-background", "header-background", "control-background"],
  ),
  ...pairs("non-text", CARD_EDGES, CARD_BACKGROUNDS),
  ...pairs("non-text", ["color-focus-ring"], [...CARD_BACKGROUNDS, "header-background"]),
  ...pairs("non-text", ["choice-selected-mark"], ["control-background"]),
  // An invalid ticked box keeps the field's fill, and its tick is drawn in color-danger.
  ...pairs("non-text", ["color-danger"], ["control-background"]),
  ...pairs("non-text", ["focus-ring-color"], ["color-surface"]),
  ...pairs("non-text", ["rail-marker-upcoming-color"], ["header-background"]),
];

function isHighContrast(mode: PaletteKind): boolean {
  return mode === "lightHighContrast" || mode === "darkHighContrast";
}

/** 4.5:1 for text and 7:1 in high contrast; 3:1 for edges and marks in every mode. */
export function styleRequiredRatio(mode: PaletteKind, kind: StyleContrastPair["kind"]): number {
  if (kind === "non-text") return CONTRAST_THRESHOLDS.nonText;
  return isHighContrast(mode) ? CONTRAST_THRESHOLDS.highContrastText : CONTRAST_THRESHOLDS.text;
}

type Resolve = (name: string) => string;

/** A colour hook's value in one mode: the file's own, else its default over the overlaid palette. */
export function styleColorResolver(
  palette: AppearancePalette,
  values: Readonly<Record<string, string>>,
  hasBrand: boolean,
): Resolve {
  const resolve = (name: string): string => {
    const own = values[name];
    if (own !== undefined) return own;
    const entry = styleHookByName(name);
    const fallback = entry?.default;
    if (fallback?.kind === "hook") return resolve(fallback.hook);
    if (fallback?.kind === "token") {
      const chosen = hasBrand ? fallback.token : (fallback.alone ?? fallback.token);
      return resolveToken(chosen);
    }
    throw new TypeError(`${name} is not a colour hook`);
  };
  const resolveToken = (name: AppearanceColorToken): string =>
    values[`color-${name}`] ?? palette[name].toLowerCase();
  return resolve;
}

function contrastFinding(
  mode: PaletteKind,
  pair: StyleContrastPair,
  ratio: number,
  required: number,
): StyleFinding | undefined {
  const rounded = Math.floor(ratio * 100) / 100;
  const at = {
    hook: pair.foreground,
    against: pair.background,
    mode,
    section: mode,
    ratio: rounded,
    required,
  };
  if (ratio < required) {
    return error(
      "CONTRAST_TOO_LOW",
      `--qcms-${pair.foreground} on --qcms-${pair.background} in ${mode} is ${String(rounded)}:1, below ${String(required)}:1.`,
      at,
    );
  }
  if (ratio < required + STYLE_CONTRAST_MARGIN) {
    return {
      ...at,
      severity: "warning",
      code: "CONTRAST_NEAR_THRESHOLD",
      message: `--qcms-${pair.foreground} on --qcms-${pair.background} in ${mode} is ${String(rounded)}:1, close to ${String(required)}:1.`,
    };
  }
  return undefined;
}

const KERNEL_PAIRS: readonly StyleContrastPair[] = CONTRAST_PAIRS.map((pair) => ({
  foreground: `color-${pair.foreground}`,
  background: `color-${pair.background}`,
  kind: pair.kind,
}));

function tokenResolver(
  palette: AppearancePalette,
  values: Readonly<Record<string, string>>,
): Resolve {
  return (name) =>
    values[name] ?? palette[name.slice("color-".length) as AppearanceColorToken].toLowerCase();
}

/**
 * The static contrast check of a style sheet over the form's Theme palettes, mode by mode. A pair
 * is measured only where the file moves one of its colours from the Theme's value.
 */
export function checkStyleContrast(data: StyleData, appearance: Appearance): StyleFinding[] {
  const hasBrand = appearance.brandName !== undefined;
  const servable = servableStyleData(data);
  return PALETTE_KINDS.flatMap((mode) => {
    const palette = appearance.palettes[mode];
    const values = servable.sections[mode] ?? {};
    const measure = (
      list: readonly StyleContrastPair[],
      styled: Resolve,
      theme: Resolve,
    ): StyleFinding[] =>
      list.flatMap((pair) => {
        const foreground = styled(pair.foreground);
        const background = styled(pair.background);
        const moved =
          foreground !== theme(pair.foreground) || background !== theme(pair.background);
        if (!moved) return [];
        const ratio = contrastRatio(foreground, background);
        const finding = contrastFinding(mode, pair, ratio, styleRequiredRatio(mode, pair.kind));
        return finding === undefined ? [] : [finding];
      });
    return [
      // The kernel's pairs name palette tokens, which include the dropped ones no hook reaches.
      ...measure(KERNEL_PAIRS, tokenResolver(palette, values), tokenResolver(palette, {})),
      ...measure(
        STYLE_CONTRAST_PAIRS,
        styleColorResolver(palette, values, hasBrand),
        styleColorResolver(palette, {}, hasBrand),
      ),
    ];
  });
}

/** A hook's value in a non-colour section when the file leaves it out, from the form's Theme controls. */
export function styleDefaultValue(
  entry: StyleHook,
  appearance: Appearance,
  section: StyleSection,
): string {
  const fallback = entry.default;
  const wide = section === "min40rem" || section === "min64rem";
  switch (fallback.kind) {
    case "value":
      return appearance.brandName === undefined
        ? (fallback.alone ?? fallback.value)
        : fallback.value;
    case "density": {
      const index = ["compact", "comfortable", "spacious"].indexOf(appearance.density);
      const values = wide ? (fallback.wide ?? fallback.values) : fallback.values;
      return values[index] ?? values[1];
    }
    case "corners":
      return CORNER_RADII[appearance.corners][fallback.radius];
    case "token":
    case "hook":
      throw new TypeError(`${entry.name} is a colour hook`);
    default: {
      const unreachable: never = fallback;
      return unreachable;
    }
  }
}
