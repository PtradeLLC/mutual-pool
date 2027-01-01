// Logos uploaded on the Partner Promo Apparel page: checked, re-encoded (so
// nothing but a picture is ever stored) and kept small enough to save.
import sharp from 'sharp';

export class LogoError extends Error {}

export interface ProcessedLogo {
  data: Buffer; // WebP
  width: number;
  height: number;
  /** Has see-through areas; otherwise it prints with its own background. */
  transparent: boolean;
  /** Mostly dark: needs the white panel to show on black fabric. */
  dark: boolean;
  /** Too few pixels to print sharply at chest size. */
  lowResolution: boolean;
}

const MAX_SAVED_BYTES = 680 * 1024; // one saved document each, as base64

export async function processLogo(input: Buffer): Promise<ProcessedLogo> {
  let image: Buffer;
  try {
    const meta = await sharp(input, { limitInputPixels: 50_000_000 }).metadata();
    if (!['png', 'jpeg', 'webp'].includes(String(meta.format))) throw new LogoError('Choose a PNG, JPG or WebP picture.');
    image = await sharp(input, { limitInputPixels: 50_000_000 }).rotate().toColourspace('srgb').ensureAlpha().png({ compressionLevel: 3 }).toBuffer();
  } catch (err) {
    if (err instanceof LogoError) throw err;
    throw new LogoError('That picture could not be read. Try saving it as a PNG.');
  }
  // See-through margins would only make the printed logo smaller.
  const { channels } = await sharp(image).stats();
  const transparent = channels[3].min < 250;
  if (channels[3].max === 0) throw new LogoError('That picture is completely see-through.');
  if (transparent) image = await sharp(image).trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 5 }).png({ compressionLevel: 3 }).toBuffer().catch(() => image);
  const { width = 0, height = 0 } = await sharp(image).metadata();
  if (width < 64 || height < 64) throw new LogoError('That picture is too small to print. Use one at least 1000 pixels wide.');

  const { data: px } = await sharp(image).resize({ width: 120, height: 120, fit: 'inside' }).raw().toBuffer({ resolveWithObject: true });
  let light = 0;
  let solid = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue;
    solid++;
    light += (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
  }
  const dark = transparent && solid > 0 && light / solid < 0.28;

  for (const [side, quality] of [[2000, 95], [2000, 88], [1600, 88], [1200, 88], [1000, 82], [800, 75]] as const) {
    const out = await sharp(image).resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true }).webp({ quality, alphaQuality: 100 }).toBuffer({ resolveWithObject: true });
    if (out.data.length <= MAX_SAVED_BYTES) {
      return { data: out.data, width: out.info.width, height: out.info.height, transparent, dark, lowResolution: Math.max(width, height) < 900 };
    }
  }
  throw new LogoError('That picture is too detailed to save. Try a simpler version of the logo.');
}
