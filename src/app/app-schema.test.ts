import { describe, expect, it } from "vitest";

import { appSchema } from "./app-schema";
import { buildPatternGeometry, sampleWaveform } from "./pattern-engine";
import { PATTERN_PRESETS, randomPatternValues, readPatternState } from "./pattern-params";

describe("appSchema", () => {
  it("is a vector pattern tool with PNG and SVG export", () => {
    expect(appSchema.canvas.enabled).toBe(true);
    expect(appSchema.canvas.upload).toBe(false);
    expect(appSchema.canvas.sizing).toEqual({ mode: "editable-output" });
  });
});

describe("pattern engine", () => {
  it("keeps waveforms within range", () => {
    for (const w of ["sine", "triangle", "square", "sawtooth", "arc", "stairs"] as const) {
      for (let x = -2; x <= 2; x += 0.05) {
        const y = sampleWaveform(w, x);
        expect(y).toBeGreaterThanOrEqual(-1.0001);
        expect(y).toBeLessThanOrEqual(1.0001);
      }
    }
  });

  it("builds finite geometry for every preset and random patterns", () => {
    const all = [...PATTERN_PRESETS.map((p) => p.values), randomPatternValues(), randomPatternValues()];
    for (const values of all) {
      const { params } = readPatternState(values);
      const geometry = buildPatternGeometry(params, 1600, 1000);
      expect(geometry.lines).toHaveLength(Math.round(params.count));
      for (const line of geometry.lines) {
        for (const shape of line) {
          const nums = shape.kind === "rect" ? [shape.x, shape.y, shape.width, shape.height, shape.radius] : shape.points;
          for (const n of nums) expect(Number.isFinite(n)).toBe(true);
        }
      }
    }
  });
});

describe("three color mode", () => {
  it("uses only the line colour in two-color mode and both tones in three-color mode", () => {
    for (const preset of PATTERN_PRESETS) {
      const two = buildPatternGeometry(readPatternState(preset.values).params, 1600, 1000);
      expect(two.lines.flat().every((shape) => shape.tone === 0)).toBe(true);
      const three = buildPatternGeometry(
        readPatternState({ ...preset.values, "palette.mode": "three" }).params,
        1600,
        1000,
      );
      const tones = new Set(three.lines.flat().map((shape) => shape.tone));
      expect(tones.has(1)).toBe(true);
    }
  });

  it("covers every accent placement in smooth and stepped transitions", () => {
    for (const placement of ["split", "ribbon", "bands", "peaks", "lines"]) {
      for (const transition of ["smooth", "stepped"]) {
        const { params } = readPatternState({
          ...PATTERN_PRESETS[0]!.values,
          "palette.mode": "three",
          "accent.placement": placement,
          "rhythm.transition": transition,
        });
        const shapes = buildPatternGeometry(params, 800, 600).lines.flat();
        expect(shapes.some((shape) => shape.tone === 1)).toBe(true);
      }
    }
  });
});
