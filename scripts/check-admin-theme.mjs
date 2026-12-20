#!/usr/bin/env node
// @ts-check
/**
 * A colour outside the token sheet is wrong in two of the three modes. The landed sheet is compared
 * byte for byte with its design copy; the naming check reads catalog VALUES only.
 */

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

export const LANDED_SHEET = "apps/admin/app/theme.css";
export const PLAN_SHEET = "plan/admin-theme/tokens.css";
export const CATALOG = "apps/admin/lib/i18n/en.ts";

const SCAN_DIRS = ["apps/admin/app", "apps/admin/components", "apps/admin/lib"];
const SCAN_EXTENSIONS = [".css", ".ts", ".tsx"];

/**
 * The one file allowed to write a colour down outside the sheet: a manifest member and a generated
 * PNG cannot reference a custom property. Its own test pins every value to the sheet, so the
 * exception is gated rather than merely tolerated.
 */
export const ALLOWED_LITERAL_COLOURS = new Map([
  ["apps/admin/lib/pwa/brand.ts", "apps/admin/lib/pwa/brand.test.ts"],
]);

/**
 * Bounded on both sides, and a digits-only run of three or four characters is excluded,
 * so a short numeric reference is not read as a three-digit colour.
 */
const HEX = /(?<![\w#&])#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8}|(?!\d{3,4}\b)[0-9a-fA-F]{3,4})\b/g;

/** A call reaching a token carries no colour of its own, so it is allowed. */
const COLOUR_FUNCTIONS = ["rgb", "rgba", "hsl", "hsla", "hwb", "lab", "lch", "oklab", "oklch"];

const TAILWIND_PALETTE =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black";
const TAILWIND_PREFIX =
  "bg|text|border|ring|outline|fill|stroke|from|via|to|decoration|accent|caret|divide|shadow|placeholder";
const TAILWIND_COLOUR = new RegExp(
  `\\b(?:${TAILWIND_PREFIX})-(?:${TAILWIND_PALETTE})(?:-\\d{2,3})?\\b`,
  "g",
);

/**
 * Newlines are preserved so reported line numbers still point at the source.
 *
 * @param {string} text
 * @param {boolean} includeLineComments
 * @returns {string}
 */
export function stripComments(text, includeLineComments) {
  /** @param {string} match */
  const blank = (match) => "\n".repeat((match.match(/\n/g) ?? []).length);
  const withoutBlocks = text.replaceAll(/\/\*[\s\S]*?\*\//g, blank);
  return includeLineComments
    ? withoutBlocks.replaceAll(/(^|[^:])\/\/[^\n]*/g, "$1")
    : withoutBlocks;
}

/**
 * @param {string} line
 * @param {number} start
 */
function balanced(line, start) {
  let depth = 1;
  for (let i = start; i < line.length; i++) {
    if (line[i] === "(") depth++;
    else if (line[i] === ")" && --depth === 0) return line.slice(start, i);
  }
  return line.slice(start);
}

/**
 * @param {string} line
 * @returns {string[]}
 */
export function literalColourFunctions(line) {
  /** @type {string[]} */
  const found = [];
  for (const name of COLOUR_FUNCTIONS) {
    let from = 0;
    for (;;) {
      const at = line.indexOf(`${name}(`, from);
      if (at === -1) break;
      from = at + name.length + 1;
      // Whole word only: `to-rgb(` and `--brand-hsl(` are not calls to these functions.
      const before = at === 0 ? "" : line.charAt(at - 1);
      if (before !== "" && /[\w-]/.test(before)) continue;
      const args = balanced(line, from);
      if (!args.includes("var(--")) found.push(`${name}(${args})`);
    }
  }
  return found;
}

/**
 * The CSS named colours. `transparent` and `currentcolor` are not in the list: neither carries a
 * colour of its own, so both stay allowed, as do system colours such as `CanvasText`.
 */
export const NAMED_COLOURS = new Set(
  `
  aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet
  brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan
  darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen
  darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey
  darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite
  forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew
  hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue
  lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon
  lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime
  limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple
  mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue
  mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid
  palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum
  powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen
  seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal
  thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen
`
    .trim()
    .split(/\s+/u),
);

/**
 * Read only the value of a colour-bearing declaration, CSS or an inline style object, because the
 * same words are ordinary prose everywhere else in the app.
 */
const COLOUR_DECLARATION =
  /(?<![\w-])(?:color|background|background-color|backgroundColor|border(?:-(?:top|right|bottom|left|block|inline)(?:-start|-end)?)?(?:-color)?|border(?:Top|Right|Bottom|Left)?Color|outline(?:-color)?|outlineColor|fill|stroke|box-shadow|boxShadow|text-shadow|textShadow|text-decoration(?:-color)?|caret-color|caretColor|accent-color|accentColor|column-rule(?:-color)?)\s*:\s*([^;{}\n]*)/gu;

/** A custom property's value, CSS or a quoted key in an inline style, since any of them can carry a colour. */
const CUSTOM_PROPERTY = /(?<![\w-])--[\w-]+["']?\s*:\s*([^;{}\n,]*)/gu;

/** A Tailwind arbitrary value such as `bg-[red]`, whose bracket holds the literal itself. */
const TAILWIND_ARBITRARY = /(?<![\w-])(?:[a-z]+-)+\[([a-z]+)\]/giu;

/**
 * @param {string} line
 * @returns {string[]}
 */
export function namedColourKeywords(line) {
  /** @type {string[]} */
  const found = [];
  const values = [
    ...[...line.matchAll(COLOUR_DECLARATION)].map((hit) => hit[1] ?? ""),
    ...[...line.matchAll(CUSTOM_PROPERTY)].map((hit) => hit[1] ?? ""),
  ];
  for (const value of values) {
    for (const word of value.matchAll(/(?<![\w-])[a-z]+(?![\w-]|\()/giu)) {
      if (NAMED_COLOURS.has(word[0].toLowerCase())) found.push(word[0]);
    }
  }
  for (const hit of line.matchAll(TAILWIND_ARBITRARY)) {
    if (NAMED_COLOURS.has((hit[1] ?? "").toLowerCase())) found.push(hit[0]);
  }
  return found;
}

/**
 * @param {string} text
 * @returns {{ line: number; hit: string }[]}
 */
export function findLiteralColours(text) {
  return text
    .split("\n")
    .flatMap((line, index) =>
      [
        ...(line.match(HEX) ?? []),
        ...(line.match(TAILWIND_COLOUR) ?? []),
        ...literalColourFunctions(line),
        ...namedColourKeywords(line),
      ].map((hit) => ({ line: index + 1, hit })),
    );
}

/**
 * @param {string} source
 * @returns {{ line: number; text: string }[]}
 */
export function catalogValues(source) {
  const stripped = stripComments(source, true);
  /** @type {{ line: number; text: string }[]} */
  const values = [];
  for (const match of stripped.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)) {
    if (/^\s*:/.test(stripped.slice(match.index + match[0].length))) continue;
    values.push({ text: match[1] ?? "", line: stripped.slice(0, match.index).split("\n").length });
  }
  return values;
}

/**
 * The interface calls this app QCMS, never "admin". "Workspace administrator" and "Site
 * administrator" are user-facing role names rather than a name for the app, so only the
 * bare word and its plural are rejected.
 *
 * @param {string} text
 */
export function namesThisApp(text) {
  return /\badmins?\b/i.test(text);
}

/**
 * Every `--color-*` the sheet defines. A reference to a name it does not define resolves to
 * nothing, so the element silently keeps its inherited colour: a missing red reads as ordinary
 * body text rather than failing, which no literal-colour check can see.
 *
 * @param {string} sheet
 * @returns {Set<string>}
 */
export function definedColourTokens(sheet) {
  return new Set([...sheet.matchAll(/^\s*(--color-[\w-]+)\s*:/gmu)].map((hit) => hit[1] ?? ""));
}

/**
 * @param {string} text
 * @returns {{ line: number; token: string }[]}
 */
export function colourTokenReferences(text) {
  const out = [];
  const lines = text.split("\n");
  for (const [index, line] of lines.entries()) {
    for (const hit of line.matchAll(/(var\(\s*|-\(\s*)?(--color-[\w-]+)\s*(.?)/gu)) {
      const token = hit[2];
      if (token === undefined) continue;
      // `var(--a, --b)` names its own fallback, so an undefined first name still resolves.
      const hasFallback = (hit[1] ?? "").startsWith("var(") && hit[3] === ",";
      if (!hasFallback) out.push({ line: index + 1, token });
    }
  }
  return out;
}

/**
 * @param {string} dir
 * @returns {string[]}
 */
function walk(dir) {
  /** @type {string[]} */
  const out = [];
  for (const entry of readdirSync(`${ROOT}${dir}`)) {
    const relative = `${dir}/${entry}`;
    if (statSync(`${ROOT}${relative}`).isDirectory()) out.push(...walk(relative));
    else if (SCAN_EXTENSIONS.some((extension) => entry.endsWith(extension))) out.push(relative);
  }
  return out;
}

export function checkAdminTheme() {
  const problems = [];
  const defined = definedColourTokens(readFileSync(`${ROOT}${LANDED_SHEET}`, "utf8"));

  for (const relative of SCAN_DIRS.flatMap(walk)) {
    if (relative === LANDED_SHEET) continue;
    const pinnedBy = ALLOWED_LITERAL_COLOURS.get(relative);
    if (pinnedBy !== undefined) {
      // An allowance whose guard is gone is worse than no allowance.
      if (!existsSync(`${ROOT}${pinnedBy}`)) {
        problems.push(
          `${relative} is allowed literal colours only while ${pinnedBy} pins them to ` +
            `${LANDED_SHEET}, and that file is missing`,
        );
      }
      continue;
    }
    const source = stripComments(
      readFileSync(`${ROOT}${relative}`, "utf8"),
      !relative.endsWith(".css"),
    );
    for (const { line, hit } of findLiteralColours(source)) {
      problems.push(
        `${relative}:${line}  literal colour "${hit}" - use a var(--...) token from ${LANDED_SHEET}`,
      );
    }
    for (const { line, token } of colourTokenReferences(source)) {
      if (!defined.has(token)) {
        problems.push(
          `${relative}:${line}  colour token "${token}" is not defined in ${LANDED_SHEET}, ` +
            `so it resolves to nothing and the element keeps its inherited colour`,
        );
      }
    }
  }

  if (
    readFileSync(`${ROOT}${LANDED_SHEET}`, "utf8") !== readFileSync(`${ROOT}${PLAN_SHEET}`, "utf8")
  ) {
    problems.push(
      `${LANDED_SHEET} has drifted from ${PLAN_SHEET}. The sheet is generated with a ` +
        `WCAG contrast gate: change the design in plan/admin-theme/build.mjs, run ` +
        `\`node build.mjs\` there, and copy the result back.`,
    );
  }

  for (const { text, line } of catalogValues(readFileSync(`${ROOT}${CATALOG}`, "utf8"))) {
    if (namesThisApp(text)) {
      problems.push(
        `${CATALOG}:${line}  user-facing string names this app "admin": ${JSON.stringify(text)}`,
      );
    }
  }

  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const problems = checkAdminTheme();
  if (problems.length > 0) {
    console.error("QCMS app theme check failed:\n");
    for (const problem of problems) console.error(`  ${problem}`);
    console.error(`\n${problems.length} problem(s).`);
    process.exit(1);
  }
  console.log('QCMS app theme: tokens-only, sheet in sync, no user-facing "admin".');
}
