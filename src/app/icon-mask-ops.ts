import type { IconMask } from "./pattern-engine";

export type IconTransform = Readonly<{
  flipHorizontal?: boolean;
  flipVertical?: boolean;
  rotationDeg?: number;
}>;

/** Fills enclosed holes (e.g. the inside of a ring) so stroke icons read as solid shapes. */
export function fillIconHoles(mask: IconMask): IconMask {
  const { width, height, data } = mask;
  const outside = new Uint8Array(width * height);
  const stack: number[] = [];
  const seed = (x: number, y: number) => {
    const i = y * width + x;
    if (data[i] === 0 && outside[i] === 0) {
      outside[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < width; x += 1) {
    seed(x, 0);
    seed(x, height - 1);
  }
  for (let y = 0; y < height; y += 1) {
    seed(0, y);
    seed(width - 1, y);
  }
  while (stack.length > 0) {
    const i = stack.pop() as number;
    const x = i % width;
    const y = (i - x) / width;
    if (x > 0) seed(x - 1, y);
    if (x < width - 1) seed(x + 1, y);
    if (y > 0) seed(x, y - 1);
    if (y < height - 1) seed(x, y + 1);
  }
  const filled = new Uint8Array(width * height);
  for (let i = 0; i < filled.length; i += 1) filled[i] = outside[i] ? 0 : 1;
  return { width, height, data: filled };
}

/** Applies the drop zone's rotate / flip buttons to the mask. */
export function transformIconMask(mask: IconMask, transform: IconTransform | undefined): IconMask {
  const rotation = (((transform?.rotationDeg ?? 0) % 360) + 360) % 360;
  const flipH = transform?.flipHorizontal === true;
  const flipV = transform?.flipVertical === true;
  if (rotation === 0 && !flipH && !flipV) return mask;
  const { width: w, height: h, data } = mask;
  const swap = rotation === 90 || rotation === 270;
  const outW = swap ? h : w;
  const outH = swap ? w : h;
  const out = new Uint8Array(outW * outH);
  for (let y = 0; y < outH; y += 1) {
    for (let x = 0; x < outW; x += 1) {
      const fx = flipH ? outW - 1 - x : x;
      const fy = flipV ? outH - 1 - y : y;
      let sx: number;
      let sy: number;
      switch (rotation) {
        case 90:
          sx = fy;
          sy = h - 1 - fx;
          break;
        case 180:
          sx = w - 1 - fx;
          sy = h - 1 - fy;
          break;
        case 270:
          sx = w - 1 - fy;
          sy = fx;
          break;
        default:
          sx = fx;
          sy = fy;
      }
      out[y * outW + x] = data[sy * w + sx] as number;
    }
  }
  return { width: outW, height: outH, data: out };
}

/** Thickens the shape by `radius` mask pixels (square dilation, two separable passes). */
export function dilateIconMask(mask: IconMask, radius: number): IconMask {
  const r = Math.max(0, Math.round(radius));
  if (r === 0) return mask;
  const { width, height, data } = mask;
  const pass = (src: Uint8Array, horizontal: boolean): Uint8Array => {
    const out = new Uint8Array(width * height);
    const lines = horizontal ? height : width;
    const len = horizontal ? width : height;
    for (let l = 0; l < lines; l += 1) {
      const at = (k: number) => (horizontal ? l * width + k : k * width + l);
      let count = 0;
      for (let k = 0; k < Math.min(r, len); k += 1) count += src[at(k)] as number;
      for (let k = 0; k < len; k += 1) {
        if (k + r < len) count += src[at(k + r)] as number;
        if (k - r - 1 >= 0) count -= src[at(k - r - 1)] as number;
        out[at(k)] = count > 0 ? 1 : 0;
      }
    }
    return out;
  };
  return { width, height, data: pass(pass(data, true), false) };
}

/**
 * Distance of every inside pixel from the icon edge (chamfer 3-4), normalised so the
 * deepest point is 1. Drives the thin-edge / thick-center stepping.
 */
export function computeIconDepth(mask: IconMask): IconMask {
  const { width: w, height: h, data } = mask;
  const big = 1e9;
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i += 1) d[i] = data[i] === 1 ? big : 0;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : (d[y * w + x] as number));
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      if (d[i] === 0) continue;
      d[i] = Math.min(d[i] as number, at(x - 1, y) + 3, at(x, y - 1) + 3, at(x - 1, y - 1) + 4, at(x + 1, y - 1) + 4);
    }
  }
  let max = 0;
  for (let y = h - 1; y >= 0; y -= 1) {
    for (let x = w - 1; x >= 0; x -= 1) {
      const i = y * w + x;
      if (d[i] === 0) continue;
      d[i] = Math.min(d[i] as number, at(x + 1, y) + 3, at(x, y + 1) + 3, at(x + 1, y + 1) + 4, at(x - 1, y + 1) + 4);
      if ((d[i] as number) > max) max = d[i] as number;
    }
  }
  if (max > 0) for (let i = 0; i < d.length; i += 1) d[i] = (d[i] as number) / max;
  return { width: w, height: h, data, depth: d };
}

/** Final icon mask used for drawing: transformed, optionally with holes filled. */
export function prepareIconMask(
  raw: IconMask,
  transform: IconTransform | undefined,
  fill: boolean,
  weight = 0,
): IconMask {
  const bold = dilateIconMask(transformIconMask(raw, transform), weight);
  return computeIconDepth(fill ? fillIconHoles(bold) : bold);
}
