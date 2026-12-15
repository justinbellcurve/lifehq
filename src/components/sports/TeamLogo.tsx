"use client";

import { useState } from "react";

interface Props {
  logo?: string;
  logoDark?: string;
  abbr: string;
  size?: number;
  className?: string;
}

/**
 * A team's logo, hotlinked from the provider (never stored in the repo); the dark-background
 * version in dark theme when there is one. Falls back to the abbreviation if the image fails.
 * Decorative: the team's name is always next to it.
 */
export function TeamLogo({ logo, logoDark, abbr, size = 32, className = "" }: Props) {
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const box = { width: size, height: size };
  const ok = (src?: string): src is string => !!src && !failed[src];

  if (!ok(logo) && !ok(logoDark)) {
    return (
      <span
        className={`grid shrink-0 place-items-center rounded-full bg-ink/10 font-display font-bold text-ink ${className}`}
        style={{ ...box, fontSize: Math.max(9, size * 0.32) }}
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
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className={`shrink-0 object-contain ${cls} ${className}`}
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
