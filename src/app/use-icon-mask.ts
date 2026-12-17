import * as React from "react";
import {
  useToolcraftMediaPresentationUrls,
  useToolcraftSelector,
} from "@/toolcraft/runtime/react";

import { iconMaskCache, rasterizeIcon } from "./icon-mask";
import { prepareIconMask, type IconTransform } from "./icon-mask-ops";
import { T } from "./pattern-params";
import type { IconMask } from "./pattern-engine";

type MediaAsset = ReturnType<typeof readAssets>[number];
function readAssets(state: { readonly mediaAssets: readonly unknown[] }) {
  return state.mediaAssets as readonly {
    id: string;
    assetKind: string;
    lifecycle?: string;
    transform?: IconTransform;
  }[];
}

const NO_ASSETS: readonly never[] = [];

/** The most recently dropped image is the icon. */
export function findIconAsset(state: { readonly mediaAssets: readonly unknown[] }): MediaAsset | null {
  const assets = readAssets(state);
  for (let i = assets.length - 1; i >= 0; i -= 1) {
    const asset = assets[i];
    if (asset && asset.assetKind === "image" && asset.lifecycle !== "unavailable") {
      return asset;
    }
  }
  return null;
}

const preparedCache = new Map<string, IconMask>();

type Prep = Readonly<{ fill: boolean; weight: number }>;

function readPrep(values: Readonly<Record<string, unknown>>): Prep {
  const weight = values[T.iconWeight];
  return {
    fill: values[T.iconFill] !== false,
    weight: typeof weight === "number" && Number.isFinite(weight) ? Math.max(0, weight) : 0,
  };
}

function prepared(id: string, raw: IconMask, transform: IconTransform | undefined, prep: Prep): IconMask {
  const key = [id, transform?.rotationDeg ?? 0, transform?.flipHorizontal ? 1 : 0, transform?.flipVertical ? 1 : 0, prep.fill ? 1 : 0, prep.weight].join("|");
  let mask = preparedCache.get(key);
  if (!mask) {
    // Weight is in % of the icon's longest side.
    const radius = (prep.weight / 100) * Math.max(raw.width, raw.height);
    mask = prepareIconMask(raw, transform, prep.fill, radius);
    if (preparedCache.size > 16) preparedCache.clear();
    preparedCache.set(key, mask);
  }
  return mask;
}

/** Icon mask for exports, read straight from state (the preview has already loaded it). */
export function iconMaskFromState(state: {
  readonly mediaAssets: readonly unknown[];
  readonly values: Readonly<Record<string, unknown>>;
}): IconMask | null {
  const asset = findIconAsset(state);
  const raw = asset ? iconMaskCache.get(asset.id) : undefined;
  if (!asset || !raw) return null;
  return prepared(asset.id, raw, asset.transform, readPrep(state.values));
}

/** Loads the current icon once per dropped file and returns the mask ready to draw. */
export function useIconMask(): IconMask | null {
  const fill = useToolcraftSelector((state) => state.values[T.iconFill] !== false);
  const weight = useToolcraftSelector((state) => readPrep(state.values).weight);
  const raw = useRawIconMask();
  const asset = useToolcraftSelector((state) => findIconAsset(state));
  return React.useMemo(
    () => (asset && raw ? prepared(asset.id, raw, asset.transform, { fill, weight }) : null),
    [asset, raw, fill, weight],
  );
}

function useRawIconMask(): IconMask | null {
  const asset = useToolcraftSelector((state) => findIconAsset(state));
  const fullAsset = useToolcraftSelector((state) => state.mediaAssets.find((item) => item.id === asset?.id) ?? null);
  const assets = React.useMemo(() => (fullAsset ? [fullAsset] : NO_ASSETS), [fullAsset]);
  const urls = useToolcraftMediaPresentationUrls(assets);
  const url = asset ? urls.get(asset.id) : undefined;
  const [mask, setMask] = React.useState<IconMask | null>(() =>
    asset ? (iconMaskCache.get(asset.id) ?? null) : null,
  );

  React.useEffect(() => {
    if (!asset) {
      setMask(null);
      return;
    }
    const cached = iconMaskCache.get(asset.id);
    if (cached) {
      setMask(cached);
      return;
    }
    if (!url) return;
    let cancelled = false;
    rasterizeIcon(url)
      .then((next) => {
        iconMaskCache.set(asset.id, next);
        if (!cancelled) setMask(next);
      })
      .catch(() => {
        if (!cancelled) setMask(null);
      });
    return () => {
      cancelled = true;
    };
  }, [asset, url]);

  return mask;
}
