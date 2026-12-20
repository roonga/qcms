import type { AppearanceColorToken, AppearanceCorners, PaletteKind } from "./appearance.js";

/** The style template's contract version, written in the file's header and stored with its data. */
export const TEMPLATE_VERSION = 1;

/** Every hook is the custom property `--qcms-<name>`. */
export const STYLE_HOOK_PREFIX = "--qcms-";

/** The closed list of sections a template file may contain. Mode sections take colours only. */
export const STYLE_SECTIONS = [
  "base",
  "light",
  "dark",
  "lightHighContrast",
  "darkHighContrast",
  "min40rem",
  "min64rem",
  "forcedColors",
] as const;
export type StyleSection = (typeof STYLE_SECTIONS)[number];

/** Each section as the template spells it: an optional wrapping at-rule and the one selector. */
export const STYLE_TEMPLATE_SECTIONS: Readonly<
  Record<StyleSection, { readonly media: string | null; readonly selector: string }>
> = {
  base: { media: null, selector: ".qcms-form" },
  light: { media: null, selector: ".qcms-form.light" },
  dark: { media: null, selector: ".qcms-form.dark" },
  lightHighContrast: { media: null, selector: ".qcms-form.high-contrast" },
  darkHighContrast: { media: null, selector: ".qcms-form.dark.high-contrast" },
  min40rem: { media: "@media (min-width: 40rem)", selector: ".qcms-form" },
  min64rem: { media: "@media (min-width: 64rem)", selector: ".qcms-form" },
  forcedColors: { media: "@media (forced-colors: active)", selector: ".qcms-form" },
};

export const STYLE_HOOK_GROUPS = [
  "Theme palette",
  "Page",
  "Header",
  "Progress",
  "Form card",
  "Text",
  "Fields",
  "Buttons",
  "Messages",
  "Repeating groups",
  "Completion page",
  "Spacing",
  "Motion",
] as const;
export type StyleHookGroup = (typeof STYLE_HOOK_GROUPS)[number];

export const STYLE_LENGTH_UNITS = ["px", "rem", "em"] as const;
export type StyleLengthUnit = (typeof STYLE_LENGTH_UNITS)[number];

/** A hook's value type and range. Lengths take the one unit their range is written in. */
export type StyleHookType =
  | { readonly kind: "color" }
  | {
      readonly kind: "length";
      readonly unit: StyleLengthUnit;
      readonly min: number;
      readonly max: number;
    }
  | {
      readonly kind: "number";
      readonly min: number;
      readonly max: number;
      readonly integer: boolean;
    }
  | {
      readonly kind: "keyword";
      readonly values: readonly string[];
      /** What the generator writes for a keyword that is not itself CSS. */
      readonly output?: Readonly<Record<string, string>>;
    }
  | { readonly kind: "time"; readonly unit: "ms"; readonly min: number; readonly max: number };

type DensityValues = readonly [compact: string, comfortable: string, spacious: string];

/** What a form shows when the file leaves a hook out. `alone` applies to a form with no brand name. */
export type StyleHookDefault =
  | { readonly kind: "value"; readonly value: string; readonly alone?: string }
  | {
      readonly kind: "token";
      readonly token: AppearanceColorToken;
      readonly alone?: AppearanceColorToken;
    }
  | { readonly kind: "hook"; readonly hook: string }
  | { readonly kind: "density"; readonly values: DensityValues; readonly wide?: DensityValues }
  | { readonly kind: "corners"; readonly radius: CornerRadius };

export type CornerRadius = "control" | "card" | "small";

export interface StyleHook {
  /** The name after `--qcms-`. */
  readonly name: string;
  readonly group: StyleHookGroup;
  readonly description: string;
  readonly type: StyleHookType;
  readonly sections: readonly StyleSection[];
  readonly default: StyleHookDefault;
  readonly since: number;
  readonly deprecatedIn?: number;
  readonly replacedBy?: string;
  readonly removedIn?: number;
}

/** The Corners presets as `packages/ui/src/theme.css` resolves them. */
export const CORNER_RADII: Readonly<Record<AppearanceCorners, Record<CornerRadius, string>>> = {
  sharp: { control: "0px", card: "0px", small: "0px" },
  subtle: { control: "6px", card: "10px", small: "4px" },
  rounded: { control: "10px", card: "16px", small: "6px" },
  pill: { control: "999px", card: "20px", small: "8px" },
};

export const MODE_SECTIONS: readonly PaletteKind[] = [
  "light",
  "dark",
  "lightHighContrast",
  "darkHighContrast",
];
const BASE: readonly StyleSection[] = ["base"];
const BREAKPOINTS: readonly StyleSection[] = ["base", "min40rem", "min64rem"];
const FORCED: readonly StyleSection[] = ["base", "forcedColors"];
const RAIL_ONLY: readonly StyleSection[] = ["min64rem"];

const COLOR: StyleHookType = { kind: "color" };
const WEIGHT: StyleHookType = { kind: "number", min: 400, max: 800, integer: true };
const TRANSFORM: StyleHookType = { kind: "keyword", values: ["none", "uppercase", "capitalize"] };
const SHADOW: StyleHookType = {
  kind: "keyword",
  values: ["none", "small", "medium", "large"],
  output: {
    small: "0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)",
    medium: "0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)",
    large: "0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)",
  },
};
const EASING: StyleHookType = {
  kind: "keyword",
  values: ["standard", "ease", "ease-in", "ease-out", "linear"],
  output: { standard: "cubic-bezier(0.4, 0, 0.2, 1)" },
};

function length(unit: StyleLengthUnit, min: number, max: number): StyleHookType {
  return { kind: "length", unit, min, max };
}

function value(text: string, alone?: string): StyleHookDefault {
  return alone === undefined
    ? { kind: "value", value: text }
    : { kind: "value", value: text, alone };
}

function token(name: AppearanceColorToken, alone?: AppearanceColorToken): StyleHookDefault {
  return alone === undefined
    ? { kind: "token", token: name }
    : { kind: "token", token: name, alone };
}

function hook(
  name: string,
  group: StyleHookGroup,
  description: string,
  type: StyleHookType,
  sections: readonly StyleSection[],
  fallback: StyleHookDefault,
): StyleHook {
  return { name, group, description, type, sections, default: fallback, since: 1 };
}

function color(
  name: string,
  group: StyleHookGroup,
  description: string,
  fallback: StyleHookDefault,
): StyleHook {
  return hook(name, group, description, COLOR, MODE_SECTIONS, fallback);
}

function palette(name: AppearanceColorToken, description: string): StyleHook {
  return color(`color-${name}`, "Theme palette", description, token(name));
}

const DENSITY = {
  controlHeight: ["36px", "44px", "52px"],
  controlPadding: ["0.7rem", "0.9rem", "1.1rem"],
  fieldGap: ["1.25em", "2em", "2.75em"],
  sectionPad: ["0.875rem", "1.25rem", "1.75rem"],
  sectionPadWide: ["1.5rem", "2.25rem", "3rem"],
  stack: ["0.375rem", "0.5rem", "0.75rem"],
} as const satisfies Record<string, DensityValues>;

const PALETTE_HOOKS: readonly StyleHook[] = [
  palette(
    "background",
    "The page behind the form, and the inside of fields unless control-background is set.",
  ),
  palette(
    "background-muted",
    "The receipt panel, a disabled field, the row under the pointer in a list.",
  ),
  palette(
    "surface",
    "The header band, the form card, the current row of the step list, a table's head row.",
  ),
  palette("text", "Main text: titles, labels, typed answers."),
  palette(
    "text-muted",
    "Quieter text: hints, placeholders, the progress line, the form name beside a brand name.",
  ),
  palette(
    "border",
    "Thin edges: fields, table rows, and the card and header unless their own hooks are set.",
  ),
  palette(
    "border-strong",
    "Strong edges: the Back button, the markers of steps not reached, a table's head rule.",
  ),
  palette(
    "primary",
    "The brand fill: Continue and Submit, a finished step's tick, a ticked box, the chosen day.",
  ),
  palette("primary-hover", "The brand fill under the pointer."),
  palette("primary-active", "The brand fill while pressed."),
  palette("primary-foreground", "The label or tick on the brand fill."),
  palette(
    "focus-ring",
    "The accent for outlines and marks: the focus ring, a ticked box's edge, a chosen radio, links.",
  ),
  palette(
    "danger",
    "The error colour: a field's error text and edge, the required mark, the error summary's edge.",
  ),
  palette("danger-foreground", "The label on the Remove confirmation."),
  palette("danger-subtle", "The error summary's background; the disc behind an error icon."),
  palette("danger-fg", "The error summary's text and links; the error icon."),
  palette("success-subtle", "The disc behind the tick on the completion page."),
  palette("success-fg", "The tick on the completion page."),
  palette("info-subtle", "The disc behind the icon of a notice screen inside a session."),
  palette("info-fg", "The icon of a notice screen inside a session."),
  palette(
    "ghost-hover",
    "The background of Back, and of a finished step's row, under the pointer.",
  ),
];

const LAYOUT_HOOKS: readonly StyleHook[] = [
  hook(
    "column-width",
    "Page",
    "How wide the form column may grow.",
    length("rem", 28, 72),
    BREAKPOINTS,
    value("42rem"),
  ),
  hook(
    "page-align",
    "Page",
    "Whether the column sits in the middle or at the starting edge.",
    { kind: "keyword", values: ["center", "start"] },
    BASE,
    value("center"),
  ),
  hook(
    "page-gutter",
    "Page",
    "The space between the column and the edge of the screen.",
    length("rem", 0.75, 3),
    BREAKPOINTS,
    value("1rem"),
  ),
  color("header-background", "Header", "The band across the top.", token("surface")),
  hook(
    "header-edge-width",
    "Header",
    "The line under the header.",
    length("px", 0, 4),
    FORCED,
    value("1px"),
  ),
  color("header-edge-color", "Header", "The colour of the line under the header.", token("border")),
  hook(
    "header-padding-block",
    "Header",
    "The space above and below the header's content.",
    length("rem", 0.5, 2),
    BREAKPOINTS,
    value("0.75rem"),
  ),
  hook(
    "header-logo-height",
    "Header",
    "How tall the logo is drawn.",
    length("rem", 1.5, 6),
    BREAKPOINTS,
    value("1.75rem"),
  ),
  color("header-brand-color", "Header", "The brand name.", token("text")),
  hook(
    "header-brand-size",
    "Header",
    "The brand name's size.",
    length("rem", 1, 2),
    BASE,
    value("1rem"),
  ),
  hook("header-brand-weight", "Header", "The brand name's weight.", WEIGHT, BASE, value("600")),
  hook(
    "header-brand-letter-spacing",
    "Header",
    "The spacing of the brand name's letters.",
    length("em", 0.12, 0.3),
    BASE,
    value("0.12em"),
  ),
  hook(
    "header-brand-transform",
    "Header",
    "Capitals for the brand name.",
    TRANSFORM,
    BASE,
    value("none"),
  ),
  color(
    "header-form-name-color",
    "Header",
    "The form's name in the header.",
    token("text-muted", "text"),
  ),
  hook(
    "header-form-name-size",
    "Header",
    "The form name's size. It is the page heading on a step.",
    length("rem", 1, 2),
    BASE,
    value("1rem"),
  ),
  hook(
    "header-form-name-weight",
    "Header",
    "The form name's weight.",
    WEIGHT,
    BASE,
    value("400", "600"),
  ),
  color(
    "progress-text-color",
    "Progress",
    "The step count line in the header.",
    token("text-muted"),
  ),
  hook(
    "progress-text-size",
    "Progress",
    "The step count line's size.",
    length("rem", 1, 1.25),
    BASE,
    value("1rem"),
  ),
  hook(
    "rail-width",
    "Progress",
    "The width of the step list beside the form, where the list shows.",
    length("rem", 12, 24),
    RAIL_ONLY,
    value("18rem"),
  ),
  hook(
    "rail-marker-size",
    "Progress",
    "The round marker beside each step.",
    length("rem", 1.5, 2.5),
    BASE,
    value("1.5rem"),
  ),
  color(
    "rail-marker-done-background",
    "Progress",
    "The marker of a finished step.",
    token("primary"),
  ),
  color(
    "rail-marker-done-text",
    "Progress",
    "The tick in a finished step's marker.",
    token("primary-foreground"),
  ),
  color(
    "rail-marker-current-color",
    "Progress",
    "The ring of the current step's marker.",
    token("focus-ring"),
  ),
  color(
    "rail-marker-upcoming-color",
    "Progress",
    "The ring of a step not reached yet.",
    token("border-strong"),
  ),
  hook(
    "rail-row-radius",
    "Progress",
    "The corners of a row in the step list.",
    length("px", 0, 999),
    BASE,
    { kind: "corners", radius: "control" },
  ),
  color("card-background", "Form card", "The card the questions sit on.", token("surface")),
  hook(
    "card-edge-width",
    "Form card",
    "The card's edge.",
    length("px", 0, 4),
    FORCED,
    value("1px"),
  ),
  hook(
    "card-edge-style",
    "Form card",
    "A solid, dashed or dotted edge.",
    { kind: "keyword", values: ["solid", "dashed", "dotted"] },
    BASE,
    value("solid"),
  ),
  color("card-edge-color", "Form card", "The colour of the card's edge.", token("border")),
  hook("card-radius", "Form card", "The card's corners.", length("px", 0, 32), BASE, {
    kind: "corners",
    radius: "card",
  }),
  hook(
    "card-shadow",
    "Form card",
    "The shadow under the card. Removed in high contrast and forced colours.",
    SHADOW,
    BASE,
    value("small"),
  ),
  hook(
    "card-padding",
    "Form card",
    "The space inside the card, and inside each repeating-group card.",
    length("rem", 0.75, 4),
    BREAKPOINTS,
    { kind: "density", values: DENSITY.sectionPad, wide: DENSITY.sectionPadWide },
  ),
];

const CONTENT_HOOKS: readonly StyleHook[] = [
  hook(
    "step-title-size",
    "Text",
    "The step's title.",
    length("rem", 1.25, 2.5),
    BREAKPOINTS,
    value("1.25rem"),
  ),
  hook("step-title-weight", "Text", "The title's weight.", WEIGHT, BASE, value("600")),
  hook(
    "step-title-line-height",
    "Text",
    "The title's line height.",
    { kind: "number", min: 1.2, max: 1.6, integer: false },
    BASE,
    value("1.4"),
  ),
  hook(
    "step-title-letter-spacing",
    "Text",
    "The spacing of the title's letters.",
    length("em", 0.12, 0.3),
    BASE,
    value("0.12em"),
  ),
  hook("step-title-transform", "Text", "Capitals for the title.", TRANSFORM, BASE, value("none")),
  color("step-title-color", "Text", "The title's colour.", token("text")),
  hook(
    "step-title-gap",
    "Text",
    "The space under the title.",
    length("rem", 0.5, 3),
    BASE,
    value("1rem"),
  ),
  hook("label-size", "Text", "A question's label.", length("rem", 1, 1.5), BASE, value("1rem")),
  hook("label-weight", "Text", "The label's weight.", WEIGHT, BASE, value("500")),
  color("label-color", "Text", "The label's colour.", token("text")),
  hook(
    "hint-size",
    "Text",
    "The hint under a label.",
    length("rem", 0.875, 1.25),
    BASE,
    value("0.875rem"),
  ),
  color("hint-color", "Text", "The hint's colour.", token("text-muted")),
  color("required-mark-color", "Text", "The mark on a required question.", token("danger")),
  hook(
    "control-height",
    "Fields",
    "The height of text boxes, lists and buttons.",
    length("px", 24, 72),
    BREAKPOINTS,
    { kind: "density", values: DENSITY.controlHeight },
  ),
  hook(
    "control-padding-inline",
    "Fields",
    "The space inside a field, at its two inline edges.",
    length("rem", 0.5, 1.5),
    BASE,
    { kind: "density", values: DENSITY.controlPadding },
  ),
  hook("control-radius", "Fields", "A field's corners.", length("px", 0, 999), BASE, {
    kind: "corners",
    radius: "control",
  }),
  hook(
    "control-edge-width",
    "Fields",
    "A field's edge. Never under 2px in high contrast.",
    length("px", 1, 3),
    FORCED,
    value("1px"),
  ),
  color("control-background", "Fields", "The inside of a field.", token("background")),
  color("control-text", "Fields", "What the respondent types.", token("text")),
  color(
    "control-placeholder",
    "Fields",
    "The example text in an empty field.",
    token("text-muted"),
  ),
  hook(
    "focus-ring-width",
    "Fields",
    "The keyboard focus ring. Never under 3px in high contrast.",
    length("px", 2, 4),
    FORCED,
    value("2px"),
  ),
  hook(
    "focus-ring-offset",
    "Fields",
    "The gap between a control and its ring.",
    length("px", 0, 4),
    FORCED,
    value("2px"),
  ),
  color(
    "focus-ring-color",
    "Fields",
    "The ring's colour alone, apart from the accent's other marks.",
    token("focus-ring"),
  ),
  hook(
    "choice-indicator-size",
    "Fields",
    "The box of a checkbox, the circle of a radio.",
    length("rem", 1, 1.75),
    BASE,
    value("1rem"),
  ),
  hook(
    "choice-checkbox-radius",
    "Fields",
    "A checkbox's corners. A radio stays round.",
    length("px", 0, 8),
    BASE,
    { kind: "corners", radius: "small" },
  ),
  color("choice-selected-fill", "Fields", "The fill of a ticked box.", token("primary")),
  color(
    "choice-selected-mark",
    "Fields",
    "The edge of a ticked box, and a chosen radio's ring and dot.",
    token("focus-ring"),
  ),
];

const ACTION_HOOKS: readonly StyleHook[] = [
  hook("button-radius", "Buttons", "The corners of every button.", length("px", 0, 999), BASE, {
    kind: "corners",
    radius: "control",
  }),
  hook(
    "button-padding-inline",
    "Buttons",
    "The space inside a button, at its two inline edges.",
    length("rem", 0.7, 3),
    BREAKPOINTS,
    { kind: "density", values: DENSITY.controlPadding },
  ),
  hook("button-weight", "Buttons", "The weight of a button's label.", WEIGHT, BASE, value("500")),
  hook(
    "button-transform",
    "Buttons",
    "Capitals for button labels.",
    TRANSFORM,
    BASE,
    value("none"),
  ),
  hook(
    "button-shadow",
    "Buttons",
    "A shadow under buttons. Removed in high contrast and forced colours.",
    SHADOW,
    BASE,
    value("none"),
  ),
  hook(
    "button-row-align",
    "Buttons",
    "Where Back and Continue sit in their row.",
    { kind: "keyword", values: ["space-between", "start", "end"] },
    BASE,
    value("space-between"),
  ),
  hook(
    "button-row-gap",
    "Buttons",
    "The gap between Back and Continue.",
    length("rem", 0.5, 2),
    BASE,
    value("0.75rem"),
  ),
  color("button-primary-background", "Buttons", "Continue, Submit and Start.", token("primary")),
  color(
    "button-primary-text",
    "Buttons",
    "The label on Continue, Submit and Start.",
    token("primary-foreground"),
  ),
  color(
    "button-primary-hover-background",
    "Buttons",
    "Those buttons under the pointer.",
    token("primary-hover"),
  ),
  color(
    "button-primary-active-background",
    "Buttons",
    "Those buttons while pressed.",
    token("primary-active"),
  ),
  color(
    "button-primary-edge-color",
    "Buttons",
    "An edge around those buttons, drawn only with an edge width.",
    token("primary"),
  ),
  hook(
    "button-primary-edge-width",
    "Buttons",
    "The width of that edge.",
    length("px", 0, 3),
    FORCED,
    value("0px"),
  ),
  color("button-secondary-background", "Buttons", "Back.", {
    kind: "hook",
    hook: "card-background",
  }),
  color("button-secondary-text", "Buttons", "The label on Back.", token("text")),
  color("button-secondary-edge-color", "Buttons", "The edge of Back.", token("border-strong")),
  hook(
    "button-secondary-edge-width",
    "Buttons",
    "The width of Back's edge.",
    length("px", 1, 3),
    FORCED,
    value("1px"),
  ),
  color(
    "button-secondary-hover-background",
    "Buttons",
    "Back under the pointer.",
    token("ghost-hover"),
  ),
  color(
    "error-summary-background",
    "Messages",
    "The box that lists a step's errors.",
    token("danger-subtle"),
  ),
  color("error-summary-text", "Messages", "The text and links in that box.", token("danger-fg")),
  color("error-summary-edge-color", "Messages", "That box's edge.", token("danger")),
  color(
    "field-error-color",
    "Messages",
    "The message under a field in error, and that field's edge.",
    token("danger"),
  ),
  color(
    "group-card-background",
    "Repeating groups",
    "The card of one entry in a repeating group.",
    { kind: "hook", hook: "card-background" },
  ),
  color("group-card-edge-color", "Repeating groups", "That card's edge.", token("border")),
  color(
    "group-table-head-background",
    "Repeating groups",
    "The head row of a table of entries.",
    token("surface"),
  ),
  color(
    "group-row-divider-color",
    "Repeating groups",
    "The line between a table's rows.",
    token("border"),
  ),
  hook(
    "completion-title-size",
    "Completion page",
    "The title of the completion page.",
    length("rem", 1.25, 2.5),
    BREAKPOINTS,
    value("1.25rem"),
  ),
  hook(
    "completion-align",
    "Completion page",
    "Whether that page's content starts at the edge or is centred.",
    { kind: "keyword", values: ["start", "center"] },
    BASE,
    value("start"),
  ),
  color(
    "receipt-background",
    "Completion page",
    "The panel holding the Submitted time and the Reference.",
    token("background-muted"),
  ),
  color("receipt-edge-color", "Completion page", "That panel's edge.", token("border")),
  hook("receipt-radius", "Completion page", "That panel's corners.", length("px", 0, 32), BASE, {
    kind: "corners",
    radius: "card",
  }),
  hook(
    "space-field-gap",
    "Spacing",
    "The gap between one question and the next.",
    length("em", 1, 4),
    BREAKPOINTS,
    { kind: "density", values: DENSITY.fieldGap },
  ),
  hook(
    "space-stack",
    "Spacing",
    "The small gaps: between a label, its field and its hint, and around each option.",
    length("rem", 0.25, 1.25),
    BREAKPOINTS,
    { kind: "density", values: DENSITY.stack },
  ),
  hook(
    "motion-duration",
    "Motion",
    "How long a button or field takes to change colour. Off under reduced motion.",
    { kind: "time", unit: "ms", min: 0, max: 300 },
    BASE,
    value("150ms"),
  ),
  hook("motion-easing", "Motion", "The curve of that change.", EASING, BASE, value("standard")),
];

/** Every hook of the current template version, in the order the template and the generator write them. */
export const STYLE_HOOKS: readonly StyleHook[] = [
  ...PALETTE_HOOKS,
  ...LAYOUT_HOOKS,
  ...CONTENT_HOOKS,
  ...ACTION_HOOKS,
];

const HOOK_BY_NAME = new Map(STYLE_HOOKS.map((entry) => [entry.name, entry]));

export function styleHookByName(name: string): StyleHook | undefined {
  return HOOK_BY_NAME.get(name);
}

/** Whether the current template version still honours a hook. */
export function isLiveStyleHook(entry: StyleHook): boolean {
  return entry.removedIn === undefined || entry.removedIn > TEMPLATE_VERSION;
}
