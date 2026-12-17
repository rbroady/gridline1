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

describe("colours", () => {
  it("presets and randomize never change the colours", () => {
    for (const values of [...PATTERN_PRESETS.map((p) => p.values), randomPatternValues()]) {
      expect(values).not.toHaveProperty("appearance.foreground");
      expect(values).not.toHaveProperty("appearance.background");
    }
  });
});
