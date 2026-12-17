import * as React from "react";
import type { ToolcraftCustomControlRendererProps } from "@/toolcraft/runtime/react";

import styles from "./SwatchPicker.module.css";
import { SWATCH_COLORS } from "./pattern-params";

/** One-click colour swatches; the control's own value is the chosen hex colour. */
export function SwatchPicker({ control, name, setValue, value }: ToolcraftCustomControlRendererProps): React.JSX.Element {
  const current = String(value ?? "").toUpperCase();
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
              onClick={() => setValue(hex)}
            />
          );
        })}
      </div>
    </div>
  );
}
