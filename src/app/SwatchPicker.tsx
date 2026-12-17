import * as React from "react";
import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";

import styles from "./SwatchPicker.module.css";
import { SWATCH_COLORS, SWATCH_TARGETS } from "./pattern-params";

/** One-click colour swatches that set the linked colour control as one undoable step. */
export function SwatchPicker({ control, dispatch, name, state }: ToolcraftCustomControlRendererProps): React.JSX.Element {
  const colorTarget = SWATCH_TARGETS[control.target] ?? control.target;
  const current = String(state.values[colorTarget] ?? "").toUpperCase();
  const label = typeof control.label === "string" ? control.label : name;

  return (
    <div className={styles.group}>
      <span className={styles.caption}>{label}</span>
      <div className={styles.row} role="group" aria-label={label}>
      {SWATCH_COLORS.map((hex) => {
        const selected = current === hex;
        return (
          <button
            key={hex}
            type="button"
            title={hex}
            aria-label={`${label} ${hex}`}
            aria-pressed={selected}
            className={selected ? `${styles.swatch} ${styles.selected}` : styles.swatch}
            style={{ backgroundColor: hex }}
            onClick={() =>
              dispatch({
                type: "controls.apply",
                label: `${label}: ${hex}`,
                values: { [colorTarget]: hex, [control.target]: hex },
              })
            }
          />
        );
      })}
      </div>
    </div>
  );
}
