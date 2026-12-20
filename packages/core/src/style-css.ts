import type { Appearance, PaletteKind } from "./appearance.js";
import {
  canonicalStyleData,
  styleColorResolver,
  styleDefaultValue,
  type StyleData,
  validateStyleValue,
} from "./style.js";
import {
  isLiveStyleHook,
  STYLE_HOOK_PREFIX,
  STYLE_HOOKS,
  STYLE_SECTIONS,
  STYLE_TEMPLATE_SECTIONS,
  type StyleHook,
  type StyleSection,
  styleHookByName,
  TEMPLATE_VERSION,
} from "./style-hooks.js";

/** Where a generated sheet is served: the portal's page, or the admin preview's device frame. */
export const STYLE_TARGETS = ["portal", "preview"] as const;
export type StyleTarget = (typeof STYLE_TARGETS)[number];

interface TargetSyntax {
  readonly scope: string;
  readonly modes: Readonly<Record<PaletteKind, string>>;
  readonly min40rem: string;
  readonly min64rem: string;
}

function modeSelectors(scope: string): Readonly<Record<PaletteKind, string>> {
  return {
    light: `${scope}:not(.dark):not(.hc)`,
    dark: `${scope}.dark:not(.hc)`,
    lightHighContrast: `${scope}.hc:not(.dark)`,
    darkHighContrast: `${scope}.dark.hc`,
  };
}

const PREVIEW_SCOPE = ".qcms-builder-device [data-qcms-theme-scope]";

const TARGETS: Readonly<Record<StyleTarget, TargetSyntax>> = {
  portal: {
    scope: ":root",
    modes: modeSelectors(":root"),
    min40rem: "@media (min-width: 40rem)",
    min64rem: "@media (min-width: 64rem)",
  },
  preview: {
    scope: PREVIEW_SCOPE,
    modes: modeSelectors(PREVIEW_SCOPE),
    min40rem: "@container qcms-respondent (min-width: 40rem)",
    min64rem: "@container qcms-respondent (min-width: 64rem)",
  },
};

const FORCED_COLORS = "@media (forced-colors: active)";
const MOTION_ALLOWED = "@media (prefers-reduced-motion: no-preference)";

interface Block {
  readonly media: string | null;
  readonly selector: string;
  readonly lines: readonly string[];
}

function isMotion(entry: StyleHook): boolean {
  return entry.group === "Motion";
}

/** The value the browser is given: a keyword's listed output, else the canonical value itself. */
function outputOf(entry: StyleHook, canonical: string): string {
  return entry.type.kind === "keyword" ? (entry.type.output?.[canonical] ?? canonical) : canonical;
}

/** A stored entry the current registry still honours, under its current name, or undefined. */
function servable(
  section: StyleSection,
  name: string,
  raw: string,
): { readonly entry: StyleHook; readonly line: string } | undefined {
  const named = styleHookByName(name);
  if (named === undefined || !isLiveStyleHook(named)) return undefined;
  const entry = named.replacedBy === undefined ? named : styleHookByName(named.replacedBy);
  if (entry === undefined || !entry.sections.includes(section)) return undefined;
  const result = validateStyleValue(entry.type, raw);
  if (!result.ok) return undefined;
  return { entry, line: `${STYLE_HOOK_PREFIX}${entry.name}: ${outputOf(entry, result.value)};` };
}

function sectionWrapper(target: TargetSyntax, section: StyleSection): Omit<Block, "lines"> {
  switch (section) {
    case "base":
      return { media: null, selector: target.scope };
    case "light":
    case "dark":
    case "lightHighContrast":
    case "darkHighContrast":
      return { media: null, selector: target.modes[section] };
    case "min40rem":
      return { media: target.min40rem, selector: target.scope };
    case "min64rem":
      return { media: target.min64rem, selector: target.scope };
    case "forcedColors":
      return { media: FORCED_COLORS, selector: target.scope };
    default: {
      const unreachable: never = section;
      return unreachable;
    }
  }
}

function renderBlock(block: Block): string {
  if (block.media === null) return `${block.selector} {\n${block.lines.join("\n")}\n}\n`;
  const inner = block.lines.map((line) => `  ${line}`).join("\n");
  return `${block.media} {\n  ${block.selector} {\n${inner}\n  }\n}\n`;
}

/**
 * The CSS served for a style sheet. Each entry is checked again and dropped when the current
 * registry no longer honours it, so a failure costs one hook and never the sheet. The output
 * declares only `--qcms-*` properties and matches `matchesStyleOutputGrammar`.
 */
export function generateStyleCss(data: StyleData, target: StyleTarget): string {
  const syntax = TARGETS[target];
  const canonical = canonicalStyleData(data);
  const blocks: Block[] = [];
  const motion: string[] = [];
  for (const section of STYLE_SECTIONS) {
    const lines: string[] = [];
    const written = new Set<string>();
    for (const [name, raw] of Object.entries(canonical.sections[section] ?? {})) {
      const served = servable(section, name, raw);
      if (served === undefined || written.has(served.entry.name)) continue;
      written.add(served.entry.name);
      (isMotion(served.entry) ? motion : lines).push(`  ${served.line}`);
    }
    if (lines.length > 0) blocks.push({ ...sectionWrapper(syntax, section), lines });
  }
  if (motion.length > 0)
    blocks.push({ media: MOTION_ALLOWED, selector: syntax.scope, lines: motion });
  return blocks.map(renderBlock).join("\n");
}

const OUTPUT_VALUES = [
  /^#[0-9a-f]{6}$/u,
  /^\d+(?:\.\d+)?(?:px|rem|em|ms)?$/u,
  /^[a-z]+(?:-[a-z]+)*$/u,
];
const KEYWORD_OUTPUTS = new Set(
  STYLE_HOOKS.flatMap((entry) =>
    entry.type.kind === "keyword" ? Object.values(entry.type.output ?? {}) : [],
  ),
);
const DECLARATION = /^ {2,4}--qcms-([a-z0-9-]+): (.+);$/u;

function declarationMatches(line: string): boolean {
  const match = DECLARATION.exec(line);
  const name = match?.[1];
  const output = match?.[2];
  if (name === undefined || output === undefined) return false;
  const entry = styleHookByName(name);
  return (
    entry !== undefined &&
    (OUTPUT_VALUES.some((pattern) => pattern.test(output)) || KEYWORD_OUTPUTS.has(output))
  );
}

/**
 * The written output grammar: blocks of `--qcms-*` declarations under the target's own selectors,
 * at most one known at-rule deep, with hex colours, numbers with listed units, keywords, or a
 * QCMS-written keyword output as values. Nothing else is accepted.
 */
export function matchesStyleOutputGrammar(css: string, target: StyleTarget): boolean {
  const syntax = TARGETS[target];
  const selectors = new Set([syntax.scope, ...Object.values(syntax.modes)]);
  const atRules = new Set([syntax.min40rem, syntax.min64rem, FORCED_COLORS, MOTION_ALLOWED]);
  let depth: "top" | "at" | "rule" | "nested" = "top";
  for (const line of css.split("\n")) {
    if (line === "" && depth === "top") continue;
    if (depth === "top" && line.endsWith(" {") && selectors.has(line.slice(0, -2))) depth = "rule";
    else if (depth === "top" && line.endsWith(" {") && atRules.has(line.slice(0, -2))) depth = "at";
    else if (
      depth === "at" &&
      line.startsWith("  ") &&
      line.endsWith(" {") &&
      selectors.has(line.slice(2, -2))
    ) {
      depth = "nested";
    } else if ((depth === "rule" || depth === "nested") && declarationMatches(line)) continue;
    else if (depth === "rule" && line === "}") depth = "top";
    else if (depth === "nested" && line === "  }") depth = "at";
    else if (depth === "at" && line === "}") depth = "top";
    else return false;
  }
  return depth === "top";
}

/** The comment that opens every template; the parser reads the version from it. */
export function styleTemplateHeader(version: number = TEMPLATE_VERSION): string {
  return `/* QCMS style template, version ${String(version)} */`;
}

const HEADER_VERSION = /^\/\* QCMS style template, version (\d{1,4}) \*\/$/u;

/** The version a file's first comment declares, or null when it is not the template header. */
export function readStyleTemplateVersion(firstComment: string): number | null {
  const match = HEADER_VERSION.exec(firstComment.trim());
  return match?.[1] === undefined ? null : Number(match[1]);
}

/** Author text in a comment: no comment terminator, no line break, no control character. */
function commentText(text: string): string {
  return text.replaceAll(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ").replaceAll("*/", "* /");
}

function controlsComment(appearance: Appearance): string[] {
  const brand =
    appearance.brandName === undefined ? "none" : `"${commentText(appearance.brandName)}"`;
  return [
    "/*",
    " * Set by the form's Theme controls and not read back from this file:",
    ` * progress ${appearance.progress}, logo ${appearance.logo === null ? "none" : "set"}, brand name ${brand}.`,
    " * The hook reference lists every hook with its range: see the style template page of the docs.",
    " */",
  ];
}

/** A hook's value in one section, resolved as the generated sheet and the cascade would show it. */
function resolvedValue(
  entry: StyleHook,
  section: StyleSection,
  data: StyleData | undefined,
  appearance: Appearance,
): string {
  const own = (at: StyleSection): string | undefined =>
    entry.sections.includes(at) ? data?.sections[at]?.[entry.name] : undefined;
  if (
    section === "light" ||
    section === "dark" ||
    section === "lightHighContrast" ||
    section === "darkHighContrast"
  ) {
    return styleColorResolver(
      appearance.palettes[section],
      data?.sections[section] ?? {},
      appearance.brandName !== undefined,
    )(entry.name);
  }
  const cascade: Record<Exclude<StyleSection, PaletteKind>, readonly StyleSection[]> = {
    base: ["base"],
    min40rem: ["min40rem", "base"],
    min64rem: ["min64rem", "min40rem", "base"],
    forcedColors: ["forcedColors", "base"],
  };
  for (const at of cascade[section]) {
    const found = own(at);
    if (found !== undefined) return found;
  }
  return styleDefaultValue(entry, appearance, section);
}

export interface StyleTemplateOptions {
  /** Every declaration commented out, so an unchanged upload sets nothing. */
  readonly blank?: boolean;
}

function templateSection(
  section: StyleSection,
  data: StyleData | undefined,
  appearance: Appearance,
  blank: boolean,
): string {
  const { media, selector } = STYLE_TEMPLATE_SECTIONS[section];
  const indent = media === null ? "  " : "    ";
  const lines: string[] = [];
  let group: string | undefined;
  for (const entry of STYLE_HOOKS) {
    if (!isLiveStyleHook(entry) || !entry.sections.includes(section)) continue;
    if (entry.group !== group) {
      group = entry.group;
      lines.push(`${indent}/* ${group} */`);
    }
    const declaration = `${STYLE_HOOK_PREFIX}${entry.name}: ${resolvedValue(entry, section, data, appearance)};`;
    lines.push(blank ? `${indent}/* ${declaration} */` : `${indent}${declaration}`);
  }
  const body = lines.join("\n");
  return media === null
    ? `${selector} {\n${body}\n}\n`
    : `${media} {\n  ${selector} {\n${body}\n  }\n}\n`;
}

/**
 * The style template with every hook at the value the form shows: its style sheet's own, else what
 * its appearance resolves the hook to. Deterministic, so the same inputs give the same bytes.
 */
export function exportStyleTemplate(
  appearance: Appearance,
  data?: StyleData,
  options: StyleTemplateOptions = {},
): string {
  const sections = STYLE_SECTIONS.map((section) =>
    templateSection(section, data, appearance, options.blank ?? false),
  );
  return [[styleTemplateHeader(), ...controlsComment(appearance)].join("\n"), ...sections].join(
    "\n\n",
  );
}

/** The blank template: every hook listed, commented out, at the value the appearance gives it. */
export function blankStyleTemplate(appearance: Appearance): string {
  return exportStyleTemplate(appearance, undefined, { blank: true });
}
