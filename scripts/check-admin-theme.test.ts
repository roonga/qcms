import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  ALLOWED_LITERAL_COLOURS,
  catalogValues,
  checkAdminTheme,
  colourTokenReferences,
  definedColourTokens,
  findLiteralColours,
  literalColourFunctions,
  NAMED_COLOURS,
  namedColourKeywords,
  namesThisApp,
  stripComments,
} from "./check-admin-theme.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

describe("literal colour detection", () => {
  it("rejects the shapes that break light/dark/HC", () => {
    expect(findLiteralColours("a { color: #2456c6; }").map((h) => h.hit)).toEqual(["#2456c6"]);
    expect(findLiteralColours('<div className="bg-white" />').map((h) => h.hit)).toEqual([
      "bg-white",
    ]);
    expect(findLiteralColours('<div className="text-slate-700" />').map((h) => h.hit)).toEqual([
      "text-slate-700",
    ]);
    expect(literalColourFunctions("a { color: rgb(0 0 0 / 0.5); }")).toEqual(["rgb(0 0 0 / 0.5)"]);
  });

  it("accepts every token-derived form the app actually uses", () => {
    for (const line of [
      "a { color: var(--color-text); }",
      '<a href="#main-content">skip</a>',
      "a { box-shadow: 0 1px 2px hsl(var(--shadow-color) / 0.06); }",
      "a { background: color-mix(in srgb, var(--color-background) 88%, transparent); }",
      '<div className="text-(--color-text-muted) border-(--color-border)" />',
    ]) {
      expect(findLiteralColours(line), line).toEqual([]);
    }
  });

  it("rejects a named colour keyword in a colour declaration, CSS or inline style", () => {
    expect(namedColourKeywords("a { color: red; }")).toEqual(["red"]);
    expect(namedColourKeywords("a { background: white url(x.png); }")).toEqual(["white"]);
    expect(namedColourKeywords("a { border: 1px solid Black; }")).toEqual(["Black"]);
    expect(namedColourKeywords("a { box-shadow: 0 0 0 2px rebeccapurple; }")).toEqual([
      "rebeccapurple",
    ]);
    expect(namedColourKeywords('<div style={{ backgroundColor: "navy" }} />')).toEqual(["navy"]);
    expect(findLiteralColours("a {\n  outline-color: gold;\n}")).toEqual([
      { line: 2, hit: "gold" },
    ]);
    expect(NAMED_COLOURS.size).toBe(148);
  });

  it("rejects a named colour in a custom property outside the token sheet and in a Tailwind arbitrary value", () => {
    expect(namedColourKeywords(".card { --accent: red; }")).toEqual(["red"]);
    expect(namedColourKeywords('<div style={{ "--ring": "navy" }} />')).toEqual(["navy"]);
    expect(namedColourKeywords('<div className="bg-[red] p-2" />')).toEqual(["bg-[red]"]);
    expect(namedColourKeywords('<div className="hover:border-l-[Gold]" />')).toEqual([
      "border-l-[Gold]",
    ]);
  });

  it("allows a custom property or an arbitrary value that names no colour", () => {
    for (const line of [
      ".card { --gap: var(--space-2); --ease: linear; --weight: bold; }",
      ".card { --accent: var(--color-red-text); }",
      '<div className="grid-cols-[auto] w-[min(100%,40rem)]" />',
      "const ratio = Math.tan(--angle: 1);",
    ]) {
      expect(namedColourKeywords(line), line).toEqual([]);
    }
  });

  it("allows transparent, currentcolor, system colours and the same words in prose", () => {
    for (const line of [
      "a { border-color: transparent; }",
      "a { fill: currentColor; }",
      "a { color: CanvasText; background: Canvas; }",
      "a { outline: 2px solid var(--color-focus); }",
      "a { color: var(--color-red-text); }",
      '"forms.help": "Red answers need a second look",',
      "const tan = Math.tan(angle);",
    ]) {
      expect(namedColourKeywords(line), line).toEqual([]);
    }
  });

  it("reports the line the colour is on", () => {
    expect(findLiteralColours("a {\n  color: #fff;\n}")).toEqual([{ line: 2, hit: "#fff" }]);
  });

  it("does not read an issue reference in a string literal as a colour (#545)", () => {
    for (const line of [
      'it("covers #513", () => {});',
      'const note = "see #545 and #1234 for the rest";',
      'const short = "#42";',
    ]) {
      expect(findLiteralColours(line), line).toEqual([]);
    }
  });

  it("still reads the colours that happen to be written in digits", () => {
    expect(findLiteralColours("a { color: #123456; }").map((h) => h.hit)).toEqual(["#123456"]);
    expect(findLiteralColours("a { color: #5a3; }").map((h) => h.hit)).toEqual(["#5a3"]);
    expect(findLiteralColours("a { color: #12345678; }").map((h) => h.hit)).toEqual(["#12345678"]);
  });
});

describe("colour tokens that resolve to nothing", () => {
  it("reads the names the sheet defines", () => {
    const sheet = ":root {\n  --color-danger-fg: red;\n  --spacing-1: 4px;\n}";

    expect([...definedColourTokens(sheet)]).toEqual(["--color-danger-fg"]);
  });

  it("finds a reference in CSS and in a Tailwind arbitrary value alike", () => {
    const refs = colourTokenReferences(
      'a { color: var(--color-a); }\n<p className="text-(--color-b)" />',
    );

    expect(refs).toEqual([
      { line: 1, token: "--color-a" },
      { line: 2, token: "--color-b" },
    ]);
  });

  it("passes over a reference that names its own fallback", () => {
    expect(colourTokenReferences("a { outline-color: var(--color-x, var(--color-y)); }")).toEqual([
      { line: 1, token: "--color-y" },
    ]);
  });

  // The defect this guard exists for: a plausible but undefined name silently inherits.
  it("reports a name the sheet does not define", () => {
    const defined = definedColourTokens(":root {\n  --color-danger-fg: red;\n}");
    const used = colourTokenReferences('<p className="text-(--color-text-danger)" />');

    expect(used.filter(({ token }) => !defined.has(token))).toEqual([
      { line: 1, token: "--color-text-danger" },
    ]);
  });
});

describe("comment stripping", () => {
  it("blanks comments without moving any line", () => {
    const stripped = stripComments("one\n/* two\n   three */\nfour // five\n", true);
    expect(stripped.split("\n")).toHaveLength(5);
    expect(stripped).not.toContain("three");
    expect(stripped).not.toContain("five");
    expect(stripped).toContain("four");
  });

  it("leaves a protocol-relative URL alone", () => {
    expect(stripComments('const u = "https://example.test";', true)).toContain("example.test");
  });
});

describe("catalog values", () => {
  const CATALOG = [
    "/** Admin shell message catalog - a comment, not a string anyone reads. */",
    "export const messages = {",
    '  "app.title": "QCMS",',
    '  "enroll.intro":',
    '    "Scan this code with your app.",',
    "} as const;",
  ].join("\n");

  it("reads values, not keys or comments", () => {
    expect(catalogValues(CATALOG).map((v) => v.text)).toEqual([
      "QCMS",
      "Scan this code with your app.",
    ]);
  });

  it("catches a user-facing name on a continuation line", () => {
    const bad = CATALOG.replace("Scan this code", "Scan this admin code");
    expect(catalogValues(bad).some((v) => namesThisApp(v.text))).toBe(true);
  });
});

describe("naming this app", () => {
  it("rejects the bare word wherever a reader meets it", () => {
    for (const text of ["Open the admin", "the admin's settings", "Admins can do this", "/admin"]) {
      expect(namesThisApp(text), text).toBe(true);
    }
  });

  it("accepts the role names, which name a person and not this app", () => {
    for (const text of [
      "Ask a Workspace administrator.",
      "Site administrators approve this.",
      "administration",
    ]) {
      expect(namesThisApp(text), text).toBe(false);
    }
  });
});

describe("the allowance for a colour no custom property can reach", () => {
  it("names only files that exist and really do write a colour down", () => {
    for (const [allowed] of ALLOWED_LITERAL_COLOURS) {
      expect(existsSync(`${ROOT}${allowed}`), allowed).toBe(true);
      expect(
        findLiteralColours(readFileSync(`${ROOT}${allowed}`, "utf8")).length,
        `${allowed} needs no allowance`,
      ).toBeGreaterThan(0);
    }
  });

  it("pairs each with a test that pins its values to the sheet", () => {
    for (const [allowed, pinnedBy] of ALLOWED_LITERAL_COLOURS) {
      expect(existsSync(`${ROOT}${pinnedBy}`), `${allowed} is pinned by ${pinnedBy}`).toBe(true);
    }
  });
});

describe("the repository", () => {
  it("passes all three gates", () => {
    expect(checkAdminTheme()).toEqual([]);
  });
});
