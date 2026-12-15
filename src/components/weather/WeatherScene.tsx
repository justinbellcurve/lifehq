"use client";

import type { CSSProperties } from "react";
import type { Condition } from "@/lib/weatherModel";

/*
 * The illustrated sky behind the weather card and a city's detail header. Built from theme tokens,
 * so day scenes follow light/dark; night scenes render as a dark island (see `sceneTheme`). Subtle
 * motion (drifting clouds, falling rain/snow, twinkling stars, a lightning flash now and then);
 * with prefers-reduced-motion it's a still picture (globals.css). Decorative only.
 */

/** Props for the element around a scene: night skies are always dark, with text to match. */
export function sceneTheme(isDay: boolean) {
  return isDay
    ? { className: "wx-on-scene text-ink" }
    : ({ className: "theme-dark wx-on-scene text-ink", "data-theme": "dark" } as const);
}

const mix = (token: string, pct: number, base = "var(--bg)") => `color-mix(in oklab, var(--${token}) ${pct}%, ${base})`;

type Sky = [top: string, bottom: string];
const SKY: Record<Condition, Sky> = {
  clear: [mix("accent", 32), mix("sun-fill", 16)],
  "mostly-clear": [mix("accent", 28), mix("sun-fill", 10)],
  "partly-cloudy": [mix("accent", 24), mix("muted", 8)],
  overcast: [mix("muted", 26), mix("muted", 14)],
  fog: [mix("muted", 16), mix("muted", 30)],
  drizzle: [mix("accent", 8, mix("muted", 24)), mix("muted", 14)],
  rain: [mix("accent", 10, mix("muted", 30)), mix("muted", 18)],
  "heavy-rain": [mix("accent", 8, mix("muted", 36)), mix("muted", 24)],
  sleet: [mix("accent", 10, mix("muted", 28)), mix("muted", 14)],
  snow: [mix("muted", 24), mix("accent", 10, mix("muted", 12))],
  thunderstorm: [mix("muted", 40), mix("muted", 22)],
  hail: [mix("muted", 40), mix("muted", 22)],
  windy: [mix("accent", 20), mix("muted", 12)],
};
const NIGHT_SKY: Partial<Record<Condition, Sky>> = {
  clear: [mix("accent", 18), "var(--bg)"],
  "mostly-clear": [mix("accent", 16), "var(--bg)"],
  "partly-cloudy": [mix("accent", 14), mix("muted", 6)],
  windy: [mix("accent", 14), mix("muted", 6)],
};

/** Deterministic 0..1 (no Math.random: the same scene every render). */
const rnd = (i: number, seed: number) => {
  const x = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Puffy cloud, viewBox 100 × 52. */
const CLOUD = "M18 48h64a16 16 0 0 0 0-32A24 24 0 0 0 36 18a18 18 0 0 0-18 30Z";

interface CloudSpec {
  count: number;
  /** Share of ink mixed into the cloud colour: light puffs → heavy storm clouds. */
  shade: number;
  opacity: number;
  /** Seconds per drift (wind: sweeps across instead). */
  speed: number;
}
const CLOUDS: Partial<Record<Condition, CloudSpec>> = {
  "mostly-clear": { count: 1, shade: 3, opacity: 0.9, speed: 38 },
  "partly-cloudy": { count: 3, shade: 4, opacity: 0.9, speed: 34 },
  overcast: { count: 5, shade: 12, opacity: 0.85, speed: 46 },
  fog: { count: 2, shade: 8, opacity: 0.6, speed: 50 },
  drizzle: { count: 4, shade: 14, opacity: 0.85, speed: 40 },
  rain: { count: 5, shade: 20, opacity: 0.9, speed: 36 },
  "heavy-rain": { count: 6, shade: 28, opacity: 0.92, speed: 30 },
  sleet: { count: 5, shade: 18, opacity: 0.88, speed: 36 },
  snow: { count: 4, shade: 8, opacity: 0.9, speed: 44 },
  thunderstorm: { count: 6, shade: 34, opacity: 0.94, speed: 28 },
  hail: { count: 6, shade: 34, opacity: 0.94, speed: 28 },
  windy: { count: 3, shade: 6, opacity: 0.8, speed: 14 },
};

const RAIN: Partial<Record<Condition, { count: number; length: number; speed: number; opacity: number }>> = {
  drizzle: { count: 16, length: 6, speed: 1.6, opacity: 0.45 },
  rain: { count: 30, length: 14, speed: 0.9, opacity: 0.55 },
  "heavy-rain": { count: 56, length: 20, speed: 0.6, opacity: 0.65 },
  sleet: { count: 16, length: 10, speed: 0.9, opacity: 0.55 },
  thunderstorm: { count: 34, length: 16, speed: 0.7, opacity: 0.55 },
  hail: { count: 14, length: 12, speed: 0.7, opacity: 0.5 },
};
const SNOW: Partial<Record<Condition, { count: number; size: number; speed: number }>> = {
  snow: { count: 42, size: 4, speed: 9 },
  sleet: { count: 14, size: 3, speed: 5 },
  hail: { count: 16, size: 4, speed: 1.6 },
};

export function WeatherScene({ condition, isDay, className = "" }: { condition: Condition; isDay: boolean; className?: string }) {
  const [top, bottom] = (!isDay && NIGHT_SKY[condition]) || SKY[condition];
  const clear = condition === "clear" || condition === "mostly-clear" || condition === "partly-cloudy" || condition === "windy";
  const clouds = CLOUDS[condition];
  const rain = RAIN[condition];
  const snow = SNOW[condition];
  const storm = condition === "thunderstorm" || condition === "hail";

  return (
    <div
      className={`wx-scene pointer-events-none absolute inset-0 overflow-hidden ${className}`}
      style={{ background: `linear-gradient(to bottom, ${top}, ${bottom})` }}
      aria-hidden="true"
      data-scene={`${condition}-${isDay ? "day" : "night"}`}
    >
      {clear && isDay && (
        <div
          className="absolute -top-[38%] -right-[22%] aspect-square w-[80%] rounded-full motion-safe:animate-[wx-glow_9s_ease-in-out_infinite]"
          style={{
            // A soft glow, brightest at the core: sunlight, not a disc.
            background: `radial-gradient(circle, ${mix("sun-fill", 62, "transparent")} 0, ${mix("sun-fill", 40, "transparent")} 14%, ${mix("sun-fill", 16, "transparent")} 36%, transparent 66%)`,
          }}
        />
      )}
      {!isDay && (clear || condition === "overcast") && (
        <>
          {range(condition === "overcast" ? 4 : 16).map((i) => (
            <span
              key={i}
              className="absolute size-[2px] rounded-full bg-ink motion-safe:animate-[wx-twinkle_4s_ease-in-out_infinite]"
              style={{ left: `${rnd(i, 1) * 96 + 2}%`, top: `${rnd(i, 2) * 55 + 3}%`, animationDelay: `${-rnd(i, 3) * 4}s`, opacity: 0.4 + rnd(i, 4) * 0.5 }}
            />
          ))}
          {clear && (
            <span
              className="absolute top-[10%] right-[10%] size-[min(22cqw,4.5rem)] rounded-full"
              style={{ boxShadow: `inset -0.9rem 0.35rem 0 0 ${mix("ink", 85, "transparent")}`, rotate: "-20deg" }}
            />
          )}
        </>
      )}

      {clouds &&
        range(clouds.count).map((i) => {
          const windy = condition === "windy";
          const width = 38 + rnd(i, 5) * 34;
          const style: CSSProperties = {
            width: `${width}%`,
            left: windy ? 0 : `${-12 + ((i * 97) / clouds.count) % 100 - width / 4}%`,
            top: `${-8 + rnd(i, 6) * (condition === "fog" ? 30 : 34)}%`,
            opacity: clouds.opacity - rnd(i, 7) * 0.2,
            animationDuration: `${clouds.speed * (0.8 + rnd(i, 8) * 0.5)}s`,
            animationDelay: `${-rnd(i, 9) * clouds.speed}s`,
          };
          return (
            <svg
              key={i}
              viewBox="0 -2 100 52"
              className={`absolute ${windy ? "motion-safe:animate-[wx-sweep_linear_infinite]" : "motion-safe:animate-[wx-drift_ease-in-out_infinite_alternate]"}`}
              style={style}
            >
              <path d={CLOUD} fill={mix("ink", clouds.shade, "var(--surface)")} />
            </svg>
          );
        })}

      {condition === "fog" &&
        range(4).map((i) => (
          <div
            key={i}
            className="absolute -inset-x-1/4 h-[22%] rounded-full blur-xl motion-safe:animate-[wx-drift_ease-in-out_infinite_alternate]"
            style={{
              top: `${30 + i * 17}%`,
              background: mix("surface", 80, "transparent"),
              opacity: 0.55 + i * 0.1,
              animationDuration: `${16 + i * 5}s`,
              animationDelay: `${-i * 4}s`,
            }}
          />
        ))}

      {rain && (
        <div className="absolute -inset-[15%] rotate-[10deg]">
          {range(rain.count).map((i) => (
            <span
              key={i}
              className="absolute w-px rounded-full motion-safe:animate-[wx-fall_linear_infinite]"
              style={{
                left: `${rnd(i, 10) * 100}%`,
                top: `${rnd(i, 11) * 100}%`,
                height: rain.length + rnd(i, 12) * rain.length * 0.5,
                background: `linear-gradient(to bottom, transparent, ${mix("accent", 75, "var(--ink)")})`,
                opacity: rain.opacity * (0.6 + rnd(i, 13) * 0.4),
                animationDuration: `${rain.speed * (0.8 + rnd(i, 14) * 0.4)}s`,
                animationDelay: `${-rnd(i, 15) * 2}s`,
              }}
            />
          ))}
        </div>
      )}

      {snow &&
        range(snow.count).map((i) => (
          <span
            key={i}
            className="absolute rounded-full motion-safe:animate-[wx-snow_linear_infinite]"
            style={{
              left: `${rnd(i, 16) * 100}%`,
              top: `${rnd(i, 17) * 100}%`,
              width: snow.size * (0.6 + rnd(i, 18) * 0.6),
              height: snow.size * (0.6 + rnd(i, 18) * 0.6),
              background: condition === "hail" ? mix("accent", 30, "var(--surface)") : "white",
              boxShadow: `0 0 3px ${mix("ink", 45, "transparent")}`,
              opacity: 0.7 + rnd(i, 19) * 0.3,
              animationDuration: `${snow.speed * (0.7 + rnd(i, 20) * 0.6)}s`,
              animationDelay: `${-rnd(i, 21) * snow.speed}s`,
            }}
          />
        ))}

      {condition === "windy" &&
        range(6).map((i) => (
          <span
            key={i}
            className="absolute h-px w-[30%] rounded-full motion-safe:animate-[wx-gust_ease-in-out_infinite]"
            style={{
              top: `${25 + rnd(i, 22) * 60}%`,
              left: 0,
              background: `linear-gradient(to right, transparent, ${mix("ink", 45, "transparent")}, transparent)`,
              animationDuration: `${3 + rnd(i, 23) * 3}s`,
              animationDelay: `${-rnd(i, 24) * 6}s`,
            }}
          />
        ))}

      {storm && (
        <>
          <svg viewBox="0 0 40 100" className="wx-flash absolute top-[8%] left-[58%] h-[62%] opacity-0 motion-safe:animate-[wx-flash_9s_linear_infinite]">
            <path d="M24 0 10 46h12L12 100l26-62H25L32 0Z" fill={mix("sun-fill", 55, "white")} />
          </svg>
          <div className="wx-flash absolute inset-0 bg-white opacity-0 mix-blend-soft-light motion-safe:animate-[wx-flash_9s_linear_infinite]" />
        </>
      )}
    </div>
  );
}
