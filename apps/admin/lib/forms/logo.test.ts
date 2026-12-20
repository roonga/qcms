import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { RASTER_LOGO_CONTENT_TYPES } from "@roonga/qcms-core";
import { describe, expect, it } from "vitest";

import {
  LOGO_ACCEPT,
  LOGO_MAX_BYTES,
  LOGO_MAX_LABEL,
  LOGO_MAX_SIDE,
  formLogoSrc,
  logoSizeRefusal,
} from "./logo.ts";

const DB_CONSTANT = fileURLToPath(
  new URL("../../../../packages/db/src/schema/control/workspace-themes.ts", import.meta.url),
);

const CODEC_LIMITS = fileURLToPath(
  new URL("../../../api/src/features/workspaces/brand-fetcher/logo-dimensions.ts", import.meta.url),
);

function declared(source: string, name: string): number {
  const match = new RegExp(`export const ${name} = ([\\d_]+);`, "u").exec(source);
  expect(match, `${name} is no longer declared where this test reads it`).not.toBeNull();
  return Number((match?.[1] ?? "").replaceAll("_", ""));
}

describe("the picker's limits", () => {
  it("caps bytes where the stored column does", () => {
    expect(LOGO_MAX_BYTES).toBe(declared(readFileSync(DB_CONSTANT, "utf8"), "LOGO_MAX_BYTES"));
  });

  it("names the side the codec refuses beyond", () => {
    expect(LOGO_MAX_SIDE).toBe(declared(readFileSync(CODEC_LIMITS, "utf8"), "LOGO_MAX_SIDE"));
  });

  it("writes the byte cap as a label rather than carrying a second copy of it", () => {
    expect(LOGO_MAX_LABEL).toBe(`${String(LOGO_MAX_BYTES / 1024)} KB`);
  });

  it("offers the raster types the API re-encodes, and SVG, which the browser draws to PNG first", () => {
    // The sniff admits WebP, but the codec refuses it, so the picker may not offer it.
    expect(LOGO_ACCEPT.split(",")).toEqual([
      ...RASTER_LOGO_CONTENT_TYPES.filter((type) => type !== "image/webp"),
      "image/svg+xml",
      ".svg",
    ]);
  });

  it("names the sizes the upload route would refuse", () => {
    expect(logoSizeRefusal(0)).toBe("empty");
    expect(logoSizeRefusal(LOGO_MAX_BYTES)).toBeUndefined();
    expect(logoSizeRefusal(LOGO_MAX_BYTES + 1)).toBe("tooLarge");
  });
});

describe("the preview's logo address", () => {
  const KEY = "e".repeat(64);

  it("is a path on the admin's own origin, with the form id encoded", () => {
    expect(formLogoSrc("frm_a", KEY)).toBe(`/forms/frm_a/logos/${KEY}`);
    expect(formLogoSrc("frm_a/../x", KEY)).toBe(`/forms/frm_a%2F..%2Fx/logos/${KEY}`);
  });

  it("is no address at all for a missing or malformed key", () => {
    for (const key of [null, undefined, "", "E".repeat(64), "e".repeat(63), `${KEY}/x`]) {
      expect(formLogoSrc("frm_a", key)).toBeUndefined();
    }
  });
});
