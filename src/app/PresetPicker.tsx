import * as React from "react";
import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";
import { ImagePicker } from "@/toolcraft/ui";

import { renderPatternSvgString } from "./pattern-engine";
import { PATTERN_PRESETS, readPatternState, T } from "./pattern-params";

const THUMB_W = 120;
const THUMB_H = 80;

function buildItems(foreground: string, background: string) {
  return PATTERN_PRESETS.map((preset) => {
    const { params } = readPatternState(preset.values);
    const svg = renderPatternSvgString(
      { ...params, count: Math.max(8, Math.round(params.count * 0.6)) },
      THUMB_W,
      THUMB_H,
      foreground,
      background,
      `thumb-${preset.id}`,
    );
    return {
      alt: preset.label,
      src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
      value: preset.id,
    };
  });
}

/** Thumbnail grid that applies a preset's pattern (never its colours) as one undoable step. */
export function PresetPicker({ dispatch, name, state, value }: ToolcraftCustomControlRendererProps): React.JSX.Element {
  const { foreground, background } = readPatternState(state.values);
  const items = React.useMemo(() => buildItems(foreground, background), [foreground, background]);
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

  return <ImagePicker items={items} name={name} onValueChange={onValueChange} value={typeof value === "string" ? value : ""} />;
}
