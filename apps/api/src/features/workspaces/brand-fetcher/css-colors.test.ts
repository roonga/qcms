import { describe, expect, it } from "vitest";

import { brandSeedFrom, seedFrom } from "./derive.js";
import { CANDIDATES_MAX, headingFontFamily, rankCandidates, rulesOf } from "./css-colors.js";

/*
 * The ranking is about role, not frequency. A bank's stylesheet paints its link blue on every
 * anchor on every page and its brand colour on one header and one button, which is why counting
 * tokens read https://www.commbank.com.au as blue. This fixture is that shape, written here so
 * no test fetches a live site: the link blue outnumbers the yellow ten to one.
 */
const BANK_CSS = `
:root { --cba-black: #000000; --cba-white: #ffffff; }
html, body { color: #000000; background: #ffffff; font-family: "Gotham Narrow", Arial, sans-serif; }
h1, h2, .heading-1 { font-family: "Gotham Narrow Bold", Arial, sans-serif; }
.header, .site-header { background-color: #ffcc00; }
.btn-primary, button.primary { background: #ffcc00; color: #000000; }
.nav-bar { background-color: #ffcc00; }
a { color: #1175b5; }
a:hover, a:focus { color: #1175b5; }
.link, .link-inline, .text-link { color: #1175b5; }
.breadcrumb a, .footer a, .card a, .tile a, .promo a { color: #1175b5; }
.rates-table a, .search-results a, .pagination a { color: #1175b5; }
.alert-error { color: #c6002c; }
.alert-success { color: #008a00; }
.footer { background-color: #231f20; color: #ffffff; }
`;

describe("ranking what a site means as its brand", () => {
  it("reads a bank's header and button over the link colour it repeats everywhere", () => {
    const seed = seedFrom(undefined, BANK_CSS);
    expect(seed.primary).toBe("#ffcc00");
    expect(seed.text).toBe("#000000");
    expect(seed.background).toBe("#ffffff");
  });

  it("offers the runners-up too, best first and at most five", () => {
    const { candidates } = brandSeedFrom(undefined, BANK_CSS);
    expect(candidates[0]).toBe("#ffcc00");
    expect(candidates).toContain("#1175b5");
    expect(candidates.length).toBeGreaterThanOrEqual(3);
    expect(candidates.length).toBeLessThanOrEqual(CANDIDATES_MAX);
    expect(new Set(candidates).size).toBe(candidates.length);
  });

  it("leaves greys, blacks and whites out, however they are painted", () => {
    const { candidates } = brandSeedFrom(undefined, BANK_CSS);
    expect(candidates).not.toContain("#000000");
    expect(candidates).not.toContain("#ffffff");
    expect(candidates).not.toContain("#231f20");
  });

  it("takes a header background over a theme colour the page also declares", () => {
    const { candidates } = brandSeedFrom("#1175b5", BANK_CSS);
    expect(candidates[0]).toBe("#ffcc00");
    expect(candidates).toContain("#1175b5");
  });

  it("takes the logo's own colour as the strongest signal of all", () => {
    const { seed } = brandSeedFrom(undefined, BANK_CSS, "#e4002b");
    expect(seed.primary).toBe("#e4002b");
  });

  it("weighs a logo colour the stylesheet also paints above one it does not", () => {
    const ranked = rankCandidates({
      themeColor: undefined,
      rules: rulesOf(BANK_CSS),
      logoColor: "#ffcc00",
    });
    expect(ranked[0]).toBe("#ffcc00");
  });

  it("offers one colour of a pair that read as the same choice", () => {
    const ranked = rankCandidates({
      themeColor: undefined,
      rules: rulesOf(
        ".header{background:#ffcc00}.hero{background:#ffcc00}" +
          ".nav{background:#ffcb02}a{color:#1175b5}",
      ),
      logoColor: undefined,
    });
    expect(ranked).toStrictEqual(["#ffcc00", "#1175b5"]);
  });

  it("reads every colour in a gradient or a shorthand, not only the first", () => {
    const ranked = rankCandidates({
      themeColor: undefined,
      rules: rulesOf("header{background:linear-gradient(90deg,#ffcc00 0%,#e4002b 100%)}"),
      logoColor: undefined,
    });
    expect(ranked).toStrictEqual(["#e4002b", "#ffcc00"]);
  });

  it("ignores a custom property that names a secondary colour", () => {
    const ranked = rankCandidates({
      themeColor: undefined,
      rules: rulesOf(":root{--brand-secondary:#f59e0b;--color-primary:#0f766e}"),
      logoColor: undefined,
    });
    expect(ranked[0]).toBe("#0f766e");
  });
});

describe("the face a site sets its headings in", () => {
  it("reads the heading rule before the root rule", () => {
    expect(headingFontFamily(rulesOf(BANK_CSS))).toBe('"Gotham Narrow Bold", Arial, sans-serif');
  });

  it("falls back to the root rule where no heading rule sets one", () => {
    expect(headingFontFamily(rulesOf("body{font-family:Lexend,sans-serif}"))).toBe(
      "Lexend,sans-serif",
    );
  });

  it("reads a class that plainly names a heading", () => {
    expect(headingFontFamily(rulesOf(".page-heading{font-family:Poppins,sans-serif}"))).toBe(
      "Poppins,sans-serif",
    );
  });

  it("answers nothing where no rule sets a face", () => {
    expect(headingFontFamily(rulesOf(".a{color:#1175b5}"))).toBeUndefined();
  });
});
