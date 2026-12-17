/**
 * Gridline pattern engine.
 *
 * Builds Op Art line patterns as plain geometry (rounded rectangles and
 * polygons) in "pattern space": a box that covers the rotated output frame,
 * with every line running along the local Y axis. The same geometry feeds the
 * live Canvas 2D preview, PNG export and editable SVG export.
 */

export type Waveform =
  | "sine"
  | "triangle"
  | "square"
  | "sawtooth"
  | "arc"
  | "diagonal"
  | "stairs";
export type BandRhythm = "ramp" | "cycle" | "mirror";
export type Transition = "stepped" | "smooth";
export type LineAnchor = "center" | "start" | "end";
export type IconEffect = "pop" | "solid" | "invert";

/**
 * Rasterised icon shape: 1 inside, 0 outside, row-major.
 * `depth` (optional) is each pixel's distance from the icon edge, 0..1 (1 = deepest point).
 */
export type IconMask = Readonly<{ width: number; height: number; data: Uint8Array; depth?: Float32Array }>;

export type IconParams = Readonly<{
  mask: IconMask;
  /** Where the icon sits, in frame coordinates (origin top-left). */
  rect: Readonly<{ x: number; y: number; width: number; height: number }>;
  effect: IconEffect;
  /** Thickness steps from the icon edge (thin) to its center (thick). */
  steps: number;
  /** How deep into the icon, 0..1 of its deepest point, the lines reach full thickness. */
  taper: number;
}>;

export type PatternParams = Readonly<{
  /** Number of parallel lines across the pattern. */
  count: number;
  /** Thinnest line width, % of the line pitch. */
  thin: number;
  /** Thickest line width, % of the line pitch. */
  thick: number;
  /** Spacing skew, -100..100: compresses lines toward one side. */
  spacing: number;
  /** Pattern rotation in degrees. */
  angle: number;
  /** Corner radius, % of the largest possible radius. */
  radius: number;
  anchor: LineAnchor;
  waveform: Waveform;
  /** Wave amplitude, % of the pattern length. */
  amplitude: number;
  /** Wave cycles across the pattern. */
  frequency: number;
  /** Wave phase in degrees. */
  phase: number;
  transition: Transition;
  /** Parallel band boundaries per pattern length. */
  bands: number;
  /** Distinct thickness levels. */
  levels: number;
  rhythm: BandRhythm;
  /** Grid rows along each line; 0 follows the wave freely. */
  rows: number;
  /** Interweave: shifts every other line by this % of a band. */
  stagger: number;
  /** Sideways shift of thick segments, % of the line pitch. */
  shift: number;
  /** Optional icon whose shape is carved into the lines. */
  icon?: IconParams | null;
}>;

export type PatternColors = Readonly<{ foreground: string }>;

/** Rounded rectangle in pattern space. */
export type PatternRect = Readonly<{
  kind: "rect";
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
}>;

/** Closed polygon in pattern space (smooth tapered lines). */
export type PatternPolygon = Readonly<{
  kind: "polygon";
  points: readonly number[];
}>;

export type PatternShape = PatternRect | PatternPolygon;

export type PatternGeometry = Readonly<{
  /** Pattern-space box size; its centre sits on the frame centre. */
  boxWidth: number;
  boxHeight: number;
  /** Rotation applied around the frame centre, in degrees. */
  angle: number;
  /** One entry per line, each a list of shapes. */
  lines: readonly (readonly PatternShape[])[];
}>;

const TAU = Math.PI * 2;
const EPSILON = 1e-6;

function fract(x: number): number {
  return x - Math.floor(x);
}

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

/** Waveform value in roughly [-1, 1] for a position measured in cycles. */
export function sampleWaveform(waveform: Waveform, x: number): number {
  switch (waveform) {
    case "sine":
      return Math.sin(TAU * x);
    case "triangle":
      return 1 - 4 * Math.abs(fract(x + 0.25) - 0.5);
    case "square":
      return fract(x) < 0.5 ? 1 : -1;
    case "sawtooth":
      return 2 * fract(x) - 1;
    case "arc": {
      const t = 2 * fract(x + 0.5) - 1;
      return 2 * Math.sqrt(Math.max(0, 1 - t * t)) - 1;
    }
    case "diagonal":
      return 2 * x;
    case "stairs":
      return (Math.floor(fract(x) * 4) / 3) * 2 - 1;
    default:
      return 0;
  }
}

/** Maps a continuous band index to a thickness level in [0, 1]. */
function levelFromIndex(index: number, levels: number, rhythm: BandRhythm): number {
  const top = Math.max(1, levels - 1);
  switch (rhythm) {
    case "ramp":
      return clamp(index, 0, top) / top;
    case "cycle": {
      const m = ((index % levels) + levels) % levels;
      return Math.min(m, top) / top;
    }
    case "mirror": {
      const period = 2 * top;
      const m = ((index % period) + period) % period;
      return (m <= top ? m : period - m) / top;
    }
    default:
      return 0;
  }
}

/** Cumulative position (0..1) of a line boundary under the spacing skew. */
function warp(x: number, skew: number): number {
  return x + skew * x * (1 - x);
}

type LineFrame = Readonly<{
  center: number;
  pitch: number;
  u: number;
  odd: boolean;
}>;

type Edge = Readonly<{ left: number; right: number }>;

export function buildPatternGeometry(
  params: PatternParams,
  frameWidth: number,
  frameHeight: number,
): PatternGeometry {
  const count = Math.max(1, Math.round(params.count));
  const angleRad = (params.angle * Math.PI) / 180;
  const cos = Math.abs(Math.cos(angleRad));
  const sin = Math.abs(Math.sin(angleRad));
  const boxWidth = frameWidth * cos + frameHeight * sin;
  const boxHeight = frameWidth * sin + frameHeight * cos;

  const skew = clamp(params.spacing / 100, -1, 1);
  const thin = clamp(Math.min(params.thin, params.thick), 0, 200) / 100;
  const thick = clamp(Math.max(params.thin, params.thick), 0, 200) / 100;
  const levels = Math.max(2, Math.round(params.levels));
  const bands = Math.max(0.25, params.bands);
  const amplitude = params.amplitude / 100;
  const phase = params.phase / 360;
  const stagger = params.stagger / 100;
  const shift = params.shift / 100;
  const rows = Math.max(0, Math.round(params.rows));
  const stepped = params.transition === "stepped";

  // Extend lines past the box so rounded ends never show at the frame edge.
  const avgPitch = boxWidth / count;
  const margin = avgPitch * 2 + boxHeight * 0.02;
  const vStart = -margin / boxHeight;
  const vEnd = 1 + margin / boxHeight;

  const boundary = (u: number): number =>
    0.5 - (amplitude / 2) * sampleWaveform(params.waveform, params.frequency * (u - 0.5) + phase);

  // Continuous band index along a line: linear in v.
  const bandIndex = (line: LineFrame, v: number): number => {
    const offset = line.odd ? stagger : 0;
    return (v - boundary(line.u)) * bands + offset + levels / 2;
  };

  const edgeFor = (line: LineFrame, t: number): Edge => {
    const width = line.pitch * (thin + (thick - thin) * t);
    const dx = shift * line.pitch * t;
    let left: number;
    switch (params.anchor) {
      case "start":
        left = line.center - (line.pitch * thin) / 2;
        break;
      case "end":
        left = line.center + (line.pitch * thin) / 2 - width;
        break;
      default:
        left = line.center - width / 2;
    }
    return { left: left + dx, right: left + dx + width };
  };

  const radiusFactor = clamp(params.radius / 100, 0, 1);
  const lines: PatternShape[][] = [];
  const icon = params.icon ?? null;
  const iconSampler = icon
    ? createIconSampler(icon, frameWidth, frameHeight, boxWidth, boxHeight, angleRad)
    : null;

  for (let i = 0; i < count; i += 1) {
    const a = warp(i / count, skew);
    const b = warp((i + 1) / count, skew);
    const line: LineFrame = {
      center: ((a + b) / 2) * boxWidth,
      pitch: (b - a) * boxWidth,
      u: (a + b) / 2,
      odd: i % 2 === 1,
    };

    const inside = iconSampler ? iconSampler(line.center, vStart, vEnd) : [];

    if (stepped || rows > 0) {
      const segments = rows > 0
        ? rowSegments(line, rows, vStart, vEnd, stepped, bandIndex, levels, params.rhythm)
        : freeSteppedSegments(line, vStart, vEnd, bands, bandIndex, levels, params.rhythm);
      const carved = icon ? carveSegments(segments, inside, icon.effect) : segments;
      lines.push(segmentsToRects(carved, line, edgeFor, boxHeight, radiusFactor));
    } else {
      lines.push([smoothPolygon(line, vStart, vEnd, bands, bandIndex, levels, params.rhythm, edgeFor, boxHeight, inside, icon?.effect)]);
    }
  }

  return { boxWidth, boxHeight, angle: params.angle, lines };
}

type Segment = { v0: number; v1: number; t: number };

function rowSegments(
  line: LineFrame,
  rows: number,
  vStart: number,
  vEnd: number,
  stepped: boolean,
  bandIndex: (line: LineFrame, v: number) => number,
  levels: number,
  rhythm: BandRhythm,
): Segment[] {
  const segments: Segment[] = [];
  const first = Math.floor(vStart * rows);
  const last = Math.ceil(vEnd * rows);
  for (let r = first; r < last; r += 1) {
    const v0 = Math.max(vStart, r / rows);
    const v1 = Math.min(vEnd, (r + 1) / rows);
    const vc = clamp((r + 0.5) / rows, 0, 1);
    const q = bandIndex(line, vc);
    const t = levelFromIndex(stepped ? Math.floor(q) : q - 0.5, levels, rhythm);
    segments.push({ v0, v1, t });
  }
  return segments;
}

function freeSteppedSegments(
  line: LineFrame,
  vStart: number,
  vEnd: number,
  bands: number,
  bandIndex: (line: LineFrame, v: number) => number,
  levels: number,
  rhythm: BandRhythm,
): Segment[] {
  // q(v) = v * bands + c, so integer crossings are evenly spaced in v.
  const c = bandIndex(line, 0);
  const qStart = vStart * bands + c;
  const qEnd = vEnd * bands + c;
  const segments: Segment[] = [];
  let v = vStart;
  for (let k = Math.floor(qStart); k < qEnd; k += 1) {
    const next = Math.min(vEnd, (k + 1 - c) / bands);
    if (next > v + EPSILON) {
      segments.push({ v0: v, v1: next, t: levelFromIndex(k, levels, rhythm) });
    }
    v = next;
  }
  return segments;
}

function segmentsToRects(
  segments: readonly Segment[],
  line: LineFrame,
  edgeFor: (line: LineFrame, t: number) => Edge,
  boxHeight: number,
  radiusFactor: number,
): PatternRect[] {
  // Merge neighbours with identical edges so corners only round where the line changes.
  const merged: { v0: number; v1: number; edge: Edge }[] = [];
  for (const segment of segments) {
    const edge = edgeFor(line, segment.t);
    const prev = merged[merged.length - 1];
    if (
      prev &&
      Math.abs(prev.edge.left - edge.left) < 1e-4 &&
      Math.abs(prev.edge.right - edge.right) < 1e-4
    ) {
      prev.v1 = segment.v1;
    } else {
      merged.push({ v0: segment.v0, v1: segment.v1, edge });
    }
  }

  const rects: PatternRect[] = [];
  for (const piece of merged) {
    const width = piece.edge.right - piece.edge.left;
    const height = (piece.v1 - piece.v0) * boxHeight;
    if (width <= 0.01 || height <= 0.01) continue;
    rects.push({
      kind: "rect",
      x: piece.edge.left,
      y: piece.v0 * boxHeight,
      width,
      height,
      radius: radiusFactor * Math.min(width / 2, height / 2),
    });
  }
  return rects;
}

function smoothPolygon(
  line: LineFrame,
  vStart: number,
  vEnd: number,
  bands: number,
  bandIndex: (line: LineFrame, v: number) => number,
  levels: number,
  rhythm: BandRhythm,
  edgeFor: (line: LineFrame, t: number) => Edge,
  boxHeight: number,
  inside: readonly Interval[] = [],
  effect: IconEffect | undefined = undefined,
): PatternPolygon {
  // Thickness is piecewise linear in v with breakpoints where q - 0.5 is an integer.
  const c = bandIndex(line, 0) - 0.5;
  const cuts = new Set<number>([vStart, vEnd]);
  const kStart = Math.ceil(vStart * bands + c);
  const kEnd = Math.floor(vEnd * bands + c);
  for (let k = kStart; k <= kEnd; k += 1) {
    const v = (k - c) / bands;
    if (v > vStart + EPSILON && v < vEnd - EPSILON) cuts.add(v);
  }
  for (const [a, b] of inside) {
    cuts.add(a);
    cuts.add(b);
  }
  const breakpoints = [...cuts].sort((x, y) => x - y);
  const baseT = (v: number) => levelFromIndex(v * bands + c, levels, rhythm);

  const left: number[] = [];
  const right: number[] = [];
  const push = (v: number, t: number) => {
    const edge = edgeFor(line, t);
    const y = v * boxHeight;
    left.push(edge.left, y);
    right.push(edge.right, y);
  };
  for (const v of breakpoints) {
    const t = baseT(v);
    const before = insideAt(inside, v - EPSILON);
    const after = insideAt(inside, v + EPSILON);
    const style = (depthT: number | null) =>
      !effect ? t : depthT !== null ? applyIconEffect(t, effect, depthT) : iconOutside(t, effect);
    push(v, style(before));
    if (before !== after) push(v, style(after));
  }
  const points = [...left];
  for (let i = right.length - 2; i >= 0; i -= 2) {
    points.push(right[i] as number, right[i + 1] as number);
  }
  return { kind: "polygon", points };
}

/** Closed-open range of v along one line inside the icon, with its stepped depth level (0..1]. */
type Interval = readonly [number, number, number];

function insideAt(intervals: readonly Interval[], v: number): number | null {
  for (const [a, b, depthT] of intervals) if (v >= a && v < b) return depthT;
  return null;
}

/** Line thickness level inside the icon: thin at its edges, thick toward its center. */
export function applyIconEffect(t: number, effect: IconEffect, depthT = 1): number {
  switch (effect) {
    case "invert":
      return 1 - t;
    default:
      return depthT;
  }
}

/** Line thickness level outside the icon. */
export function iconOutside(t: number, effect: IconEffect): number {
  switch (effect) {
    case "solid":
      return 0;
    case "invert":
      return t;
    default:
      return 0.4 * t;
  }
}

/** Splits segments at icon edges and restyles the parts inside the icon. */
function carveSegments(segments: readonly Segment[], inside: readonly Interval[], effect: IconEffect): Segment[] {
  const out: Segment[] = [];
  for (const seg of segments) {
    const outside = iconOutside(seg.t, effect);
    let v = seg.v0;
    for (const [a, b, depthT] of inside) {
      if (b <= v || a >= seg.v1) continue;
      if (a > v) out.push({ v0: v, v1: a, t: outside });
      const end = Math.min(b, seg.v1);
      out.push({ v0: Math.max(a, v), v1: end, t: applyIconEffect(seg.t, effect, depthT) });
      v = end;
    }
    if (v < seg.v1) out.push({ v0: v, v1: seg.v1, t: outside });
  }
  return out;
}

/**
 * Returns, for a line at pattern-space x, the v ranges that fall inside the icon.
 * Walks the line in small steps through the rotated frame and reads the mask.
 */
function createIconSampler(
  icon: IconParams,
  frameWidth: number,
  frameHeight: number,
  boxWidth: number,
  boxHeight: number,
  angleRad: number,
): (x: number, vStart: number, vEnd: number) => Interval[] {
  const { mask, rect } = icon;
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const step = Math.max(0.5, Math.min(rect.width / mask.width, rect.height / mask.height)) / boxHeight;
  const steps = Math.max(1, Math.round(icon.steps));
  const taper = Math.max(0.02, Math.min(1, icon.taper));
  /** Step index at a point: -1 outside, 0 at the icon edge … steps-1 deepest. */
  const sample = (x: number, v: number): number => {
    const dx = x - boxWidth / 2;
    const dy = v * boxHeight - boxHeight / 2;
    const fx = frameWidth / 2 + dx * c - dy * s;
    const fy = frameHeight / 2 + dx * s + dy * c;
    const mx = Math.floor(((fx - rect.x) / rect.width) * mask.width);
    const my = Math.floor(((fy - rect.y) / rect.height) * mask.height);
    if (mx < 0 || my < 0 || mx >= mask.width || my >= mask.height) return -1;
    const i = my * mask.width + mx;
    if (mask.data[i] !== 1) return -1;
    const depth = mask.depth ? (mask.depth[i] as number) : 1;
    return Math.min(steps - 1, Math.floor(Math.min(1, depth / taper) * steps));
  };
  return (x, vStart, vEnd) => {
    const intervals: [number, number, number][] = [];
    let start = 0;
    let level = -1;
    const close = (end: number) => {
      if (level >= 0) intervals.push([start, end, (level + 1) / steps]);
    };
    for (let v = Math.max(0, vStart); v <= Math.min(1, vEnd); v += step) {
      const next = sample(x, v);
      if (next !== level) {
        close(v - step / 2);
        start = v - step / 2;
        level = next;
      }
    }
    close(Math.min(1, vEnd));
    return intervals;
  };
}

/** Draws the pattern into a 2D context whose origin is the frame's top-left corner. */
export function drawPatternToContext(
  ctx: CanvasRenderingContext2D,
  geometry: PatternGeometry,
  frameWidth: number,
  frameHeight: number,
  color: string,
  background?: string,
): void {
  ctx.save();
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, frameWidth, frameHeight);
  }
  ctx.beginPath();
  ctx.rect(0, 0, frameWidth, frameHeight);
  ctx.clip();
  ctx.translate(frameWidth / 2, frameHeight / 2);
  ctx.rotate((geometry.angle * Math.PI) / 180);
  ctx.translate(-geometry.boxWidth / 2, -geometry.boxHeight / 2);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (const line of geometry.lines) {
    for (const shape of line) {
      if (shape.kind === "rect") {
        if (shape.radius > 0.01) {
          ctx.roundRect(shape.x, shape.y, shape.width, shape.height, shape.radius);
        } else {
          ctx.rect(shape.x, shape.y, shape.width, shape.height);
        }
      } else {
        const p = shape.points;
        ctx.moveTo(p[0] as number, p[1] as number);
        for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i] as number, p[i + 1] as number);
        ctx.closePath();
      }
    }
  }
  ctx.fill("nonzero");
  ctx.restore();
}

const SVG_NS = "http://www.w3.org/2000/svg";

function round(n: number): string {
  return String(Math.round(n * 100) / 100);
}

export type SvgNodeSpec = Readonly<{
  tag: string;
  attrs: Readonly<Record<string, string>>;
  children?: readonly SvgNodeSpec[];
}>;

/**
 * Describes the pattern as SVG nodes with frame origin at (originX, originY).
 * One group per line keeps the export easy to edit in design tools.
 */
export function buildPatternSvgNodes(
  geometry: PatternGeometry,
  originX: number,
  originY: number,
  frameWidth: number,
  frameHeight: number,
  color: string,
  clipId: string,
  background?: string,
): SvgNodeSpec[] {
  const cx = originX + frameWidth / 2;
  const cy = originY + frameHeight / 2;
  const tx = cx - geometry.boxWidth / 2;
  const ty = cy - geometry.boxHeight / 2;

  const lineGroups: SvgNodeSpec[] = geometry.lines.map((line, index) => ({
    tag: "g",
    attrs: { id: `line-${index + 1}` },
    children: line.map((shape): SvgNodeSpec =>
      shape.kind === "rect"
        ? {
            tag: "rect",
            attrs: {
              x: round(shape.x + tx),
              y: round(shape.y + ty),
              width: round(shape.width),
              height: round(shape.height),
              ...(shape.radius > 0.01 ? { rx: round(shape.radius), ry: round(shape.radius) } : {}),
            },
          }
        : {
            tag: "polygon",
            attrs: {
              points: shape.points
                .map((value, i) => round(value + (i % 2 === 0 ? tx : ty)))
                .join(" "),
            },
          },
    ),
  }));

  const backgroundNodes: SvgNodeSpec[] = background
    ? [
        {
          tag: "rect",
          attrs: {
            id: "background",
            x: round(originX),
            y: round(originY),
            width: round(frameWidth),
            height: round(frameHeight),
            fill: background,
          },
        },
      ]
    : [];

  return [
    ...backgroundNodes,
    {
      tag: "defs",
      attrs: {},
      children: [
        {
          tag: "clipPath",
          attrs: { id: clipId },
          children: [
            {
              tag: "rect",
              attrs: {
                x: round(originX),
                y: round(originY),
                width: round(frameWidth),
                height: round(frameHeight),
              },
            },
          ],
        },
      ],
    },
    {
      tag: "g",
      attrs: { id: "gridlines", "clip-path": `url(#${clipId})`, fill: color },
      children: [
        {
          tag: "g",
          attrs: geometry.angle !== 0 ? { transform: `rotate(${round(geometry.angle)} ${round(cx)} ${round(cy)})` } : {},
          children: lineGroups,
        },
      ],
    },
  ];
}

export function appendSvgNodes(parent: Element, nodes: readonly SvgNodeSpec[]): void {
  const doc = parent.ownerDocument;
  for (const node of nodes) {
    const el = doc.createElementNS(SVG_NS, node.tag);
    for (const [key, value] of Object.entries(node.attrs)) el.setAttribute(key, value);
    if (node.children) appendSvgNodes(el, node.children);
    parent.append(el);
  }
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

export function svgNodesToString(nodes: readonly SvgNodeSpec[]): string {
  return nodes
    .map((node) => {
      const attrs = Object.entries(node.attrs)
        .map(([k, v]) => ` ${k}="${escapeAttr(v)}"`)
        .join("");
      const inner = node.children ? svgNodesToString(node.children) : "";
      return `<${node.tag}${attrs}>${inner}</${node.tag}>`;
    })
    .join("");
}

/** Standalone SVG markup, used for preset thumbnails. */
export function renderPatternSvgString(
  params: PatternParams,
  width: number,
  height: number,
  foreground: string,
  background: string,
  clipId: string,
): string {
  const geometry = buildPatternGeometry(params, width, height);
  const body = svgNodesToString(buildPatternSvgNodes(geometry, 0, 0, width, height, foreground, clipId));
  return `<svg xmlns="${SVG_NS}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="${escapeAttr(background)}"/>${body}</svg>`;
}
