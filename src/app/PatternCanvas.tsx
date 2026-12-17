import * as React from "react";
import {
  useToolcraftProductSceneFrame,
  useToolcraftSelector,
} from "@/toolcraft/runtime/react";

import styles from "./PatternCanvas.module.css";
import { buildPatternGeometry, drawPatternToContext } from "./pattern-engine";
import { readIconParams, readPatternState } from "./pattern-params";
import { useIconMask } from "./use-icon-mask";

const MAX_BACKING_SIDE = 8192;

/** Live preview: a retained 2D canvas redrawn at most once per animation frame. */
export function PatternCanvas(): React.JSX.Element {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const frame = useToolcraftProductSceneFrame();
  const zoom = useToolcraftSelector((state) => state.canvas.zoom);
  const renderScale = useToolcraftSelector((state) => {
    const value = state.values["canvas.renderScale"];
    return typeof value === "number" && value > 0 ? value : 1;
  });
  const values = useToolcraftSelector((state) => state.values);
  const iconMask = useIconMask();

  const width = frame.kind === "ready" ? frame.rect.width : 0;
  const height = frame.kind === "ready" ? frame.rect.height : 0;

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width <= 0 || height <= 0) return;
    const handle = requestAnimationFrame(() => {
      const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
      const scale = (zoom / 100) * renderScale * dpr;
      const fit = Math.min(1, MAX_BACKING_SIDE / Math.max(width * scale, height * scale));
      const backingW = Math.max(1, Math.round(width * scale * fit));
      const backingH = Math.max(1, Math.round(height * scale * fit));
      if (canvas.width !== backingW) canvas.width = backingW;
      if (canvas.height !== backingH) canvas.height = backingH;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, backingW, backingH);
      ctx.setTransform(backingW / width, 0, 0, backingH / height, 0, 0);
      const pattern = readPatternState(values);
      const icon = readIconParams(values, iconMask, width, height);
      const geometry = buildPatternGeometry({ ...pattern.params, icon }, width, height);
      drawPatternToContext(ctx, geometry, width, height, pattern.foreground, pattern.background);
    });
    return () => cancelAnimationFrame(handle);
  }, [values, iconMask, width, height, zoom, renderScale]);

  return <canvas ref={canvasRef} className={styles.canvas} aria-label="Gridline pattern preview" />;
}
