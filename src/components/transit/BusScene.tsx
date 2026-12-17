/*
 * Behind the Transit card's bus tabs (MiWay): a city bus on a suburban street at dusk. Our own
 * drawing, from theme tokens (a warm dusk in light; a deep evening with lit windows and street lamps in
 * dark). Static and decorative; no logos, wordmarks or real liveries (a plain pale bus with a grey
 * band and a blank destination sign). Like the other scenes, the sky is the whole card and the drawing
 * sits in a band along the bottom, so text only ever sits on the sky or on solid buttons. Wide enough
 * (1400) never to scale up; a narrow card shows the middle, where the bus is.
 */

const mix = (token: string, pct: number, base = "var(--bg)") => `color-mix(in oklab, var(--${token}) ${pct}%, ${base})`;

/** Deterministic 0..1, so every render draws the same street. */
const rnd = (i: number, seed: number) => {
  const x = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

const W = 1400;
const H = 200;
const CURB = 150; // the sidewalk's edge, where the bus's wheels stand
const BUS_X = W / 2 - 150;
const BUS_W = 300;
const BUS_TOP = CURB - 84;

// Low houses with pitched roofs and trees between them, along the far side of the street.
const houses = Array.from({ length: 16 }, (_, i) => {
  const w = 70 + rnd(i, 2) * 40;
  const h = 34 + rnd(i, 3) * 16;
  return { x: i * 92 + rnd(i, 4) * 12 - 20, w, h, roof: 14 + rnd(i, 5) * 10, lit: rnd(i, 6) > 0.35 };
});
const trees = Array.from({ length: 22 }, (_, i) => ({ x: i * 66 + rnd(i, 7) * 30, r: 13 + rnd(i, 8) * 10 }));
const lamps = [140, 420, 980, 1260];
const BASE = CURB - 30; // where the houses stand (the far sidewalk)

export function BusScene() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
      // Dusk: the top stays close to the page (text sits there), warming toward the horizon.
      style={{ background: `linear-gradient(${mix("accent", 10)}, ${mix("sun-fill", 10)} 62%, ${mix("sun-fill", 22)})` }}
    >
      <svg className="absolute inset-x-0 bottom-0 h-[200px] w-full" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice">
        {/* A low sun by day's end; stars once it's dark */}
        <circle cx="900" cy={BASE - 30} r="22" fill={mix("sun-fill", 55)} className="dark:hidden" />
        <g className="hidden dark:inline">
          {Array.from({ length: 16 }, (_, i) => (
            <circle key={i} cx={rnd(i, 21) * W} cy={8 + rnd(i, 22) * 40} r={0.9} fill={mix("ink", 55)} />
          ))}
        </g>

        {/* Trees behind the houses */}
        {trees.map((t, i) => (
          <circle key={`t${i}`} cx={t.x} cy={BASE - t.r * 1.1} r={t.r} fill={mix("good", 26, mix("muted", 30))} />
        ))}

        {/* Houses: walls, roofs, a window or two (lit in the evening) */}
        {houses.map((h, i) => (
          <g key={`h${i}`}>
            <rect x={h.x} y={BASE - h.h} width={h.w} height={h.h} fill={mix("muted", 26)} className="dark:hidden" />
            <rect x={h.x} y={BASE - h.h} width={h.w} height={h.h} fill={mix("muted", 20)} className="hidden dark:inline" />
            <path d={`M${h.x - 5} ${BASE - h.h} L${h.x + h.w / 2} ${BASE - h.h - h.roof} L${h.x + h.w + 5} ${BASE - h.h} Z`} fill={mix("ink", 30)} />
            <rect x={h.x + h.w * 0.2} y={BASE - h.h + 10} width={12} height={10} rx={1} fill={mix("ink", 30)} className="dark:hidden" />
            <rect x={h.x + h.w * 0.62} y={BASE - h.h + 10} width={12} height={10} rx={1} fill={mix("ink", 30)} className="dark:hidden" />
            <rect x={h.x + h.w * 0.2} y={BASE - h.h + 10} width={12} height={10} rx={1} fill={h.lit ? mix("sun-fill", 70) : mix("ink", 18)} className="hidden dark:inline" />
            <rect x={h.x + h.w * 0.62} y={BASE - h.h + 10} width={12} height={10} rx={1} fill={!h.lit ? mix("sun-fill", 60) : mix("ink", 18)} className="hidden dark:inline" />
          </g>
        ))}

        {/* The far sidewalk and the street */}
        <rect x="0" y={BASE} width={W} height="6" fill={mix("muted", 34)} />
        <rect x="0" y={BASE + 6} width={W} height={CURB - BASE - 6} fill={mix("ink", 16)} className="dark:hidden" />
        <rect x="0" y={BASE + 6} width={W} height={CURB - BASE - 6} fill={mix("ink", 10, "#000")} opacity={0.5} className="hidden dark:inline" />
        {Array.from({ length: 28 }, (_, i) => (
          <rect key={`m${i}`} x={i * 52} y={BASE + 14} width="26" height="2" fill={mix("sun-fill", 55)} />
        ))}

        {/* Street lamps (lit after dark) */}
        {lamps.map((x) => (
          <g key={`l${x}`}>
            <rect x={x} y={CURB - 108} width="3" height="108" fill={mix("ink", 45)} />
            <path d={`M${x + 1.5} ${CURB - 106} q14 -4 22 4`} stroke={mix("ink", 45)} strokeWidth="3" fill="none" />
            <ellipse cx={x + 23} cy={CURB - 100} rx="6" ry="3" fill={mix("ink", 45)} className="dark:hidden" />
            <ellipse cx={x + 23} cy={CURB - 100} rx="6" ry="3" fill={mix("sun-fill", 90)} className="hidden dark:inline" />
            <path d={`M${x + 17} ${CURB - 98} L${x + 4} ${CURB} L${x + 42} ${CURB} L${x + 29} ${CURB - 98} Z`} fill={mix("sun-fill", 30, "transparent")} opacity={0.5} className="hidden dark:inline" />
          </g>
        ))}

        {/* The bus, side on, heading left: a plain pale body, a grey band, dark windows, a blank sign */}
        <g>
          <path
            d={`M${BUS_X + 14} ${BUS_TOP} H${BUS_X + BUS_W - 8} Q${BUS_X + BUS_W} ${BUS_TOP} ${BUS_X + BUS_W} ${BUS_TOP + 8} V${CURB - 12} H${BUS_X} V${BUS_TOP + 16} Q${BUS_X} ${BUS_TOP} ${BUS_X + 14} ${BUS_TOP} Z`}
            fill={mix("ink", 6, "var(--surface)")}
            stroke={mix("ink", 35)}
            strokeWidth="1"
          />
          {/* Windscreen, then side windows (lit inside after dark) */}
          <path d={`M${BUS_X + 4} ${BUS_TOP + 18} Q${BUS_X + 6} ${BUS_TOP + 8} ${BUS_X + 16} ${BUS_TOP + 8} H${BUS_X + 30} V${BUS_TOP + 50} H${BUS_X + 4} Z`} fill={mix("ink", 62)} />
          {Array.from({ length: 6 }, (_, i) => {
            const x = BUS_X + 40 + i * 42;
            const door = i === 1;
            return door ? (
              <g key={`w${i}`}>
                <rect x={x} y={BUS_TOP + 10} width={34} height={CURB - BUS_TOP - 26} rx={2} fill={mix("ink", 55)} />
                <rect x={x + 16.5} y={BUS_TOP + 10} width={1} height={CURB - BUS_TOP - 26} fill={mix("ink", 20)} />
              </g>
            ) : (
              <g key={`w${i}`}>
                <rect x={x} y={BUS_TOP + 10} width={34} height={34} rx={3} fill={mix("ink", 58)} className="dark:hidden" />
                <rect x={x} y={BUS_TOP + 10} width={34} height={34} rx={3} fill={mix("sun-fill", 55)} className="hidden dark:inline" />
              </g>
            );
          })}
          {/* A blank destination sign above the windscreen, a grey band, lights */}
          <rect x={BUS_X + 6} y={BUS_TOP + 2} width={26} height={5} rx={1} fill={mix("ink", 70)} />
          <rect x={BUS_X} y={BUS_TOP + 54} width={BUS_W} height={4} fill={mix("muted", 55)} />
          <circle cx={BUS_X + 4} cy={CURB - 22} r={3} fill={mix("sun-fill", 80)} />
          <rect x={BUS_X + BUS_W - 4} y={CURB - 30} width={3} height={8} fill={mix("danger", 70)} />
          {/* Wheels */}
          {[BUS_X + 52, BUS_X + BUS_W - 56].map((cx) => (
            <g key={`wh${cx}`}>
              <circle cx={cx} cy={CURB - 10} r={13} fill={mix("ink", 75)} />
              <circle cx={cx} cy={CURB - 10} r={5} fill={mix("muted", 50)} />
            </g>
          ))}
        </g>

        {/* The near sidewalk under the footer */}
        <rect x="0" y={CURB} width={W} height="3" fill={mix("ink", 35)} />
        <rect x="0" y={CURB + 3} width={W} height={H - CURB - 3} fill={mix("muted", 24)} />
        {Array.from({ length: 30 }, (_, i) => (
          <rect key={`j${i}`} x={i * 48} y={CURB + 3} width="1" height={H - CURB - 3} fill={mix("muted", 36)} />
        ))}
      </svg>
    </div>
  );
}
