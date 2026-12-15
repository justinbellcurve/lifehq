"use client";

import { useState } from "react";
import { photoSrc, type CityPhoto } from "@/lib/cityPhoto";

interface Props {
  photo: CityPhoto;
  /** Widths offered in srcset; keep them small for cards. */
  widths: number[];
  sizes: string;
  /** Called once the image has loaded (or with false if it fails). */
  onReady: (ok: boolean) => void;
  className?: string;
}

/**
 * A hotlinked Unsplash photo (plain <img>: next/image would proxy and re-host it, which Unsplash's
 * guidelines rule out). Decorative, so alt="". Fades in over the photo's average colour.
 */
export function CityPhotoImage({ photo, widths, sizes, onReady, className = "" }: Props) {
  const [loaded, setLoaded] = useState(false);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={photoSrc(photo, widths[0])}
      srcSet={widths.map((w) => `${photoSrc(photo, w)} ${w}w`).join(", ")}
      sizes={sizes}
      alt=""
      decoding="async"
      referrerPolicy="no-referrer"
      className={`object-cover transition-opacity duration-300 motion-reduce:transition-none ${loaded ? "opacity-100" : "opacity-0"} ${className}`}
      style={{ backgroundColor: photo.color }}
      onLoad={() => {
        setLoaded(true);
        onReady(true);
      }}
      onError={() => onReady(false)}
    />
  );
}
