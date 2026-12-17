/*
 * Behind the Transit card's TTC tab: an underground station platform with a generic subway train at
 * it. Our own drawing, from theme tokens (pale tiles in light, a dim station with lit windows in dark).
 * Static and decorative; no agency logos, signage, map artwork or liveries (a plain silver car). The
 * tiled wall is the whole card, kept faint so text on it reads as on the page; the train, track and
 * platform sit in a band along the bottom, the platform under the card's footer and its solid buttons.
 * The drawing is wide (1400) so it never scales up: narrow cards show the middle, where the doors are.
 */

const mix = (token: string, pct: number, base = "var(--bg)") => `color-mix(in oklab, var(--${token}) ${pct}%, ${base})`;

const W = 1400;
const H = 200;
const TOP = 64; // train roof
const FLOOR = 140; // platform edge (train floor level)
const CAR = 300;
const GAP = 8;
const CARS = 5;
const START = W / 2 - (CARS * (CAR + GAP)) / 2;

export function SubwayScene() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{
        background: [
          // Faint wall tiles (a running bond), then the wall's light falling off toward the platform.
          `repeating-linear-gradient(0deg, transparent 0 21px, ${mix("muted", 9, "transparent")} 21px 22px)`,
          `repeating-linear-gradient(90deg, transparent 0 43px, ${mix("muted", 6, "transparent")} 43px 44px)`,
          `linear-gradient(${mix("muted", 6)}, ${mix("accent", 5)} 70%, var(--bg))`,
        ].join(", "),
      }}
    >
      <svg className="absolute inset-x-0 bottom-0 h-[200px] w-full" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice">
        {/* A trim band along the wall, and the tunnel's shadow behind the train */}
        <rect x="0" y="42" width={W} height="6" fill={mix("accent", 22)} />
        <rect x="0" y="51" width={W} height="1.5" fill={mix("accent", 14)} />
        <rect x="0" y={TOP - 8} width={W} height={FLOOR - TOP + 16} fill={mix("ink", 14)} className="dark:hidden" />
        <rect x="0" y={TOP - 8} width={W} height={FLOOR - TOP + 16} fill="#000" opacity={0.45} className="hidden dark:inline" />

        {/* The train: five plain cars, doors open toward the platform */}
        {Array.from({ length: CARS }, (_, i) => {
          const x = START + i * (CAR + GAP);
          const first = i === 0;
          const last = i === CARS - 1;
          const body = `M${x + (first ? 26 : 0)} ${TOP} H${x + CAR - (last ? 26 : 0)} ${last ? `Q${x + CAR} ${TOP} ${x + CAR} ${TOP + 26}` : ""} V${FLOOR - 4} H${x} V${first ? TOP + 26 : TOP} ${first ? `Q${x} ${TOP} ${x + 26} ${TOP}` : ""} Z`;
          return (
            <g key={i}>
              <path d={body} fill={mix("ink", 10)} stroke={mix("ink", 32)} strokeWidth={1} className="dark:hidden" />
              <path d={body} fill={mix("ink", 30)} className="hidden dark:inline" />
              {/* Windows between the doors, and the doors (four per car) */}
              {[0, 1, 2, 3].map((d) => {
                const dx = x + 22 + d * ((CAR - 44) / 3) - 13;
                return (
                  <g key={d}>
                    <rect x={dx} y={TOP + 12} width={26} height={FLOOR - TOP - 18} rx={2} fill={mix("ink", 20)} className="dark:hidden" />
                    <rect x={dx} y={TOP + 12} width={26} height={FLOOR - TOP - 18} rx={2} fill={mix("ink", 40, "#000")} opacity={0.6} className="hidden dark:inline" />
                    <rect x={dx + 3} y={TOP + 16} width={8.5} height={22} rx={1.5} fill={mix("ink", 55)} className="dark:hidden" />
                    <rect x={dx + 14.5} y={TOP + 16} width={8.5} height={22} rx={1.5} fill={mix("ink", 55)} className="dark:hidden" />
                    <rect x={dx + 3} y={TOP + 16} width={8.5} height={22} rx={1.5} fill={mix("sun-fill", 62)} className="hidden dark:inline" />
                    <rect x={dx + 14.5} y={TOP + 16} width={8.5} height={22} rx={1.5} fill={mix("sun-fill", 62)} className="hidden dark:inline" />
                  </g>
                );
              })}
              {[0, 1, 2].map((k) => {
                const wx = x + 22 + k * ((CAR - 44) / 3) + 22;
                const ww = (CAR - 44) / 3 - 44;
                return (
                  <g key={`w${k}`}>
                    <rect x={wx} y={TOP + 16} width={ww} height={24} rx={3} fill={mix("ink", 58)} className="dark:hidden" />
                    <rect x={wx} y={TOP + 16} width={ww} height={24} rx={3} fill={mix("sun-fill", 70)} className="hidden dark:inline" />
                  </g>
                );
              })}
              {/* Cab windows on the end cars */}
              {first && <path d={`M${x + 6} ${TOP + 34} Q${x + 7} ${TOP + 12} ${x + 24} ${TOP + 10} V${TOP + 34} Z`} fill={mix("ink", 65)} />}
              {last && <path d={`M${x + CAR - 6} ${TOP + 34} Q${x + CAR - 7} ${TOP + 12} ${x + CAR - 24} ${TOP + 10} V${TOP + 34} Z`} fill={mix("ink", 65)} />}
              {/* A plain grey band under the windows */}
              <rect x={x + (first ? 2 : 0)} y={TOP + 46} width={CAR - (first ? 2 : 0) - (last ? 2 : 0)} height={3} fill={mix("muted", 55)} />
            </g>
          );
        })}

        {/* Platform: the edge (a tactile warning strip), then the floor under the footer */}
        <rect x="0" y={FLOOR} width={W} height={H - FLOOR} fill={mix("muted", 22)} className="dark:hidden" />
        <rect x="0" y={FLOOR} width={W} height={H - FLOOR} fill={mix("muted", 18)} className="hidden dark:inline" />
        <rect x="0" y={FLOOR} width={W} height="2" fill={mix("ink", 40)} />
        <rect x="0" y={FLOOR + 3} width={W} height="7" fill={mix("sun-fill", 60)} />
        {Array.from({ length: 140 }, (_, i) => (
          <circle key={`d${i}`} cx={5 + i * 10} cy={FLOOR + 6.5} r="1.2" fill={mix("sun-fill", 85, "var(--ink)")} opacity={0.5} />
        ))}
        {Array.from({ length: 30 }, (_, i) => (
          <rect key={`j${i}`} x={i * 50} y={FLOOR + 12} width="1" height={H - FLOOR - 12} fill={mix("muted", 30)} />
        ))}
      </svg>
    </div>
  );
}
