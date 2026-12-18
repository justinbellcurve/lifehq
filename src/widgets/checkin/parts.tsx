"use client";

import { CheckIcon } from "@/components/icons";
import { streakLabel, sunLabel, type Phase, type Sun } from "@/lib/checkinModel";

const dateLabel = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
};
export { dateLabel };

const RAYS = Array.from({ length: 12 }, (_, i) => (i * Math.PI) / 6);

/**
 * The header's sky, like WeatherScene but simpler: a low sun in the morning, setting in the evening,
 * full with rays once the day is closed. Light and dark palettes; `rise` plays a short rise when the
 * day has just been closed (none with reduced motion). Decorative only.
 */
export function CheckInScene({ phase, rise }: { phase: Phase; rise: boolean }) {
  const closed = phase === "closed";
  const evening = phase === "evening";
  const cy = closed ? 52 : evening ? 104 : 92;
  // Three layers: the sky and hills stretch to any width; the sun keeps its shape at 72% across.
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-32 overflow-hidden" data-scene={phase}>
      <div className={`absolute inset-0 ${evening ? "bg-[#f6e4d3] dark:bg-[#2a3340]" : "bg-[#dcefec] dark:bg-[#24413d]"}`} />
      <svg viewBox="0 0 128 128" className="absolute top-0 h-32 w-32" style={{ left: "calc(72% - 64px)" }}>
        <g className={rise ? "checkin-rise" : undefined}>
          {closed ? (
            RAYS.map((a) => (
              <line
                key={a}
                x1={64 + Math.cos(a) * 38}
                y1={cy + Math.sin(a) * 38}
                x2={64 + Math.cos(a) * 46}
                y2={cy + Math.sin(a) * 46}
                strokeWidth={3}
                strokeLinecap="round"
                className="stroke-sun-fill"
              />
            ))
          ) : (
            <circle cx="64" cy={cy} r="46" className="fill-sun-fill" opacity={0.18} />
          )}
          <circle cx="64" cy={cy} r="30" className="fill-sun-fill" />
        </g>
      </svg>
      <svg viewBox="0 0 816 128" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        <path d="M0 108 C 131 78, 245 84, 375 104 S 653 92, 816 100 V128 H0 Z" className="fill-[#b9d8d3] dark:fill-[#1b302d]" />
        <path d="M0 120 C 180 104, 343 122, 490 116 S 718 108, 816 118 V128 H0 Z" className="fill-[#8fbcb5] dark:fill-[#172523]" />
      </svg>
    </div>
  );
}

function SunMark({ s }: { s: Sun }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5 @sm:size-6">
      {s.set && s.closed ? (
        <circle cx="12" cy="12" r="11.25" className="fill-sun-fill" />
      ) : (
        <>
          <circle cx="12" cy="12" r="10.5" fill="none" strokeWidth="1.5" className="stroke-muted/70" />
          {s.set && <path d="M1.5 12 A10.5 10.5 0 0 1 22.5 12 Z" className="fill-sun-fill" />}
          {s.closed && <path d="M1.5 12 A10.5 10.5 0 0 0 22.5 12 Z" className="fill-sun-fill" />}
        </>
      )}
    </svg>
  );
}

/** The last 14 days as suns: top half = day set, bottom half = closed out, full = both; today underlined. */
export function Suns({ suns, inARow }: { suns: Sun[]; inARow: number }) {
  return (
    <div className="grid gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="label">Last {suns.length} days</span>
        <span className="text-[13px] font-semibold">{inARow === 0 ? "Start today" : `${inARow} day${inARow === 1 ? "" : "s"} in a row`}</span>
      </div>
      <ol aria-label={streakLabel(suns)} className="flex justify-between gap-0.5">
        {suns.map((s) => (
          <li key={s.date} className="flex flex-col items-center gap-1">
            <SunMark s={s} />
            <span className={`h-[3px] w-4 rounded-sm @sm:w-[18px] ${s.today ? "bg-accent" : ""}`} aria-hidden="true" />
            <span className="sr-only">{sunLabel(s, dateLabel(s.date))}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** A 1–5 scale (mood, energy): pressing the chosen number again clears it. */
export function Scale({ label, low, high, value, onChange }: { label: string; low: string; high: string; value?: number; onChange: (v?: number) => void }) {
  return (
    <div role="group" aria-label={`${label}, 1 to 5`} className="grid gap-2">
      <span className="label" aria-hidden="true">
        {label}
      </span>
      <div className="flex gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={value === n}
            aria-label={`${label} ${n}${n === 1 ? `, ${low}` : n === 5 ? `, ${high}` : ""}`}
            className="min-h-11 flex-1 cursor-pointer rounded-lg border border-line bg-sunk text-base aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:font-semibold aria-pressed:text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            onClick={() => onChange(value === n ? undefined : n)}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="flex justify-between text-[13px] text-muted" aria-hidden="true">
        <span>{low}</span>
        <span>{high}</span>
      </div>
    </div>
  );
}

/** One priority to tick off; saved right away. */
export function PriorityToggle({ text, done, onToggle }: { text: string; done: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={done}
      className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-xl border border-line bg-sunk px-3.5 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-accent"
      onClick={onToggle}
    >
      <span
        aria-hidden="true"
        className={`grid size-6 shrink-0 place-items-center rounded-full border-[1.5px] ${done ? "border-accent bg-accent text-accent-ink" : "border-muted"}`}
      >
        {done && <CheckIcon width={16} height={16} strokeWidth={3} />}
      </span>
      <span className={`min-w-0 flex-1 ${done ? "text-muted line-through" : ""}`}>{text}</span>
      {/* The circle shows it; screen readers hear it with the text (and aria-pressed). */}
      <span className="sr-only">{done ? ", done" : ", not done yet"}</span>
    </button>
  );
}
