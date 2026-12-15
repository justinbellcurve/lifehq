"use client";

import { StarIcon } from "@/components/icons";

/** Favourite toggle: a star, filled (in the `sun` colour) when on. */
export function StarButton({ on, name, onChange, className = "" }: { on: boolean; name: string; onChange: (on: boolean) => void; className?: string }) {
  return (
    <button
      type="button"
      className={`icon-btn ${on ? "text-sun" : "text-muted"} ${className}`}
      aria-pressed={on}
      aria-label={`Favourite ${name}`}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!on);
      }}
    >
      <StarIcon fill={on ? "currentColor" : "none"} />
    </button>
  );
}
