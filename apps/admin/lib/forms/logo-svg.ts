import { LOGO_MAX_SIDE } from "@/lib/forms/logo";

const SVG_TYPE = "image/svg+xml";
/* A logo shows 28 px tall; six times that stays sharp at 200% zoom on a dense screen. */
const SVG_LOGO_HEIGHT = 168;

export function isSvgFile(file: File): boolean {
  return file.type === SVG_TYPE || /\.svg$/iu.test(file.name);
}

export async function base64Of(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/**
 * The PNG the browser draws from an SVG, uploaded in its place. Loaded as an image, an SVG
 * runs no script and fetches nothing it names, and only the drawn pixels leave the browser.
 * `undefined` where the file does not draw.
 */
export async function pngFromSvg(file: File): Promise<Blob | undefined> {
  const image = new Image();
  image.src = `data:${SVG_TYPE};base64,${await base64Of(file)}`;
  try {
    await image.decode();
  } catch {
    return undefined;
  }
  const { naturalWidth: width, naturalHeight: height } = image;
  if (width === 0 || height === 0) return undefined;
  const scale = Math.min(SVG_LOGO_HEIGHT / height, LOGO_MAX_SIDE / width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (context === null) return undefined;
  try {
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | undefined>((resolve) => {
      canvas.toBlob((blob) => {
        resolve(blob ?? undefined);
      }, "image/png");
    });
  } catch {
    return undefined;
  }
}

/** The file as it is uploaded: an SVG as its PNG, anything else untouched. */
export async function uploadableLogo(file: File): Promise<Blob | undefined> {
  return isSvgFile(file) ? pngFromSvg(file) : file;
}
