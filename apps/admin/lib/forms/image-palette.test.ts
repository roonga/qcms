import { describe, expect, it } from "vitest";

import {
  IMAGE_CANDIDATES_MAX,
  IMAGE_MAX_BYTES,
  paletteFromImage,
  quantise,
} from "./image-palette.ts";

/* Colours are built from channels rather than written as hex: `check:admin-theme` reads a literal
   colour anywhere in this tree as a token that belongs in the sheet, and these are pixels. */
type Rgb = readonly [number, number, number];

function hex(colour: Rgb): string {
  return `#${colour.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

const WHITE: Rgb = [255, 255, 255];
const INK: Rgb = [17, 17, 17];
const BLACK: Rgb = [0, 0, 0];
const GREY: Rgb = [128, 128, 128];
const YELLOW: Rgb = [255, 204, 0];
const DULLER_YELLOW: Rgb = [239, 196, 0];
const BLUE: Rgb = [17, 117, 181];
const GREEN: Rgb = [0, 138, 0];
const RED: Rgb = [198, 0, 44];
const VIOLET: Rgb = [123, 44, 191];
const TEAL: Rgb = [0, 163, 163];

interface Run {
  readonly colour: Rgb;
  readonly pixels: number;
  readonly alpha?: number;
}

/** One RGBA buffer from a list of runs, as a canvas would hand it over. */
function read(runs: readonly Run[]): ReturnType<typeof quantise> {
  const pixels = runs.reduce((total, run) => total + run.pixels, 0);
  const data = new Uint8ClampedArray(pixels * 4);
  let at = 0;
  for (const run of runs) {
    for (let drawn = 0; drawn < run.pixels; drawn += 1) {
      data.set([...run.colour, run.alpha ?? 255], at);
      at += 4;
    }
  }
  return quantise(data, pixels);
}

describe("the colours a screenshot gives up", () => {
  it("reads the page and the text off the neutrals and the accents off the rest", () => {
    const palette = read([
      { colour: WHITE, pixels: 800 },
      { colour: INK, pixels: 120 },
      { colour: YELLOW, pixels: 60 },
      { colour: BLUE, pixels: 20 },
    ]);
    expect(palette.background).toBe(hex(WHITE));
    expect(palette.text).toBe(hex(INK));
    expect(palette.candidates).toStrictEqual([hex(YELLOW), hex(BLUE)]);
  });

  it("orders accents by the area each covers", () => {
    expect(
      read([
        { colour: WHITE, pixels: 500 },
        { colour: BLUE, pixels: 90 },
        { colour: YELLOW, pixels: 10 },
      ]).candidates,
    ).toStrictEqual([hex(BLUE), hex(YELLOW)]);
  });

  it("offers one colour of a pair too close to read as two choices", () => {
    expect(
      read([
        { colour: WHITE, pixels: 500 },
        { colour: YELLOW, pixels: 80 },
        { colour: DULLER_YELLOW, pixels: 40 },
      ]).candidates,
    ).toStrictEqual([hex(YELLOW)]);
  });

  it("offers at most five accents", () => {
    const palette = read([
      { colour: WHITE, pixels: 400 },
      { colour: YELLOW, pixels: 60 },
      { colour: BLUE, pixels: 50 },
      { colour: GREEN, pixels: 40 },
      { colour: RED, pixels: 30 },
      { colour: VIOLET, pixels: 20 },
      { colour: TEAL, pixels: 10 },
    ]);
    expect(palette.candidates).toHaveLength(IMAGE_CANDIDATES_MAX);
    expect(palette.candidates[0]).toBe(hex(YELLOW));
  });

  it("skips what is near enough to transparent to be the canvas", () => {
    const palette = read([
      { colour: WHITE, pixels: 300 },
      { colour: INK, pixels: 40 },
      { colour: YELLOW, pixels: 900, alpha: 0 },
      { colour: BLUE, pixels: 20 },
    ]);
    expect(palette.candidates).toStrictEqual([hex(BLUE)]);
  });

  it("answers no accent for an image of greys alone", () => {
    const palette = read([
      { colour: WHITE, pixels: 300 },
      { colour: GREY, pixels: 100 },
      { colour: BLACK, pixels: 50 },
    ]);
    expect(palette.candidates).toStrictEqual([]);
    expect(palette.background).toBe(hex(WHITE));
    expect(palette.text).toBe(hex(BLACK));
  });

  it("takes no text colour from an image of one colour", () => {
    const palette = read([{ colour: WHITE, pixels: 100 }]);
    expect(palette.background).toBe(hex(WHITE));
    expect(palette.text).toBeUndefined();
  });
});

describe("what the reader refuses before it decodes anything", () => {
  it("takes PNG, JPEG and WebP and nothing else", async () => {
    await expect(paletteFromImage(new Blob([], { type: "image/gif" }))).rejects.toMatchObject({
      reason: "unsupported",
    });
    await expect(paletteFromImage(new Blob([], { type: "image/svg+xml" }))).rejects.toMatchObject({
      reason: "unsupported",
    });
  });

  it("refuses an image past the byte cap without reading it", async () => {
    const oversize = new Blob([new Uint8Array(IMAGE_MAX_BYTES + 1)], { type: "image/png" });
    await expect(paletteFromImage(oversize)).rejects.toMatchObject({ reason: "too-large" });
  });
});
