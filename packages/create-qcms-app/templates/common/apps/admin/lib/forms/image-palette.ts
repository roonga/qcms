/**
 * A palette read from a screenshot, in the browser. Nothing is uploaded: the bytes are drawn
 * on a canvas, counted, and dropped, and only the colours the person confirms are ever sent.
 * Turning those colours into readable palettes is the API's, because the contrast work is the
 * kernel's and the admin runs no kernel code.
 */

export const IMAGE_MAX_BYTES = 8 * 1024 * 1024;

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

/** The longest edge the image is drawn at, so a 4K screenshot costs the same as a small one. */
const SAMPLE_EDGE = 320;

/** 16 levels a channel, which groups the shades of one painted surface without merging two. */
const BUCKET_SHIFT = 4;

const CHROMATIC_SPREAD = 48;
const OPAQUE_ENOUGH = 128;
export const IMAGE_CANDIDATES_MAX = 5;
/** Two colours this close read as one choice, as they do in a stylesheet. */
const MERGE_DISTANCE = 32;
/** A neutral has to cover this much of the image to be read as its text colour. */
const TEXT_AREA_SHARE = 0.002;

export type ImagePaletteRefusal = "too-large" | "unsupported" | "unreadable" | "no-colour";

export class ImageRefused extends Error {
  constructor(readonly reason: ImagePaletteRefusal) {
    super(`image refused: ${reason}`);
    this.name = "ImageRefused";
  }
}

export interface ImagePalette {
  /** Chromatic colours by the area they cover, most first. */
  readonly candidates: readonly string[];
  readonly background: string | undefined;
  readonly text: string | undefined;
}

interface Bucket {
  red: number;
  green: number;
  blue: number;
  weight: number;
}

function hex2(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .padStart(2, "0");
}

function meanHex(bucket: Bucket): string {
  return `#${[bucket.red, bucket.green, bucket.blue]
    .map((sum) => hex2(sum / bucket.weight))
    .join("")}`;
}

function add(buckets: Map<number, Bucket>, red: number, green: number, blue: number): void {
  const key =
    ((red >> BUCKET_SHIFT) << (BUCKET_SHIFT * 2)) |
    ((green >> BUCKET_SHIFT) << BUCKET_SHIFT) |
    (blue >> BUCKET_SHIFT);
  const held = buckets.get(key);
  if (held === undefined) buckets.set(key, { red, green, blue, weight: 1 });
  else {
    held.red += red;
    held.green += green;
    held.blue += blue;
    held.weight += 1;
  }
}

function channels(color: string): [number, number, number] {
  return [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16)) as [
    number,
    number,
    number,
  ];
}

function near(left: string, right: string): boolean {
  const a = channels(left);
  const b = channels(right);
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < MERGE_DISTANCE;
}

/** Not WCAG luminance: this only has to order two neutrals, and the kernel does the real work. */
function brightness(color: string): number {
  const [red, green, blue] = channels(color);
  return 0.299 * red + 0.587 * green + 0.114 * blue;
}

function heaviest(buckets: Map<number, Bucket>): Bucket[] {
  return [...buckets.values()].sort((a, b) => b.weight - a.weight);
}

/**
 * Counts one RGBA image into chromatic and neutral buckets and reads the accents, the page
 * colour and the text colour off them. `data` is four bytes a pixel, as a canvas gives it.
 */
export function quantise(data: Uint8ClampedArray | Uint8Array, pixels: number): ImagePalette {
  const chromatic = new Map<number, Bucket>();
  const neutral = new Map<number, Bucket>();
  let counted = 0;
  for (let at = 0; at < pixels; at += 1) {
    const index = at * 4;
    const red = data[index] ?? 0;
    const green = data[index + 1] ?? 0;
    const blue = data[index + 2] ?? 0;
    if ((data[index + 3] ?? 0) < OPAQUE_ENOUGH) continue;
    counted += 1;
    const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
    add(spread >= CHROMATIC_SPREAD ? chromatic : neutral, red, green, blue);
  }
  const candidates: string[] = [];
  for (const bucket of heaviest(chromatic)) {
    if (candidates.length >= IMAGE_CANDIDATES_MAX) break;
    const color = meanHex(bucket);
    if (!candidates.some((held) => near(held, color))) candidates.push(color);
  }
  const neutrals = heaviest(neutral);
  const background = neutrals[0] === undefined ? undefined : meanHex(neutrals[0]);
  const text =
    background === undefined
      ? undefined
      : neutrals
          .filter((bucket) => bucket.weight >= counted * TEXT_AREA_SHARE)
          .map(meanHex)
          .sort(
            (a, b) =>
              Math.abs(brightness(b) - brightness(background)) -
              Math.abs(brightness(a) - brightness(background)),
          )[0];
  return {
    candidates,
    background,
    text: text === background ? undefined : text,
  };
}

function drawnSize(width: number, height: number): { width: number; height: number } {
  const longest = Math.max(width, height, 1);
  const scale = Math.min(1, SAMPLE_EDGE / longest);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

async function decode(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file);
  } catch {
    throw new ImageRefused("unreadable");
  }
}

/**
 * The colours one pasted, dropped or chosen screenshot gives up. PNG, JPEG and WebP only,
 * under the byte cap, decoded by the browser and never sent anywhere.
 */
export async function paletteFromImage(file: Blob): Promise<ImagePalette> {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) {
    throw new ImageRefused("unsupported");
  }
  if (file.size > IMAGE_MAX_BYTES) throw new ImageRefused("too-large");
  const bitmap = await decode(file);
  const size = drawnSize(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (context === null) {
    bitmap.close();
    throw new ImageRefused("unreadable");
  }
  context.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();
  let read: ImageData;
  try {
    read = context.getImageData(0, 0, size.width, size.height);
  } catch {
    throw new ImageRefused("unreadable");
  }
  const palette = quantise(read.data, size.width * size.height);
  if (palette.candidates.length === 0) throw new ImageRefused("no-colour");
  return palette;
}
