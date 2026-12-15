"use client";

import { useId, type ReactNode, type SVGProps } from "react";
import type { AlertKind, AlertSeverity, Condition } from "@/lib/weatherModel";

/*
 * LifeHQ weather icons: the app's 24px stroke style (1.75, round caps) with colour accents from the
 * theme: sun in `sun`/`sun-fill`, rain and snow in `accent`, clouds and the moon in the text colour.
 * A cloud in front masks what's behind it, so shapes never cross. Decorative: label the context.
 */

type Props = SVGProps<SVGSVGElement> & { condition: Condition; isDay?: boolean; size?: number };

/** Puffy cloud on the 24 grid: x 3–21.25, y 4–18. */
const CLOUD = "M6.5 18h11a3.75 3.75 0 0 0 0-7.5 5.5 5.5 0 0 0-10.6.7A3.5 3.5 0 0 0 6.5 18Z";
const MOON = "M20.5 14.1A8.5 8.5 0 1 1 9.9 3.5a6.6 6.6 0 0 0 10.6 10.6Z";

const SUN = { stroke: "var(--sun)", fill: "var(--sun-fill)", fillOpacity: 0.35 } as const;
const WET = { stroke: "var(--accent)" } as const;

function Sun({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  const rays = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const r1 = r + 2;
    const r2 = r + 3.6;
    return `M${(cx + c * r1).toFixed(2)} ${(cy + s * r1).toFixed(2)}L${(cx + c * r2).toFixed(2)} ${(cy + s * r2).toFixed(2)}`;
  }).join("");
  return (
    <g {...SUN}>
      <circle cx={cx} cy={cy} r={r} />
      <path d={rays} fill="none" />
    </g>
  );
}

function Moon({ transform }: { transform?: string }) {
  return <path d={MOON} transform={transform} vectorEffect="non-scaling-stroke" fill="currentColor" fillOpacity={0.12} />;
}

function Cloud({ transform, weight = 0.08 }: { transform?: string; weight?: number }) {
  return <path d={CLOUD} transform={transform} vectorEffect="non-scaling-stroke" fill="currentColor" fillOpacity={weight} />;
}

/** Something behind a cloud: hidden where the cloud (plus a gap) covers it. */
function Behind({ cloud, children }: { cloud: string; children: ReactNode }) {
  const id = useId();
  return (
    <>
      <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
        <rect width="24" height="24" fill="white" />
        <path d={CLOUD} transform={cloud} fill="black" stroke="black" strokeWidth={3.2} vectorEffect="non-scaling-stroke" />
      </mask>
      <g mask={`url(#${id})`}>{children}</g>
    </>
  );
}

/** The cloud above rain, snow, etc. */
const HIGH = "translate(1.2 -2) scale(0.9)";

const flake = (x: number, y: number, r = 1.25) =>
  `M${x} ${y - r}v${2 * r}M${x - r * 0.87} ${y - r / 2}l${r * 1.73} ${r}M${x - r * 0.87} ${y + r / 2}l${r * 1.73} ${-r}`;

function body(condition: Condition, isDay: boolean): ReactNode {
  switch (condition) {
    case "clear":
      return isDay ? (
        <Sun cx={12} cy={12} r={4} />
      ) : (
        <>
          <Moon transform="translate(0.6 0.6) scale(0.92)" />
          <path d="M18.5 3.2v2.6M17.2 4.5h2.6" />
        </>
      );
    case "mostly-clear": {
      const cloud = "translate(10.5 11) scale(0.5)";
      return (
        <>
          <Behind cloud={cloud}>{isDay ? <Sun cx={10} cy={9.5} r={3.6} /> : <Moon transform="translate(-0.5 -0.5) scale(0.78)" />}</Behind>
          <Cloud transform={cloud} />
        </>
      );
    }
    case "partly-cloudy": {
      const cloud = "translate(4 4.5) scale(0.8)";
      return (
        <>
          <Behind cloud={cloud}>{isDay ? <Sun cx={8} cy={8} r={3} /> : <Moon transform="translate(0.4 0.4) scale(0.55)" />}</Behind>
          <Cloud transform={cloud} />
        </>
      );
    }
    case "overcast":
      return (
        <>
          <Behind cloud="translate(1 1)">
            <path d={CLOUD} transform="translate(-0.5 -3) scale(0.7)" vectorEffect="non-scaling-stroke" opacity={0.55} />
          </Behind>
          <Cloud transform="translate(1 1)" weight={0.14} />
        </>
      );
    case "fog":
      return (
        <>
          <Cloud transform="translate(2.4 -2.2) scale(0.8)" />
          <path d="M4 16.5h16M6.5 20h11" />
        </>
      );
    case "drizzle":
      return (
        <>
          <Cloud transform={HIGH} />
          <path {...WET} d="M8.5 17v.6M12 18v.6M15.5 17v.6M10.2 20.6v.6M13.8 20.6v.6" strokeWidth={2} />
        </>
      );
    case "rain":
      return (
        <>
          <Cloud transform={HIGH} weight={0.12} />
          <path {...WET} d="M8.6 16.5l-1 3.2M12.6 16.5l-1.6 5M16.6 16.5l-1 3.2" />
        </>
      );
    case "heavy-rain":
      return (
        <>
          <Cloud transform={HIGH} weight={0.2} />
          <path {...WET} d="M7.4 16.2l-1.5 4.8M10.8 16.2l-1.9 6M14.2 16.2l-1.9 6M17.6 16.2l-1.5 4.8" />
        </>
      );
    case "sleet":
      return (
        <>
          <Cloud transform={HIGH} weight={0.12} />
          <path {...WET} d={`M8.3 16.5l-1 3.2M16.3 16.5l-1 3.2`} />
          <path {...WET} d={flake(12, 19.8, 1.7)} strokeWidth={1.3} />
        </>
      );
    case "snow":
      return (
        <>
          <Cloud transform={HIGH} />
          <path {...WET} d={flake(7.8, 18, 1.7) + flake(16.2, 18, 1.7) + flake(12, 21.4, 1.7)} strokeWidth={1.3} />
        </>
      );
    case "thunderstorm":
      return (
        <>
          <Cloud transform={HIGH} weight={0.2} />
          <path d="M12.8 14.2 10.4 18.4h3.4l-2.3 4" stroke="var(--sun)" />
          <path {...WET} d="M7.6 16.5l-.9 2.8M17.4 16.5l-.9 2.8" />
        </>
      );
    case "hail":
      return (
        <>
          <Cloud transform={HIGH} weight={0.2} />
          <path d="M12.8 14.2 10.4 18.4h3.4l-2.3 4" stroke="var(--sun)" />
          <g {...WET} fill="var(--accent)" fillOpacity={0.3}>
            <circle cx={7.2} cy={18} r={1.1} />
            <circle cx={17} cy={18} r={1.1} />
            <circle cx={15.6} cy={21.6} r={1.1} />
          </g>
        </>
      );
    case "windy":
      return <path d="M3 8.5h10.5a2.5 2.5 0 1 0-2.5-2.5M3 12.5h15a3 3 0 1 1-3 3M3 16.5h7" />;
  }
}

export function WeatherIcon({ condition, isDay = true, size = 24, ...props }: Props) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {body(condition, isDay)}
    </svg>
  );
}

// ---------- alerts ----------

const ALERT_GLYPH: Record<AlertKind, ReactNode> = {
  heat: (
    <>
      <path d="M9 13.6V5.5a2 2 0 1 1 4 0v8.1a3.6 3.6 0 1 1-4 0Z" />
      <path d="M11 9.5v6.2M16.5 6h3M16.5 9.5h3M16.5 13h2" />
    </>
  ),
  cold: (
    <>
      <path d="M9 13.6V5.5a2 2 0 1 1 4 0v8.1a3.6 3.6 0 1 1-4 0Z" />
      <path d={`M11 13v2.7${flake(18, 7, 2)}`} />
    </>
  ),
  wind: <path d="M3 8.5h10.5a2.5 2.5 0 1 0-2.5-2.5M3 12.5h15a3 3 0 1 1-3 3M3 16.5h7" />,
  storm: <path d="M13.5 3 7.5 13h5l-2 8 6.5-11h-5L13.5 3Z" />,
  flood: (
    <>
      <path d="M12 3.5s-3.5 4-3.5 6.5a3.5 3.5 0 0 0 7 0c0-2.5-3.5-6.5-3.5-6.5Z" />
      <path d="M3 17c2 0 2-1.5 4.5-1.5S10 17 12 17s2-1.5 4.5-1.5S19 17 21 17M3 20.5c2 0 2-1.5 4.5-1.5s2.5 1.5 4.5 1.5 2-1.5 4.5-1.5 2.5 1.5 4.5 1.5" />
    </>
  ),
  snow: <path d={`M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5 12 6l2.5-1.5M9.5 19.5 12 18l2.5 1.5`} />,
  fog: <path d="M4 8h16M3 12h18M5 16h14M7 20h10" />,
  generic: (
    <>
      <path d="M10.3 4.2 2.8 17.5A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9.5v4.5M12 17.2v.1" />
    </>
  ),
};

export const SEVERITY_STYLE: Record<AlertSeverity, string> = {
  warning: "bg-danger/15 text-danger ring-danger/40",
  watch: "bg-warn/15 text-warn ring-warn/40",
  advisory: "bg-ink/8 text-ink ring-line",
};

/** An alert's glyph in a tile coloured by severity (advisory / watch / warning). */
export function AlertIcon({ kind, severity, size = 32 }: { kind: AlertKind; severity: AlertSeverity; size?: number }) {
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-lg ring-1 ${SEVERITY_STYLE[severity]}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        width={Math.round(size * 0.62)}
        height={Math.round(size * 0.62)}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        focusable="false"
      >
        {ALERT_GLYPH[kind]}
      </svg>
    </span>
  );
}
