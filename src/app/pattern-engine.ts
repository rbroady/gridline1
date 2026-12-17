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
/** Where the third colour goes. */
export type AccentMode = "split" | "ribbon" | "bands" | "peaks" | "lines";
export type AccentParams = Readonly<{ mode: AccentMode; position: number }>;
/** 0 = line colour, 1 = accent colour. */
export type Tone = 0 | 1;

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
  /** Third-colour placement; null for two-colour patterns. */
  accent?: AccentParams | null;
}>;

/** Rounded rectangle in pattern space. */
export type PatternRect = Readonly<{
  kind: "rect";
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  tone: Tone;
}>;

/** Closed polygon in pattern space (smooth tapered lines). */
export type PatternPolygon = Readonly<{
  kind: "polygon";
  points: readonly number[];
  tone: Tone;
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

/** Overlap (pattern px) where two tones meet, so no hairline of background shows. */
const TONE_SEAM = 0.5;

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
  const accent = params.accent ?? null;
  const splitQ = levels / 2 + (accent?.position ?? 0);

  // Extend lines past the box so line ends never show at the frame edge.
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

  /** Which colour a piece of line takes, from its band index q and thickness level t. */
  const toneAt = (line: LineFrame, q: number, t: number): Tone => {
    if (!accent) return 0;
    switch (accent.mode) {
      case "split":
        return q >= splitQ ? 1 : 0;
      case "ribbon":
        return q >= splitQ - 0.5 && q < splitQ + 0.5 ? 1 : 0;
      case "bands":
        return (((Math.floor(q - (accent.position ?? 0)) % 2) + 2) % 2) as Tone;
      case "peaks":
        return t > 0.5 + EPSILON ? 1 : 0;
      case "lines":
        return line.odd ? 1 : 0;
      default:
        return 0;
    }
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

  for (let i = 0; i < count; i += 1) {
    const a = warp(i / count, skew);
    const b = warp((i + 1) / count, skew);
    const line: LineFrame = {
      center: ((a + b) / 2) * boxWidth,
      pitch: (b - a) * boxWidth,
      u: (a + b) / 2,
      odd: i % 2 === 1,
    };

    if (stepped || rows > 0) {
      const segments: Segment[] = [];
      if (rows > 0) {
        const first = Math.floor(vStart * rows);
        const last = Math.ceil(vEnd * rows);
        for (let r = first; r < last; r += 1) {
          const v0 = Math.max(vStart, r / rows);
          const v1 = Math.min(vEnd, (r + 1) / rows);
          const q = bandIndex(line, clamp((r + 0.5) / rows, 0, 1));
          const t = levelFromIndex(stepped ? Math.floor(q) : q - 0.5, levels, params.rhythm);
          segments.push({ v0, v1, t, tone: toneAt(line, stepped ? Math.floor(q) + 0.5 : q, t) });
        }
      } else {
        // q(v) = v * bands + c, so integer crossings are evenly spaced in v.
        const c = bandIndex(line, 0);
        let v = vStart;
        for (let k = Math.floor(vStart * bands + c); k < vEnd * bands + c; k += 1) {
          const next = Math.min(vEnd, (k + 1 - c) / bands);
          if (next > v + EPSILON) {
            const t = levelFromIndex(k, levels, params.rhythm);
            segments.push({ v0: v, v1: next, t, tone: toneAt(line, k + 0.5, t) });
          }
          v = next;
        }
      }
      lines.push(segmentsToRects(segments, line, edgeFor, boxHeight, radiusFactor));
    } else {
      lines.push(smoothPolygons(line, vStart, vEnd, bands, bandIndex, levels, params.rhythm, edgeFor, boxHeight, accent, splitQ, toneAt));
    }
  }

  return { boxWidth, boxHeight, angle: params.angle, lines };
}

type Segment = { v0: number; v1: number; t: number; tone: Tone };

function segmentsToRects(
  segments: readonly Segment[],
  line: LineFrame,
  edgeFor: (line: LineFrame, t: number) => Edge,
  boxHeight: number,
  radiusFactor: number,
): PatternRect[] {
  // Merge neighbours with identical edges and tone so corners only change where the line does.
  const merged: { v0: number; v1: number; edge: Edge; tone: Tone }[] = [];
  for (const segment of segments) {
    const edge = edgeFor(line, segment.t);
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.tone === segment.tone &&
      Math.abs(prev.edge.left - edge.left) < 1e-4 &&
      Math.abs(prev.edge.right - edge.right) < 1e-4
    ) {
      prev.v1 = segment.v1;
    } else {
      merged.push({ v0: segment.v0, v1: segment.v1, edge, tone: segment.tone });
    }
  }

  const rects: PatternRect[] = [];
  merged.forEach((piece, index) => {
    const next = merged[index + 1];
    const seam = next && next.tone !== piece.tone ? TONE_SEAM : 0;
    const width = piece.edge.right - piece.edge.left;
    const height = (piece.v1 - piece.v0) * boxHeight + seam;
    if (width <= 0.01 || height <= 0.01) return;
    rects.push({
      kind: "rect",
      x: piece.edge.left,
      y: piece.v0 * boxHeight,
      width,
      height,
      radius: radiusFactor * Math.min(width / 2, height / 2),
      tone: piece.tone,
    });
  });
  return rects;
}

function smoothPolygons(
  line: LineFrame,
  vStart: number,
  vEnd: number,
  bands: number,
  bandIndex: (line: LineFrame, v: number) => number,
  levels: number,
  rhythm: BandRhythm,
  edgeFor: (line: LineFrame, t: number) => Edge,
  boxHeight: number,
  accent: AccentParams | null,
  splitQ: number,
  toneAt: (line: LineFrame, q: number, t: number) => Tone,
): PatternPolygon[] {
  // Thickness is piecewise linear in v with breakpoints where q - 0.5 is an integer.
  const q0 = bandIndex(line, 0);
  const qAt = (v: number) => v * bands + q0;
  const tAt = (v: number) => levelFromIndex(qAt(v) - 0.5, levels, rhythm);
  const vOfQ = (q: number) => (q - q0) / bands;
  const inside = (v: number) => v > vStart + EPSILON && v < vEnd - EPSILON;

  const cuts = new Set<number>([vStart, vEnd]);
  for (let k = Math.ceil(qAt(vStart) - 0.5); k <= Math.floor(qAt(vEnd) - 0.5); k += 1) {
    const v = vOfQ(k + 0.5);
    if (inside(v)) cuts.add(v);
  }
  // Points where the colour changes.
  if (accent?.mode === "split") {
    const v = vOfQ(splitQ);
    if (inside(v)) cuts.add(v);
  } else if (accent?.mode === "ribbon") {
    for (const q of [splitQ - 0.5, splitQ + 0.5]) {
      const v = vOfQ(q);
      if (inside(v)) cuts.add(v);
    }
  } else if (accent?.mode === "bands") {
    const pos = accent.position ?? 0;
    for (let k = Math.ceil(qAt(vStart) - pos); k <= Math.floor(qAt(vEnd) - pos); k += 1) {
      const v = vOfQ(k + pos);
      if (inside(v)) cuts.add(v);
    }
  }
  let breakpoints = [...cuts].sort((x, y) => x - y);
  if (accent?.mode === "peaks") {
    const extra: number[] = [];
    for (let i = 0; i < breakpoints.length - 1; i += 1) {
      const va = breakpoints[i] as number;
      const vb = breakpoints[i + 1] as number;
      const ta = tAt(va) - 0.5;
      const tb = tAt(vb) - 0.5;
      if (ta * tb < 0) extra.push(va + ((vb - va) * ta) / (ta - tb));
    }
    breakpoints = [...breakpoints, ...extra].sort((x, y) => x - y);
  }

  // Group intervals by tone; each run becomes one polygon.
  const polygons: PatternPolygon[] = [];
  let runStart = 0;
  const toneOf = (i: number): Tone => {
    const vm = ((breakpoints[i] as number) + (breakpoints[i + 1] as number)) / 2;
    return toneAt(line, qAt(vm), tAt(vm));
  };
  for (let i = 0; i < breakpoints.length - 1; i += 1) {
    const tone = toneOf(i);
    const last = i === breakpoints.length - 2;
    if (last || toneOf(i + 1) !== tone) {
      const vs = breakpoints.slice(runStart, i + 2);
      if (!last) {
        // Tuck a sliver under the next run to hide anti-aliasing seams.
        const vSeam = (vs[vs.length - 1] as number) + TONE_SEAM / boxHeight;
        vs.push(vSeam);
      }
      const left: number[] = [];
      const right: number[] = [];
      for (const v of vs) {
        const edge = edgeFor(line, tAt(v));
        const y = v * boxHeight;
        left.push(edge.left, y);
        right.push(edge.right, y);
      }
      const points = [...left];
      for (let j = right.length - 2; j >= 0; j -= 2) {
        points.push(right[j] as number, right[j + 1] as number);
      }
      polygons.push({ kind: "polygon", points, tone });
      runStart = i + 1;
    }
  }
  return polygons;
}

/** Draws the pattern into a 2D context whose origin is the frame's top-left corner. */
export function drawPatternToContext(
  ctx: CanvasRenderingContext2D,
  geometry: PatternGeometry,
  frameWidth: number,
  frameHeight: number,
  color: string,
  accentColor: string = color,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, frameWidth, frameHeight);
  ctx.clip();
  ctx.translate(frameWidth / 2, frameHeight / 2);
  ctx.rotate((geometry.angle * Math.PI) / 180);
  ctx.translate(-geometry.boxWidth / 2, -geometry.boxHeight / 2);
  const tones: readonly [Tone, string][] = [[0, color], [1, accentColor]];
  for (const [tone, fill] of tones) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    let any = false;
    for (const line of geometry.lines) {
      for (const shape of line) {
        if (shape.tone !== tone) continue;
        any = true;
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
    if (any) ctx.fill("nonzero");
  }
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
  accentColor: string = color,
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
              ...(shape.tone === 1 ? { fill: accentColor } : {}),
            },
          }
        : {
            tag: "polygon",
            attrs: {
              points: shape.points
                .map((value, i) => round(value + (i % 2 === 0 ? tx : ty)))
                .join(" "),
              ...(shape.tone === 1 ? { fill: accentColor } : {}),
            },
          },
    ),
  }));

  return [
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
  accent: string = foreground,
): string {
  const geometry = buildPatternGeometry(params, width, height);
  const body = svgNodesToString(buildPatternSvgNodes(geometry, 0, 0, width, height, foreground, clipId, accent));
  return `<svg xmlns="${SVG_NS}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="${escapeAttr(background)}"/>${body}</svg>`;
}
