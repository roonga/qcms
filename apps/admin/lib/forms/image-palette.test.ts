import { describe, expect, it } from "vitest";

import { IMAGE_CANDIDATES_MAX, quantise } from "./image-palette.ts";

/** One RGBA buffer from a list of `[hex, how many pixels]`, as a canvas would hand it over. */
function image(runs: readonly (readonly [string, number])[]): {
  readonly data: Uint8ClampedArray;
  readonly pixels: number;
} {
  const pixels = runs.reduce((total, [, count]) => total + count, 0);
  const data = new Uint8ClampedArray(pixels * 4);
  let at = 0;
  for (const [hex, count] of runs) {
    const [red, green, blue] = [1, 3, 5].map((from) =>
      Number.parseInt(hex.slice(from, from + 2), 16),
    ) as [number, number, number];
    for (let drawn = 0; drawn < count; drawn += 1) {
      data.set([red, green, blue, hex.length > 7 ? 0 : 255], at);
      at += 4;
    }
  }
  return { data, pixels };
}

function read(runs: readonly (readonly [string, number])[]): ReturnType<typeof quantise> {
  const { data, pixels } = image(runs);
  return quantise(data, pixels);
}

describe("the colours a screenshot gives up", () => {
  it("reads the page and the text off the neutrals and the accents off the rest", () => {
    const palette = read([
      ["#ffffff", 800],
      ["#111111", 120],
      ["#ffcc00", 60],
      ["#1175b5", 20],
    ]);
    expect(palette.background).toBe("#ffffff");
    expect(palette.text).toBe("#111111");
    expect(palette.candidates).toStrictEqual(["#ffcc00", "#1175b5"]);
  });

  it("orders accents by the area each covers", () => {
    expect(
      read([
        ["#ffffff", 500],
        ["#1175b5", 90],
        ["#ffcc00", 10],
      ]).candidates,
    ).toStrictEqual(["#1175b5", "#ffcc00"]);
  });

  it("offers one colour of a pair too close to read as two choices", () => {
    expect(
      read([
        ["#ffffff", 500],
        ["#ffcc00", 80],
        ["#efc400", 40],
      ]).candidates,
    ).toStrictEqual(["#ffcc00"]);
  });

  it("offers at most five accents", () => {
    const palette = read([
      ["#ffffff", 400],
      ["#ffcc00", 60],
      ["#1175b5", 50],
      ["#008a00", 40],
      ["#c6002c", 30],
      ["#7b2cbf", 20],
      ["#00a3a3", 10],
    ]);
    expect(palette.candidates).toHaveLength(IMAGE_CANDIDATES_MAX);
    expect(palette.candidates[0]).toBe("#ffcc00");
  });

  it("skips what is near enough to transparent to be the canvas", () => {
    const palette = read([
      ["#ffffff", 300],
      ["#111111", 40],
      ["#ffcc0000", 900],
      ["#1175b5", 20],
    ]);
    expect(palette.candidates).toStrictEqual(["#1175b5"]);
  });

  it("answers no accent for an image of greys alone", () => {
    const palette = read([
      ["#ffffff", 300],
      ["#808080", 100],
      ["#000000", 50],
    ]);
    expect(palette.candidates).toStrictEqual([]);
    expect(palette.background).toBe("#ffffff");
    expect(palette.text).toBe("#000000");
  });

  it("takes no text colour from an image of one colour", () => {
    const palette = read([["#ffffff", 100]]);
    expect(palette.background).toBe("#ffffff");
    expect(palette.text).toBeUndefined();
  });
});
