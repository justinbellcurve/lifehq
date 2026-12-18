"use client";

import { useState } from "react";
import { displayImage } from "@/lib/newsModel";
import { SceneTile } from "./NewsScene";

/** Card: 64px on phones, 72px from sm up. Panel: 64px. --k scales the scene crop to the box (size / 100px). */
const SIZES = { card: "size-16 [--k:0.64] @sm:size-[72px] @sm:[--k:0.72]", panel: "size-16 [--k:0.64]" };

/**
 * A headline's picture: the feed's own image, hotlinked (never stored), square, cropped to fill,
 * lazy, alt="" (the headline is beside it), no referrer. No image, or one that fails to load: a
 * crop of the News scene, the same size, so the rows stay even.
 */
export function Thumb({ src, size }: { src?: string; size: keyof typeof SIZES }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) return <SceneTile className={SIZES[size]} />;
  // Client component: location exists by the time a story (fetched on the client) is shown.
  const url = displayImage(src, typeof location === "undefined" ? "https:" : location.protocol);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(src)}
      className={`shrink-0 rounded-xl bg-sunk object-cover ${SIZES[size]}`}
      data-thumb
    />
  );
}
