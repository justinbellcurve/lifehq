"use client";

/*
 * A bus route on our own simple map (no map tiles or artwork): the route's shape in its colour, its
 * stops as dots (tap one for its buses; the stop list below the map is the keyboard way), the chosen
 * stop ringed, and the route's buses on the road now. Drawn from coordinates, north up.
 */

interface MapStop {
  id: string;
  name: string;
  lat: number;
  lon: number;
  boarding: boolean;
}

const W = 600;
const PAD = 24;

export function RouteMap({
  shape,
  stops,
  vehicles,
  color,
  label,
  current,
  onStop,
}: {
  shape: [number, number][];
  stops: MapStop[];
  vehicles: { lat: number; lon: number; bearing?: number }[];
  color: string;
  /** "23 Eastbound", for the map's description. */
  label: string;
  current?: string | null;
  onStop: (id: string) => void;
}) {
  const pts = shape.length ? shape : stops.map((s) => [s.lat, s.lon] as [number, number]);
  if (!pts.length) return null;
  // Equirectangular around the route's middle: fine at a city's scale.
  const lat0 = pts.reduce((a, p) => a + p[0], 0) / pts.length;
  const kx = Math.cos((lat0 * Math.PI) / 180);
  const xs = pts.map((p) => p[1] * kx);
  const ys = pts.map((p) => -p[0]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // The box follows the route's shape: short for an east-west route, taller for a north-south one.
  const H = Math.round(Math.min(480, Math.max(220, (W - 2 * PAD) * ((maxY - minY) / (maxX - minX || 1e-6)) + 2 * PAD)));
  const scale = Math.min((W - 2 * PAD) / (maxX - minX || 1e-6), (H - 2 * PAD) / (maxY - minY || 1e-6));
  const ox = (W - (maxX - minX) * scale) / 2;
  const oy = (H - (maxY - minY) * scale) / 2;
  const at = (lat: number, lon: number) => [ox + (lon * kx - minX) * scale, oy + (-lat - minY) * scale] as const;
  const path = pts.map((p, i) => `${i ? "L" : "M"}${at(p[0], p[1]).map((v) => v.toFixed(1)).join(" ")}`).join(" ");
  const shown = vehicles.filter((v) => {
    const [x, y] = at(v.lat, v.lon);
    return x > -20 && x < W + 20 && y > -20 && y < H + 20;
  });

  return (
    <figure className="grid gap-1">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full rounded-xl border border-line bg-sunk"
        role="img"
        aria-label={`Map of ${label}: ${stops.length} stops${shown.length ? `, ${shown.length} bus${shown.length === 1 ? "" : "es"} on the road now` : ""}.`}
      >
        <path d={path} fill="none" stroke="var(--bg)" strokeWidth={9} strokeLinejoin="round" strokeLinecap="round" />
        <path d={path} fill="none" stroke={color} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />
        {stops.map((s) => {
          const [x, y] = at(s.lat, s.lon);
          const on = s.id === current;
          return (
            <g key={s.id} className="cursor-pointer" onClick={() => onStop(s.id)}>
              <circle cx={x} cy={y} r={11} fill="transparent" />
              {on && <circle cx={x} cy={y} r={9} fill="none" stroke="var(--ink)" strokeWidth={2.5} />}
              <circle cx={x} cy={y} r={on ? 5 : 3.5} fill={s.boarding ? "var(--surface)" : "var(--muted)"} stroke="var(--ink)" strokeWidth={1.5} />
            </g>
          );
        })}
        {shown.map((v, i) => {
          const [x, y] = at(v.lat, v.lon);
          return (
            <g key={i} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
              {v.bearing !== undefined && <path d="M0 -15 L5 -8 H-5 Z" fill="var(--ink)" transform={`rotate(${v.bearing})`} />}
              <rect x={-8} y={-7} width={16} height={14} rx={3} fill="var(--ink)" />
              <rect x={-5} y={-4} width={10} height={4.5} rx={1} fill="var(--bg)" />
            </g>
          );
        })}
      </svg>
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <svg width="16" height="14" viewBox="-8 -7 16 14" aria-hidden="true">
            <rect x={-8} y={-7} width={16} height={14} rx={3} fill="var(--ink)" />
            <rect x={-5} y={-4} width={10} height={4.5} rx={1} fill="var(--bg)" />
          </svg>
          A bus now
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg width="10" height="10" viewBox="-5 -5 10 10" aria-hidden="true">
            <circle r={3.5} fill="var(--muted)" stroke="var(--ink)" strokeWidth={1.5} />
          </svg>
          Drop-off only
        </span>
      </figcaption>
    </figure>
  );
}
