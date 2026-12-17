import { describe, expect, it } from "vitest";

import { appSchema } from "./app-schema";
import { computeIconDepth, fillIconHoles, transformIconMask } from "./icon-mask-ops";
import { buildPatternGeometry, sampleWaveform } from "./pattern-engine";
import { PATTERN_PRESETS, randomPatternValues, readIconParams, readPatternState } from "./pattern-params";

describe("appSchema", () => {
  it("is a vector pattern tool with PNG and SVG export", () => {
    expect(appSchema.canvas.enabled).toBe(true);
    expect(appSchema.canvas.upload).toBe(true);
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

describe("icon carving", () => {
  it("changes line widths only where lines cross the icon", () => {
    const size = 64;
    const data = new Uint8Array(size * size);
    for (let y = 16; y < 48; y += 1) for (let x = 16; x < 48; x += 1) data[y * size + x] = 1;
    const mask = { width: size, height: size, data };
    for (const transition of ["stepped", "smooth"]) {
      const values = { ...PATTERN_PRESETS[0]!.values, "rhythm.transition": transition };
      const { params } = readPatternState(values);
      const plain = buildPatternGeometry(params, 800, 800);
      const icon = readIconParams({ ...values, "icon.size": 50, "icon.effect": "invert" }, mask, 800, 800);
      const carved = buildPatternGeometry({ ...params, icon }, 800, 800);
      const middle = Math.floor(plain.lines.length / 2);
      expect(JSON.stringify(carved.lines[middle])).not.toEqual(JSON.stringify(plain.lines[middle]));
      expect(JSON.stringify(carved.lines[0])).toEqual(JSON.stringify(plain.lines[0]));
    }
  });
});

describe("icon mask prep", () => {
  it("fills a ring into a disc and leaves the outside empty", () => {
    const size = 21;
    const data = new Uint8Array(size * size);
    for (let y = 0; y < size; y += 1)
      for (let x = 0; x < size; x += 1) {
        const r = Math.hypot(x - 10, y - 10);
        if (r > 6 && r < 8) data[y * size + x] = 1;
      }
    const filled = fillIconHoles({ width: size, height: size, data });
    expect(filled.data[10 * size + 10]).toBe(1);
    expect(filled.data[0]).toBe(0);
  });

  it("rotates 90 degrees", () => {
    const data = new Uint8Array([1, 0, 0, 0, 0, 0]); // 3x2, top-left set
    const turned = transformIconMask({ width: 3, height: 2, data }, { rotationDeg: 90 });
    expect([turned.width, turned.height]).toEqual([2, 3]);
    expect(turned.data[1]).toBe(1); // top-right after a clockwise turn
  });
});

describe("stepped icon depth", () => {
  it("draws lines thickest at the icon's center and thinner toward its edges", () => {
    const size = 101;
    const data = new Uint8Array(size * size);
    for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) if (Math.hypot(x - 50, y - 50) < 45) data[y * size + x] = 1;
    const mask = computeIconDepth({ width: size, height: size, data });
    const values = { ...PATTERN_PRESETS[0]!.values, "icon.effect": "solid", "icon.size": 100, "icon.steps": 4, "lines.count": 60 };
    const { params } = readPatternState(values);
    const icon = readIconParams(values, mask, 800, 800)!;
    const geometry = buildPatternGeometry({ ...params, icon }, 800, 800);
    const middle = geometry.lines[30]!.filter((s) => s.kind === "rect") as { width: number; y: number }[];
    const widths = [...new Set(middle.map((r) => Math.round(r.width * 100)))];
    expect(widths.length).toBeGreaterThanOrEqual(4); // outside + several inside steps
    const rects = middle as { width: number; y: number; height: number }[];
    const widest = rects.reduce((a, b) => (b.width > a.width ? b : a));
    expect(widest.y).toBeLessThan(400);
    expect(widest.y + widest.height).toBeGreaterThan(400); // thickest piece sits at the icon's center
    const edge = rects.find((r) => r.y > 30 && r.width < widest.width && r.width > rects[0]!.width);
    expect(edge).toBeDefined(); // a thinner step exists between outside and center
  });
});
