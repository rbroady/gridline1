import { composeToolcraftApp } from "@/toolcraft/runtime/react";

import { appSchema, PRESET_PICKER, SWATCH_PICKER } from "./app-schema";
import { PatternCanvas } from "./PatternCanvas";
import { PresetPicker } from "./PresetPicker";
import { SwatchPicker } from "./SwatchPicker";
import {
  appendSvgNodes,
  buildPatternGeometry,
  buildPatternSvgNodes,
  drawPatternToContext,
} from "./pattern-engine";
import { randomPatternValues, readIconParams, readPatternState, T } from "./pattern-params";
import { iconMaskFromState } from "./use-icon-mask";

export const appComposition = composeToolcraftApp(appSchema, {
  actions: {
    onPanelAction: ({ action, dispatch }) => {
      if (action.value !== "randomize") return;
      dispatch({
        type: "controls.apply",
        label: "Randomize",
        values: { ...randomPatternValues(), [T.preset]: "" },
      });
    },
  },
  controls: {
    renderers: {
      [PRESET_PICKER]: (props) => <PresetPicker {...props} />,
      [SWATCH_PICKER]: (props) => <SwatchPicker {...props} />,
    },
  },
  scene: {
    canvasContent: <PatternCanvas />,
    renderDefaultCanvasMedia: false,
    sceneBoundsProvider: ({ state }) => {
      const { width, height } = state.canvas.size;
      return [{ x: -width / 2, y: -height / 2, width, height }];
    },
    rasterFrameRenderer: {
      baseFileName: "gridline",
      renderFrame: ({ context, frame, state }) => {
        const pattern = readPatternState(state.values);
        const icon = readIconParams(state.values, iconMaskFromState(state), frame.width, frame.height);
        const geometry = buildPatternGeometry({ ...pattern.params, icon }, frame.width, frame.height);
        context.save();
        context.translate(frame.x, frame.y);
        drawPatternToContext(context, geometry, frame.width, frame.height, pattern.foreground, pattern.background);
        context.restore();
      },
    },
    vectorFrameRenderer: {
      baseFileName: "gridline",
      renderFrame: ({ container, frame, state }) => {
        const pattern = readPatternState(state.values);
        const icon = readIconParams(state.values, iconMaskFromState(state), frame.width, frame.height);
        const geometry = buildPatternGeometry({ ...pattern.params, icon }, frame.width, frame.height);
        appendSvgNodes(
          container,
          buildPatternSvgNodes(
            geometry,
            frame.x,
            frame.y,
            frame.width,
            frame.height,
            pattern.foreground,
            "gridline-clip",
            pattern.background,
          ),
        );
      },
    },
  },
});
