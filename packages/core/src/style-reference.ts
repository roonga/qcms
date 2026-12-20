import { CONTRAST_PAIRS } from "./appearance.js";
import { STYLE_CONTRAST_PAIRS, type StyleContrastPair } from "./style.js";
import {
  CORNER_RADII,
  isLiveStyleHook,
  STYLE_HOOK_GROUPS,
  STYLE_HOOK_PREFIX,
  STYLE_HOOKS,
  type StyleHook,
  type StyleSection,
} from "./style-hooks.js";

const SECTION_NAMES: Readonly<Record<StyleSection, string>> = {
  base: "all modes",
  light: "light",
  dark: "dark",
  lightHighContrast: "light high contrast",
  darkHighContrast: "dark high contrast",
  min40rem: "from 40rem",
  min64rem: "from 64rem",
  forcedColors: "forced colours",
};

function code(text: string): string {
  return `\`${text}\``;
}

function amount(value: number, unit: string): string {
  return code(String(value) + unit);
}

function hookCode(name: string): string {
  return code(STYLE_HOOK_PREFIX + name);
}

function typeText(entry: StyleHook): string {
  const type = entry.type;
  switch (type.kind) {
    case "color":
      return "colour, 6-digit hex";
    case "length":
    case "time":
      return `${type.kind}, ${amount(type.min, type.unit)} to ${amount(type.max, type.unit)}`;
    case "number":
      return `${type.integer ? "whole number" : "number"}, ${code(String(type.min))} to ${code(String(type.max))}`;
    case "keyword":
      return type.values.map(code).join(", ");
    default: {
      const unreachable: never = type;
      return unreachable;
    }
  }
}

function sectionsText(entry: StyleHook): string {
  if (entry.type.kind === "color") return "the four mode sections";
  return entry.sections.map((section) => SECTION_NAMES[section]).join(", ");
}

function defaultText(entry: StyleHook): string {
  const fallback = entry.default;
  switch (fallback.kind) {
    case "value":
      return fallback.alone === undefined
        ? code(fallback.value)
        : `${code(fallback.value)} beside a brand name, ${code(fallback.alone)} alone`;
    case "token":
      return fallback.alone === undefined
        ? `Theme ${code(fallback.token)}`
        : `Theme ${code(fallback.token)} beside a brand name, ${code(fallback.alone)} alone`;
    case "hook":
      return `as ${hookCode(fallback.hook)}`;
    case "density": {
      const wide =
        fallback.wide === undefined ? "" : `; from 40rem ${fallback.wide.map(code).join(", ")}`;
      return `Density: ${fallback.values.map(code).join(", ")}${wide}`;
    }
    case "corners":
      return `Corners: ${Object.values(CORNER_RADII)
        .map((radii) => code(radii[fallback.radius]))
        .join(", ")}`;
    default: {
      const unreachable: never = fallback;
      return unreachable;
    }
  }
}

const ALL_PAIRS: readonly StyleContrastPair[] = [
  ...CONTRAST_PAIRS.map((pair) => ({
    foreground: `color-${pair.foreground}`,
    background: `color-${pair.background}`,
    kind: pair.kind,
  })),
  ...STYLE_CONTRAST_PAIRS,
];

function checkText(entry: StyleHook): string {
  if (entry.type.kind !== "color") return "range";
  const names = (list: readonly string[]): string => list.map((name) => code(name)).join(", ");
  const parts: string[] = [];
  const partners = (side: "foreground" | "background", kind: StyleContrastPair["kind"]): string[] =>
    ALL_PAIRS.filter((pair) => pair[side] === entry.name && pair.kind === kind).map((pair) =>
      side === "foreground" ? pair.background : pair.foreground,
    );
  const textOn = partners("foreground", "text");
  const edgeOn = partners("foreground", "non-text");
  const textUnder = partners("background", "text");
  const edgeUnder = partners("background", "non-text");
  if (textOn.length > 0) parts.push(`text on ${names(textOn)}`);
  if (edgeOn.length > 0) parts.push(`edge on ${names(edgeOn)}`);
  if (textUnder.length > 0) parts.push(`under text ${names(textUnder)}`);
  if (edgeUnder.length > 0) parts.push(`under edges ${names(edgeUnder)}`);
  return parts.length === 0 ? "none" : parts.join("; ");
}

/** The hook reference as Markdown, one table per group, written from the registry. */
export function renderStyleHookReference(): string {
  return STYLE_HOOK_GROUPS.map((group) => {
    const rows = STYLE_HOOKS.filter((entry) => entry.group === group && isLiveStyleHook(entry)).map(
      (entry) =>
        `| ${hookCode(entry.name)} | ${entry.description} | ${typeText(entry)} | ${sectionsText(entry)} | ${defaultText(entry)} | ${checkText(entry)} |`,
    );
    return [
      `## ${group}`,
      "",
      "| Hook | What it paints | Type and range | Sections | Default | Contrast |",
      "| --- | --- | --- | --- | --- | --- |",
      ...rows,
    ].join("\n");
  }).join("\n\n");
}
