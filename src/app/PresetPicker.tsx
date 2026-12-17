import * as React from "react";
import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { ImagePicker } from "@/toolcraft/ui";

import { renderPatternSvgString } from "./pattern-engine";
import { PATTERN_PRESETS, readPatternState, T } from "./pattern-params";

const THUMB_W = 120;
const THUMB_H = 80;

const PRESET_ITEMS = PATTERN_PRESETS.map((preset) => {
  const pattern = readPatternState(preset.values);
  const svg = renderPatternSvgString(
    { ...pattern.params, count: Math.max(8, Math.round(pattern.params.count * 0.6)) },
    THUMB_W,
    THUMB_H,
    pattern.foreground,
    String(preset.values[T.background] ?? "#ffffff"),
    `thumb-${preset.id}`,
  );
  return {
    alt: preset.label,
    src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    value: preset.id,
  };
});

/** Thumbnail grid that applies every value of a preset as one undoable step. */
export function PresetPicker({ dispatch, name, value }: ToolcraftCustomControlRendererProps): React.JSX.Element {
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
      items={PRESET_ITEMS}
      name={name}
      onValueChange={onValueChange}
      value={typeof value === "string" ? value : ""}
    />
  );
}
