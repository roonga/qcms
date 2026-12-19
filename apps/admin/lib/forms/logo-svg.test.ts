import { afterEach, describe, expect, it, vi } from "vitest";

import { LOGO_ACCEPT, LOGO_MAX_BYTES, logoSizeRefusal } from "./logo.ts";
import { base64Of, isSvgFile, pngFromSvg, uploadableLogo } from "./logo-svg.ts";

interface Drawn {
  readonly width: number;
  readonly height: number;
  readonly src: string;
}

function stubDrawing(options: {
  readonly natural?: { readonly width: number; readonly height: number };
  readonly decodes?: boolean;
  readonly context?: boolean;
  readonly draws?: boolean;
  readonly blob?: Blob | null;
}): Drawn {
  const drawn: { width: number; height: number; src: string } = { width: 0, height: 0, src: "" };
  const natural = options.natural ?? { width: 300, height: 100 };
  vi.stubGlobal(
    "Image",
    class {
      naturalWidth = natural.width;
      naturalHeight = natural.height;
      set src(value: string) {
        drawn.src = value;
      }
      decode(): Promise<void> {
        return options.decodes === false ? Promise.reject(new Error("bad")) : Promise.resolve();
      }
    },
  );
  const canvas = {
    set width(value: number) {
      drawn.width = value;
    },
    get width() {
      return drawn.width;
    },
    set height(value: number) {
      drawn.height = value;
    },
    get height() {
      return drawn.height;
    },
    getContext: () =>
      options.context === false
        ? null
        : {
            drawImage: () => {
              if (options.draws === false) throw new Error("tainted");
            },
          },
    toBlob: (done: (blob: Blob | null) => void) => {
      done(options.blob === undefined ? new Blob(["png"]) : options.blob);
    },
  };
  vi.stubGlobal("document", { createElement: () => canvas });
  return drawn;
}

const svg = (name = "logo.svg", type = "image/svg+xml"): File =>
  new File(["<svg xmlns='http://www.w3.org/2000/svg'/>"], name, { type });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the logo picker's SVG path", () => {
  it("offers SVG by type and by extension", () => {
    expect(LOGO_ACCEPT.split(",")).toEqual(expect.arrayContaining(["image/svg+xml", ".svg"]));
  });

  it("knows an SVG by its type or its extension, and nothing else", () => {
    expect(isSvgFile(svg())).toBe(true);
    expect(isSvgFile(svg("mark.SVG", ""))).toBe(true);
    expect(isSvgFile(new File(["x"], "logo.png", { type: "image/png" }))).toBe(false);
    expect(isSvgFile(new File(["x"], "svg", { type: "image/jpeg" }))).toBe(false);
  });

  it("encodes bytes as base64", async () => {
    expect(await base64Of(new Blob(["hi"]))).toBe("aGk=");
  });

  it("passes a raster file through untouched", async () => {
    const png = new File(["x"], "logo.png", { type: "image/png" });
    expect(await uploadableLogo(png)).toBe(png);
  });

  it("draws an SVG to a PNG at a height a logo stays sharp at, within the side limit", async () => {
    const drawn = stubDrawing({});
    const blob = await uploadableLogo(svg());
    expect(blob).toBeInstanceOf(Blob);
    expect(drawn.src.startsWith("data:image/svg+xml;base64,")).toBe(true);
    expect({ width: drawn.width, height: drawn.height }).toEqual({ width: 504, height: 168 });
  });

  it("holds a very wide SVG to the side limit", async () => {
    const drawn = stubDrawing({ natural: { width: 40_000, height: 100 } });
    await pngFromSvg(svg());
    expect(drawn.width).toBe(4_096);
  });

  it("gives nothing for an SVG that does not decode, has no size, or cannot be drawn", async () => {
    stubDrawing({ decodes: false });
    expect(await pngFromSvg(svg())).toBeUndefined();
    stubDrawing({ natural: { width: 0, height: 0 } });
    expect(await pngFromSvg(svg())).toBeUndefined();
    stubDrawing({ context: false });
    expect(await pngFromSvg(svg())).toBeUndefined();
    stubDrawing({ draws: false });
    expect(await pngFromSvg(svg())).toBeUndefined();
    stubDrawing({ blob: null });
    expect(await pngFromSvg(svg())).toBeUndefined();
  });

  it("leaves the drawn PNG to the same size limit as any other upload", async () => {
    stubDrawing({ blob: new Blob([new Uint8Array(LOGO_MAX_BYTES + 1)]) });
    const blob = await uploadableLogo(svg());
    expect(blob).toBeDefined();
    expect(logoSizeRefusal(blob?.size ?? 0)).toBe("tooLarge");
  });
});
