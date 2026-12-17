/*
 * Behind the Transit card's VIA Rail tab: a generic long-distance train winding through mountains and
 * a forest. Our own drawing, from theme tokens (a clear day in light, a moonlit night with lit windows
 * in dark). Static and decorative; no logos, wordmarks or real liveries (a plain dark-green train with
 * a cream band). Like the other scenes, the sky is the whole card and the drawing sits in a band along
 * the bottom, so text only ever sits on the sky or on solid buttons. Wide enough (1400) never to scale up.
 */

const mix = (token: string, pct: number, base = "var(--bg)") => `color-mix(in oklab, var(--${token}) ${pct}%, ${base})`;

/** Deterministic 0..1, so every render draws the same landscape. */
const rnd = (i: number, seed: number) => {
  const x = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

const W = 1400;
const H = 210;
const TRACK = 150;

/** A ridge line as a path: peaks every `step`, heights from `lo` to `hi` above `base`. */
function ridge(seed: number, step: number, base: number, lo: number, hi: number) {
  let d = `M0 ${H} L0 ${base}`;
  for (let x = 0, i = 0; x <= W + step; x += step, i++) {
    const peak = base - (lo + rnd(i, seed) * (hi - lo));
    d += ` L${x + step * 0.5} ${peak} L${x + step} ${base - lo * 0.4 - rnd(i, seed + 1) * lo * 0.4}`;
  }
  return `${d} L${W} ${H} Z`;
}

const FAR = ridge(1, 150, TRACK - 30, 50, 100);
const MIDDLE = ridge(3, 95, TRACK - 12, 24, 58);
// Snow on the far peaks: the same ridge, clipped to its top.
const trees = Array.from({ length: 70 }, (_, i) => [i * 20.5 + rnd(i, 5) * 10, 16 + rnd(i, 6) * 18] as const);

const CAR = 104;
const CARS = 6;

export function IntercityScene() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden" style={{ background: `linear-gradient(${mix("accent", 14)}, ${mix("good", 6)} 60%, var(--bg))` }}>
      <svg className="absolute inset-x-0 bottom-0 h-[210px] w-full" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice">
        <defs>
          <clipPath id="intercity-snow">
            <rect x="0" y="0" width={W} height={TRACK - 92} />
          </clipPath>
        </defs>

        {/* Sun by day; moon and stars at night */}
        <circle cx="560" cy="46" r="16" fill={mix("sun-fill", 45)} className="dark:hidden" />
        <g className="hidden dark:inline">
          <circle cx="560" cy="42" r="10" fill={mix("ink", 70)} />
          <circle cx="565" cy="39" r="9" fill={mix("accent", 14)} />
          {Array.from({ length: 18 }, (_, i) => (
            <circle key={i} cx={rnd(i, 21) * W} cy={6 + rnd(i, 22) * 40} r={0.9} fill={mix("ink", 60)} />
          ))}
        </g>

        {/* Far mountains with snow, then nearer hills */}
        <path d={FAR} fill={mix("muted", 22)} className="dark:hidden" />
        <path d={FAR} fill={mix("accent", 12, mix("muted", 18))} className="hidden dark:inline" />
        <path d={FAR} fill={mix("bg", 92, "#fff")} clipPath="url(#intercity-snow)" className="dark:hidden" />
        <path d={FAR} fill={mix("ink", 40)} clipPath="url(#intercity-snow)" className="hidden dark:inline" />
        <path d={MIDDLE} fill={mix("good", 26, mix("muted", 24))} className="dark:hidden" />
        <path d={MIDDLE} fill={mix("good", 14, mix("muted", 10, "#000"))} opacity={0.55} className="hidden dark:inline" />

        {/* Forest behind the track */}
        {trees.map(([x, h], i) => (
          <g key={i}>
            <path d={`M${x} ${TRACK} l${h * 0.32} -${h} l${h * 0.32} ${h} Z`} fill={mix("good", 55, mix("ink", 30))} className="dark:hidden" />
            <path d={`M${x} ${TRACK} l${h * 0.32} -${h} l${h * 0.32} ${h} Z`} fill={mix("good", 25, "#000")} opacity={0.7} className="hidden dark:inline" />
          </g>
        ))}

        {/* Ballast and rails, then the ground under the card's footer */}
        <rect x="0" y={TRACK} width={W} height={H - TRACK} fill={mix("muted", 36)} />
        <rect x="0" y={TRACK} width={W} height={1.5} fill={mix("ink", 45)} />
        <rect x="0" y={TRACK + 8} width={W} height={H - TRACK - 8} fill={mix("good", 30, mix("muted", 30))} />

        {/* The train: a locomotive and five coaches, one with a raised dome, heading left */}
        <g transform={`translate(${W / 2 - 300} ${TRACK - 34})`}>
          {Array.from({ length: CARS }, (_, i) => {
            const x = i * (CAR + 3);
            const loco = i === 0;
            const dome = i === 3;
            const body = loco
              ? `M${x + 16} 2 H${x + CAR} V30 H${x} V16 Q${x + 2} 4 ${x + 16} 2 Z`
              : `M${x} 4 Q${x} 2 ${x + 4} 2 H${x + CAR - 4} Q${x + CAR} 2 ${x + CAR} 4 V30 H${x} Z`;
            return (
              <g key={i}>
                {dome && <path d={`M${x + 30} 4 Q${x + 34} -8 ${x + 46} -9 H${x + 66} Q${x + 76} -8 ${x + 78} 4 Z`} fill={mix("accent", 30, mix("ink", 30))} />}
                <path d={body} fill={mix("good", 40, mix("ink", 50))} className="dark:hidden" />
                <path d={body} fill={mix("good", 25, mix("ink", 30))} className="hidden dark:inline" />
                {/* A cream band, and a row of windows in it */}
                <rect x={loco ? x + 2 : x} y={11} width={loco ? CAR - 2 : CAR} height={10} fill={mix("sun-fill", 20, "#f3ead2")} opacity={0.9} />
                {!loco &&
                  Array.from({ length: 9 }, (_, k) => (
                    <g key={k}>
                      <rect x={x + 7 + k * 10.6} y={12.5} width={7} height={7} rx={1.2} fill={mix("ink", 60)} className="dark:hidden" />
                      <rect x={x + 7 + k * 10.6} y={12.5} width={7} height={7} rx={1.2} fill={mix("sun-fill", 75)} className="hidden dark:inline" />
                    </g>
                  ))}
                {loco && <path d={`M${x + 3} 15 Q${x + 5} 7 ${x + 15} 5 H${x + 22} V14 Z`} fill={mix("ink", 75)} />}
                {/* Bogies */}
                {[13, CAR - 13].map((bx) => (
                  <g key={bx} fill={mix("ink", 75)}>
                    <rect x={x + bx - 10} y={30} width={20} height={3} rx={1} />
                    <circle cx={x + bx - 5} cy={33} r={2.5} />
                    <circle cx={x + bx + 5} cy={33} r={2.5} />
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
