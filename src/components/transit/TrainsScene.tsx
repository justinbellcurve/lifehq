/*
 * Behind the Transit card's GO Transit tab: a generic double-deck commuter train passing a lakeshore
 * skyline. Our own drawing, from theme tokens (a day scene in light, dusk with lit windows in dark).
 * Static and decorative; no agency logos, wordmarks or liveries (neutral silver, an amber stripe).
 * The sky is the whole card; the skyline and train sit in a band along the bottom, with the lake under
 * the card's footer, so text only ever sits on the sky or on solid buttons. The drawing is wide enough
 * (1400) never to scale up: wider cards show more city, narrow ones the middle, where the train is.
 */

const mix = (token: string, pct: number, base = "var(--bg)") => `color-mix(in oklab, var(--${token}) ${pct}%, ${base})`;

/** Deterministic 0..1, so every render draws the same city. */
const rnd = (i: number, seed: number) => {
  const x = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

const W = 1400;
const H = 200;
const TRACK = 128; // the train runs along the shore; the skyline stands behind it
const LAKE = TRACK + 6;

// Two rows of buildings: a pale far row and a nearer, darker one. [x, width, height]
const far = Array.from({ length: 52 }, (_, i) => [i * 28 - 6 + rnd(i, 1) * 8, 22 + rnd(i, 2) * 14, 16 + rnd(i, 3) * 30] as const);
const near = Array.from({ length: 37 }, (_, i) => {
  const tall = rnd(i, 7) > 0.8; // a few towers
  return [i * 38 + rnd(i, 4) * 10, 20 + rnd(i, 5) * 16, (tall ? 40 : 12) + rnd(i, 6) * (tall ? 16 : 24)] as const;
});

const CAR = 118;
const CARS = 4;

export function TrainsScene() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden" style={{ background: `linear-gradient(${mix("accent", 16)}, ${mix("sun-fill", 7)} 55%, var(--bg))` }}>
      <svg className="absolute inset-x-0 bottom-0 h-[200px] w-full" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice">
        {/* Sun by day, moon and a few stars at dusk */}
        <circle cx="800" cy="78" r="18" fill={mix("sun-fill", 45)} className="dark:hidden" />
        <g className="hidden dark:inline">
          <circle cx="800" cy="74" r="10" fill={mix("ink", 70)} />
          <circle cx="805" cy="71" r="9" fill={mix("accent", 16)} />
        </g>

        {/* Skyline */}
        {far.map(([x, w, h], i) => (
          <rect key={`f${i}`} x={x} y={TRACK - h - 14} width={w} height={h + 14} fill={mix("muted", 16)} className="dark:hidden" />
        ))}
        {far.map(([x, w, h], i) => (
          <rect key={`fd${i}`} x={x} y={TRACK - h - 14} width={w} height={h + 14} fill={mix("accent", 10, mix("muted", 14))} className="hidden dark:inline" />
        ))}
        {near.map(([x, w, h], i) => (
          <g key={`n${i}`}>
            <rect x={x} y={TRACK - h} width={w} height={h} fill={mix("muted", 30)} className="dark:hidden" />
            <rect x={x} y={TRACK - h} width={w} height={h} fill={mix("muted", 26, "#000")} opacity={0.35} className="hidden dark:inline" />
            {/* Lit windows at dusk */}
            {Array.from({ length: Math.floor(h / 9) }, (_, r) =>
              Array.from({ length: Math.floor(w / 7) }, (_, c) =>
                rnd(i * 31 + r * 7 + c, 11) > 0.62 ? (
                  <rect key={`${r}-${c}`} x={x + 3 + c * 7} y={TRACK - h + 4 + r * 9} width={2.5} height={3} fill={mix("sun-fill", 75)} className="hidden dark:inline" />
                ) : null,
              ),
            )}
          </g>
        ))}

        {/* Embankment and track, then the lake (under the footer), with a few glints */}
        <rect x="0" y={TRACK} width={W} height={LAKE - TRACK} fill={mix("muted", 40)} />
        <rect x="0" y={TRACK} width={W} height={1.5} fill={mix("ink", 45)} />
        <rect x="0" y={LAKE} width={W} height={H - LAKE} fill={mix("accent", 30)} />
        {Array.from({ length: 24 }, (_, i) => (
          <rect key={`w${i}`} x={rnd(i, 12) * (W - 40)} y={LAKE + 8 + rnd(i, 13) * 54} width={12 + rnd(i, 14) * 26} height={1.2} rx={0.6} fill={mix("bg", 70, "var(--accent)")} opacity={0.7} />
        ))}

        {/* The train: a cab car leading three coaches, double-deck, heading left */}
        <g transform={`translate(${W / 2 - 230} ${TRACK - 42})`}>
          {Array.from({ length: CARS }, (_, i) => {
            const x = i * (CAR + 3);
            const cab = i === 0;
            const body = cab ? `M${x + 18} 0 H${x + CAR} V36 H${x} V18 Q${x + 2} 3 ${x + 18} 0 Z` : `M${x} 2 Q${x} 0 ${x + 4} 0 H${x + CAR - 4} Q${x + CAR} 0 ${x + CAR} 2 V36 H${x} Z`;
            return (
              <g key={i}>
                <path d={body} fill={mix("ink", 8)} stroke={mix("ink", 35)} strokeWidth={1} className="dark:hidden" />
                <path d={body} fill={mix("ink", 34)} className="hidden dark:inline" />
                {/* Upper and lower rows of windows */}
                {[5, 19].map((y, row) =>
                  Array.from({ length: 8 }, (_, k) => {
                    const wx = x + (cab ? 30 : 8) + k * ((CAR - (cab ? 38 : 16)) / 8);
                    return (
                      <g key={`${row}-${k}`}>
                        <rect x={wx} y={y} width={9} height={7} rx={1.5} fill={mix("ink", 62)} className="dark:hidden" />
                        <rect x={wx} y={y} width={9} height={7} rx={1.5} fill={mix("sun-fill", 70)} className="hidden dark:inline" />
                      </g>
                    );
                  }),
                )}
                {cab && <path d={`M${x + 4} 17 Q${x + 6} 6 ${x + 18} 4 H${x + 24} V15 Z`} fill={mix("ink", 70)} />}
                {/* Amber stripe */}
                <rect x={cab ? x + 1 : x} y={29} width={cab ? CAR - 1 : CAR} height={2.5} fill={mix("sun-fill", 90)} />
                {/* Bogies */}
                {[14, CAR - 14].map((bx) => (
                  <g key={bx} fill={mix("ink", 75)}>
                    <rect x={x + bx - 10} y={36} width={20} height={3} rx={1} />
                    <circle cx={x + bx - 5} cy={39} r={2.5} />
                    <circle cx={x + bx + 5} cy={39} r={2.5} />
                  </g>
                ))}
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}
