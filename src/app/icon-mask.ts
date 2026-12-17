import type { IconMask } from "./pattern-engine";

/** Longest side of the rasterised icon mask, in pixels. */
const MASK_SIZE = 512;

/** Masks by media asset id, shared by the live preview and exports. */
export const iconMaskCache = new Map<string, IconMask>();

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Icon image could not be loaded."));
    image.src = url;
  });
}

/**
 * Turns an icon (SVG, PNG, JPG…) into a binary shape mask.
 * Transparent icons use their alpha; opaque ones use dark pixels as the shape.
 */
export async function rasterizeIcon(url: string): Promise<IconMask> {
  const image = await loadImage(url);
  const naturalW = image.naturalWidth || MASK_SIZE;
  const naturalH = image.naturalHeight || MASK_SIZE;
  const scale = MASK_SIZE / Math.max(naturalW, naturalH);
  const width = Math.max(1, Math.round(naturalW * scale));
  const height = Math.max(1, Math.round(naturalH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D is unavailable.");
  ctx.drawImage(image, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);

  let transparent = false;
  for (let i = 3; i < data.length; i += 4) {
    if ((data[i] as number) < 250) {
      transparent = true;
      break;
    }
  }

  const mask = new Uint8Array(width * height);
  for (let p = 0; p < mask.length; p += 1) {
    const i = p * 4;
    if (transparent) {
      mask[p] = (data[i + 3] as number) > 127 ? 1 : 0;
    } else {
      const luma = 0.299 * (data[i] as number) + 0.587 * (data[i + 1] as number) + 0.114 * (data[i + 2] as number);
      mask[p] = luma < 128 ? 1 : 0;
    }
  }
  return { width, height, data: mask };
}
