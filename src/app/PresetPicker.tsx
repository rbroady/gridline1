import * as React from "react";
import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { ImagePicker } from "@/toolcraft/ui";

import { renderPatternSvgString } from "./pattern-engine";
import { PATTERN_PRESETS, readPatternState, T, type ColorMode } from "./pattern-params";

const THUMB_W = 120;
const THUMB_H = 80;

function buildItems(mode: ColorMode) {
  return PATTERN_PRESETS.map((preset) => {
    const pattern = readPatternState({ ...preset.values, [T.colorMode]: mode });
    const svg = renderPatternSvgString(
      { ...pattern.params, count: Math.max(8, Math.round(pattern.params.count * 0.6)) },
      THUMB_W,
      THUMB_H,
      pattern.foreground,
      String(preset.values[T.background] ?? "#ffffff"),
      `thumb-${mode}-${preset.id}`,
      pattern.accent,
    );
    return {
      alt: preset.label,
      src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
      value: preset.id,
    };
  });
}

const ITEMS: Readonly<Record<ColorMode, ReturnType<typeof buildItems>>> = {
  two: buildItems("two"),
  three: buildItems("three"),
};

/** Thumbnail grid that applies every value of a preset as one undoable step. */
export function PresetPicker({ dispatch, name, state, value }: ToolcraftCustomControlRendererProps): React.JSX.Element {
  const mode: ColorMode = state.values[T.colorMode] === "three" ? "three" : "two";
  const onValueChange = React.useCallback(
    (id: string) => {
      const preset = PATTERN_PRESETS.find((item) => item.id === id);
      if (!preset) return;
      dispatch({
        type: "controls.apply",
        label: `Preset: ${preset.label}`,
        values: { ...preset.values, [T.preset]: preset.id },
      });
    },
    [dispatch],
  );

  return (
    <ImagePicker
      items={ITEMS[mode]}
      name={name}
      onValueChange={onValueChange}
      value={typeof value === "string" ? value : ""}
    />
  );
}
