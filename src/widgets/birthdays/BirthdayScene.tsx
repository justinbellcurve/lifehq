/*
 * The Birthdays scene: a cake with candles and a few balloons at sunrise. Original, drawn in code in the
 * LifeHQ colours (forest, teal, sun), light and dark; no brands. Bottom-anchored like FitnessScene: the
 * sky, hills and ground stretch to any size; the sun, cake and balloons keep their shape, anchored
 * right (the sun behind the cake). The empty card's background and the 128px header band. The candle flames flicker gently
 * (`.bday-flame`); nothing moves with reduced motion.
 */

/**
 * The cake and balloons, in a 230×84 box whose bottom edge sits on the ground: low, so the title and the
 * pencil stay on calm sky even on a 25% card. The balloons are a cluster left of the cake.
 */
function Party({ narrow = false }: { narrow?: boolean }) {
  // Candles and flames contrast with the sun behind them: teal candles and deep orange flames with a
  // light core in light; pale candles in dark.
  const flame = (x: number, delay: string) => (
    <g key={x}>
      <rect x={x - 2.5} y="24" width="5" height="14" rx="1.5" className="fill-[#0b6a66] dark:fill-[#dfe6e2]" />
      <rect x={x - 2.5} y="28" width="5" height="2.5" className="fill-[#f4f1ea] dark:fill-[#2a9a93]" />
      <rect x={x - 2.5} y="33" width="5" height="2.5" className="fill-[#f4f1ea] dark:fill-[#2a9a93]" />
      <g className="bday-flame" style={{ animationDelay: delay, transformOrigin: `${x}px 22px`, transformBox: "view-box" }}>
        <path d={`M${x} 22 c-3 0 -4.5 -2.4 -4.5 -4.6 c0 -3.4 4.5 -8.4 4.5 -8.4 s4.5 5 4.5 8.4 c0 2.2 -1.5 4.6 -4.5 4.6 Z`} className="fill-[#d4572a] dark:fill-[#f08a4b]" />
        <path d={`M${x} 21 c-1.4 0 -2.1 -1.1 -2.1 -2.1 c0 -1.6 2.1 -3.9 2.1 -3.9 s2.1 2.3 2.1 3.9 c0 1 -.7 2.1 -2.1 2.1 Z`} className="fill-[#ffe2a6]" />
      </g>
    </g>
  );
  const balloon = (cx: number, cy: number, cls: string, string: string) => (
    <g key={cx}>
      <path d={string} fill="none" strokeWidth="1.2" className="stroke-[#2f4a46] dark:stroke-[#8aa39e]" />
      <ellipse cx={cx} cy={cy} rx="11" ry="13.5" className={cls} />
      <path d={`M${cx - 3} ${cy + 13} h6 l-3 3.5 Z`} className={cls} />
      <ellipse cx={cx - 4} cy={cy - 5} rx="2.6" ry="4.2" className="fill-white/35 dark:fill-white/20" />
    </g>
  );
  // A narrow card (under 20rem) wraps its header's buttons under the title: then only the cake, smaller,
  // so nothing sits under the pencil.
  return (
    <svg
      viewBox={narrow ? "90 4 120 80" : "0 0 230 84"}
      className={narrow ? "absolute right-3 bottom-[12px] hidden h-[48px] w-[72px] @max-xs:block" : "absolute right-3 bottom-[12px] h-[84px] w-[230px] @max-xs:hidden"}
      aria-hidden="true"
    >
      {!narrow && balloon(22, 22, "fill-[#2a9a93] dark:fill-[#3fa79e]", "M22 39 q-5 14 3 26 t0 19")}
      {!narrow && balloon(46, 15, "fill-sun-fill", "M46 32 q5 16 -2 30 t3 22")}
      {!narrow && balloon(68, 26, "fill-[#0b6a66] dark:fill-[#2f8f87]", "M68 43 q-4 12 2 22 t-1 19")}
      {/* The cake: a plate, two tiers with icing drips, three candles. */}
      <rect x="92" y="78" width="116" height="6" rx="3" className="fill-[#2f4a46] dark:fill-[#8aa39e]" />
      <rect x="100" y="57" width="100" height="21" rx="4" className="fill-[#23403c] dark:fill-[#a9bfba]" />
      <path d="M100 61 q0 -4 4 -4 h92 q4 0 4 4 v4 q-5 6 -10 0 q-5 6 -10 0 q-5 6 -10 0 q-5 6 -10 0 q-5 6 -10 0 q-5 6 -10 0 q-5 6 -10 0 q-5 6 -10 0 q-5 6 -10 0 q-5 6 -10 0 Z" className="fill-[#f4f1ea] dark:fill-[#dfe6e2]" />
      <rect x="114" y="39" width="72" height="20" rx="4" className="fill-[#0b6a66] dark:fill-[#2f8f87]" />
      <path d="M114 43 q0 -4 4 -4 h64 q4 0 4 4 v3 q-4.5 5 -9 0 q-4.5 5 -9 0 q-4.5 5 -9 0 q-4.5 5 -9 0 q-4.5 5 -9 0 q-4.5 5 -9 0 q-4.5 5 -9 0 q-4.5 5 -9 0 Z" className="fill-[#f4f1ea] dark:fill-[#dfe6e2]" />
      {[[128, 70], [150, 73], [172, 69]].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="2" className="fill-sun-fill" />
      ))}
      {flame(134, "0s")}
      {flame(150, "-0.7s")}
      {flame(166, "-1.3s")}
    </svg>
  );
}

export function BirthdayScene({ className = "absolute inset-0" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`pointer-events-none overflow-hidden ${className}`} data-scene="birthdays">
      {/* Sky: calm where the text goes, warming towards the sunrise at the horizon. */}
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,#dcefec_0%,#dcefec_38%,#f8e3cc_100%)] dark:bg-[linear-gradient(to_bottom,#1b3330_0%,#1b3330_38%,#3d382f_100%)]" />
      {/* The sun, rising behind the cake. */}
      <svg viewBox="0 0 120 120" className="absolute right-[32px] bottom-[-14px] h-[120px] w-[120px] @max-xs:right-[8px] @max-xs:bottom-[-4px] @max-xs:h-[80px] @max-xs:w-[80px]">
        <circle cx="60" cy="60" r="46" className="fill-sun-fill" opacity={0.2} />
        <circle cx="60" cy="60" r="32" className="fill-sun-fill" />
      </svg>
      <svg viewBox="0 0 816 40" preserveAspectRatio="none" className="absolute inset-x-0 bottom-[11px] h-10 w-full">
        <path d="M0 22 C 160 12, 300 20, 420 26 S 680 12, 816 20 V40 H0 Z" className="fill-[#c2ded8] dark:fill-[#22403b]" />
      </svg>
      <div className="absolute inset-x-0 bottom-0 h-[14px] bg-[#6fa39b] dark:bg-[#173430]" />
      <div className="absolute inset-x-0 bottom-[12px] h-[3px] bg-[#8fbcb5] dark:bg-[#2c4f4a]" />
      <Party />
      <Party narrow />
    </div>
  );
}
