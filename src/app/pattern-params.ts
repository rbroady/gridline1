import type {
  BandRhythm,
  LineAnchor,
  PatternParams,
  Transition,
  Waveform,
} from "./pattern-engine";

/** State targets used by the schema, renderer and presets. */
export const T = {
  preset: "pattern.preset",
  actions: "pattern.actions",
  count: "lines.count",
  thickness: "lines.thickness",
  spacing: "lines.spacing",
  angle: "lines.angle",
  anchor: "lines.anchor",
  waveform: "wave.shape",
  amplitude: "wave.amplitude",
  frequency: "wave.frequency",
  phase: "wave.phase",
  transition: "rhythm.transition",
  bands: "rhythm.bands",
  levels: "rhythm.levels",
  rhythm: "rhythm.mode",
  rows: "rhythm.rows",
  stagger: "rhythm.stagger",
  shift: "rhythm.shift",
  lineSwatch: "swatches.lines",
  backgroundSwatch: "swatches.background",
  foreground: "appearance.foreground",
  background: "appearance.background",
  includeBackground: "export.includeBackground",
} as const;

/** Brand colours offered as one-click swatches for lines and background. */
export const SWATCH_COLORS: readonly string[] = [
  "#20174E",
  "#21201F",
  "#25C4E7",
  "#2D2B2A",
  "#DBD8D1",
  "#E94388",
  "#E9E6E0",
  "#F8F8F8",
];

/** Which colour each swatch row sets. */
export const SWATCH_TARGETS: Readonly<Record<string, string>> = {
  "swatches.lines": "appearance.foreground",
  "swatches.background": "appearance.background",
};

const WAVEFORMS: readonly Waveform[] = ["sine", "triangle", "square", "sawtooth", "arc", "diagonal", "stairs"];
const RHYTHMS: readonly BandRhythm[] = ["ramp", "cycle", "mirror"];
const TRANSITIONS: readonly Transition[] = ["stepped", "smooth"];
const ANCHORS: readonly LineAnchor[] = ["center", "start", "end"];

function num(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function pick<V extends string>(value: unknown, options: readonly V[], fallback: V): V {
  return typeof value === "string" && (options as readonly string[]).includes(value) ? (value as V) : fallback;
}

function range(value: unknown, fallback: { lower: number; upper: number }) {
  if (Array.isArray(value) && value.length >= 2) {
    return { lower: num(value[0], fallback.lower), upper: num(value[1], fallback.upper) };
  }
  if (value && typeof value === "object" && "lower" in value && "upper" in value) {
    const v = value as { lower: unknown; upper: unknown };
    return { lower: num(v.lower, fallback.lower), upper: num(v.upper, fallback.upper) };
  }
  return fallback;
}

export type PatternState = Readonly<{
  params: PatternParams;
  foreground: string;
}>;

export function readPatternState(values: Readonly<Record<string, unknown>>): PatternState {
  const thickness = range(values[T.thickness], { lower: 20, upper: 80 });
  return {
    params: {
      count: num(values[T.count], 48),
      thin: thickness.lower,
      thick: thickness.upper,
      spacing: num(values[T.spacing], 0),
      angle: num(values[T.angle], 0),
      radius: 0,
      anchor: pick(values[T.anchor], ANCHORS, "center"),
      waveform: pick(values[T.waveform], WAVEFORMS, "arc"),
      amplitude: num(values[T.amplitude], 50),
      frequency: num(values[T.frequency], 1),
      phase: num(values[T.phase], 0),
      transition: pick(values[T.transition], TRANSITIONS, "stepped"),
      bands: num(values[T.bands], 3),
      levels: num(values[T.levels], 3),
      rhythm: pick(values[T.rhythm], RHYTHMS, "ramp"),
      rows: num(values[T.rows], 0),
      stagger: num(values[T.stagger], 0),
      shift: num(values[T.shift], 0),
    },
    foreground: typeof values[T.foreground] === "string" ? (values[T.foreground] as string) : "#2433E8",
  };
}

export type PresetValues = Readonly<Record<string, unknown>>;

export type PatternPreset = Readonly<{
  id: string;
  label: string;
  values: PresetValues;
}>;

type PresetSpec = Omit<PatternParams, "thin" | "thick"> & {
  thickness: [number, number];
  fg: string;
  bg: string;
};

function presetValues(spec: PresetSpec): PresetValues {
  return {
    [T.count]: spec.count,
    [T.thickness]: [spec.thickness[0], spec.thickness[1]],
    [T.spacing]: spec.spacing,
    [T.angle]: spec.angle,
    [T.anchor]: spec.anchor,
    [T.waveform]: spec.waveform,
    [T.amplitude]: spec.amplitude,
    [T.frequency]: spec.frequency,
    [T.phase]: spec.phase,
    [T.transition]: spec.transition,
    [T.bands]: spec.bands,
    [T.levels]: spec.levels,
    [T.rhythm]: spec.rhythm,
    [T.rows]: spec.rows,
    [T.stagger]: spec.stagger,
    [T.shift]: spec.shift,
    [T.foreground]: spec.fg,
    [T.background]: spec.bg,
  };
}

const BASE: PresetSpec = {
  count: 48,
  thickness: [20, 80],
  spacing: 0,
  angle: 0,
  radius: 0,
  anchor: "center",
  waveform: "arc",
  amplitude: 50,
  frequency: 1,
  phase: 0,
  transition: "stepped",
  bands: 3,
  levels: 3,
  rhythm: "ramp",
  rows: 0,
  stagger: 0,
  shift: 0,
  fg: "#D8127A",
  bg: "#2E1A5C",
};

/** Shared look for every preset: magenta lines on deep violet. Corners are always sharp. */
const PRESET_STYLE = { fg: "#D8127A", bg: "#2E1A5C", radius: 0 } as const;

function preset(
  id: string,
  label: string,
  spec: Partial<Omit<PresetSpec, keyof typeof PRESET_STYLE>>,
): PatternPreset {
  return { id, label, values: presetValues({ ...BASE, ...spec, ...PRESET_STYLE }) };
}

export const PATTERN_PRESETS: readonly PatternPreset[] = [
  preset("arch", "Arch", {
    count: 44, thickness: [45, 78], waveform: "arc", amplitude: 70, frequency: 1, phase: 0,
    bands: 4.2, levels: 3,
  }),
  preset("crest", "Crest", {
    count: 56, thickness: [12, 88], waveform: "arc", amplitude: 70, frequency: 0.6, phase: 284,
    bands: 3, levels: 3,
  }),
  preset("eclipse", "Eclipse", {
    count: 60, thickness: [30, 72], waveform: "arc", amplitude: -80, frequency: 0.9, phase: 0,
    bands: 3.2, levels: 3,
  }),
  preset("velocity", "Velocity", {
    count: 30, thickness: [28, 82], angle: 14, waveform: "diagonal", amplitude: 160, frequency: 1,
    bands: 4, levels: 2, rhythm: "mirror", rows: 9,
  }),
  preset("shear", "Shear", {
    count: 64, thickness: [30, 70], spacing: 45, waveform: "diagonal", amplitude: 60, frequency: 1,
    bands: 5, levels: 4, rhythm: "cycle", rows: 5, shift: 55,
  }),
  preset("slipstream", "Slipstream", {
    count: 34, thickness: [10, 95], angle: 90, waveform: "diagonal", amplitude: 90, frequency: 1,
    bands: 7, levels: 5, rhythm: "mirror", stagger: 50,
  }),
  preset("ripple", "Ripple", {
    count: 72, thickness: [10, 90], waveform: "sine", amplitude: 30, frequency: 2, transition: "smooth",
    bands: 2.5, levels: 2, rhythm: "mirror",
  }),
  preset("interlace", "Interlace", {
    count: 40, thickness: [18, 88], angle: 45, waveform: "triangle", amplitude: 40, frequency: 2,
    bands: 6, levels: 4, rhythm: "mirror", stagger: 50,
  }),
  preset("staircase", "Staircase", {
    count: 50, thickness: [20, 80], waveform: "stairs", amplitude: 70, frequency: 1.5,
    bands: 4, levels: 4, rhythm: "ramp", rows: 12,
  }),
  preset("pulse", "Pulse", {
    count: 36, thickness: [12, 92], angle: 90, waveform: "square", amplitude: 50, frequency: 3,
    bands: 3, levels: 3, rhythm: "mirror", shift: 30,
  }),
];

export const DEFAULT_PRESET = PATTERN_PRESETS[0] as PatternPreset;

/** Curated colour pairs used by Randomize. */
const PALETTES: readonly (readonly [string, string])[] = [
  ["#2433E8", "#86E3C3"],
  ["#6E3A36", "#F6E9DA"],
  ["#A9B4F5", "#2534EF"],
  ["#E8423A", "#232020"],
  ["#B86A5C", "#141A33"],
  ["#D8127A", "#2E1A5C"],
  ["#111111", "#F3EFE6"],
  ["#F2C230", "#1D1D1F"],
  ["#0E6B4F", "#E9F0D8"],
  ["#FF5A1F", "#10213F"],
  ["#FFFFFF", "#0A0A0A"],
  ["#1B4DFF", "#FFD23F"],
];

export function randomPatternValues(random: () => number = Math.random): PresetValues {
  const r = (lo: number, hi: number, step = 1) => Math.round((lo + random() * (hi - lo)) / step) * step;
  const choose = <V>(items: readonly V[]): V => items[Math.floor(random() * items.length)] as V;
  const thin = r(5, 45);
  const palette = choose(PALETTES);
  const flip = random() < 0.5;
  return presetValues({
    count: r(18, 90),
    thickness: [thin, r(Math.max(thin + 20, 55), 98)],
    spacing: random() < 0.6 ? 0 : r(-60, 60, 5),
    angle: choose([0, 0, 0, 90, 90, 12, -12, 45, -30]),
    radius: 0,
    anchor: choose(["center", "center", "start", "end"] as const),
    waveform: choose(WAVEFORMS),
    amplitude: r(-100, 120, 5),
    frequency: r(0.5, 3, 0.05),
    phase: r(0, 360, 5),
    transition: random() < 0.8 ? "stepped" : "smooth",
    bands: r(1.5, 8, 0.1),
    levels: r(2, 5),
    rhythm: choose(RHYTHMS),
    rows: random() < 0.6 ? 0 : r(3, 16),
    stagger: random() < 0.65 ? 0 : choose([25, 50, 50]),
    shift: random() < 0.6 ? 0 : r(-80, 80, 5),
    fg: flip ? palette[1] : palette[0],
    bg: flip ? palette[0] : palette[1],
  });
}
