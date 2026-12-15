"use client";

import { useState } from "react";

interface Props {
  logo?: string;
  logoDark?: string;
  abbr: string;
  /** Pixel size (width = height). Ignored with `fill`. */
  size?: number;
  /** Fill the parent box instead (contained, never cropped): for backdrops sized by their container. */
  fill?: boolean;
  className?: string;
}

/**
 * A team's logo, hotlinked from the provider (never stored in the repo); the dark-background
 * version in dark theme when there is one. Falls back to the abbreviation if the image fails.
 * Decorative: the team's name is always next to it.
 */
export function TeamLogo({ logo, logoDark, abbr, size = 32, fill = false, className = "" }: Props) {
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  // Inline sizes would override a class like size-full, so `fill` sets none and sizes by class.
  const box = fill ? undefined : { width: size, height: size };
  const fillClass = fill ? "size-full" : "";
  const ok = (src?: string): src is string => !!src && !failed[src];

  if (!ok(logo) && !ok(logoDark)) {
    return (
      <span
        className={`grid shrink-0 place-items-center rounded-full bg-ink/10 font-display font-bold text-ink ${fillClass} ${className}`}
        style={{ ...box, fontSize: fill ? undefined : Math.max(9, size * 0.32) }}
        aria-hidden="true"
      >
        {abbr.slice(0, 4)}
      </span>
    );
  }
  const img = (src: string, cls: string) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={src}
      src={src}
      alt=""
      width={fill ? undefined : size}
      height={fill ? undefined : size}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className={`shrink-0 object-contain ${fillClass} ${cls} ${className}`}
      style={box}
      onError={() => setFailed((f) => ({ ...f, [src]: true }))}
    />
  );
  const light = ok(logo) ? logo : logoDark!;
  const dark = ok(logoDark) ? logoDark : light;
  if (light === dark) return img(light, "");
  return (
    <>
      {img(light, "dark:hidden")}
      {img(dark, "hidden dark:block")}
    </>
  );
}
