/*
 * The Fitness scene: a dumbbell resting on the horizon with the sun rising behind it (an echo of the
 * LifeHQ logo), a kettlebell and a bench beside it. Original, drawn in code in the LifeHQ colours
 * (forest, teal, sun), light and dark; no brands. Bottom-anchored like NewsScene: the sky, hills and
 * ground stretch to any size; the sun and the gym kit keep their shape, anchored right. Used as the
 * empty card's background and as the 128px header band. Static (nothing to stop for reduced motion).
 */

/** The kit, in a 280×100 box whose bottom edge sits on the ground. */
function Kit() {
  return (
    <svg viewBox="0 0 280 100" className="absolute right-3 bottom-[12px] h-[100px] w-[280px]" aria-hidden="true">
      {/* Bench: a teal pad on two legs with feet. */}
      <rect x="12" y="68" width="88" height="10" rx="4" className="fill-[#0b6a66] dark:fill-[#2f8f87]" />
      <rect x="16" y="66" width="80" height="3" rx="1.5" className="fill-[#2a9a93] dark:fill-[#4cb2a8]" />
      {[24, 82].map((x) => (
        <g key={x} className="fill-[#2f4a46] dark:fill-[#8aa39e]">
          <rect x={x} y="78" width="6" height="20" />
          <rect x={x - 6} y="96" width="18" height="4" rx="2" />
        </g>
      ))}
      {/* Dumbbell, resting on its plates, centred on the sun. */}
      <g className="fill-[#23403c] dark:fill-[#a9bfba]">
        <rect x="132" y="84" width="76" height="6" rx="3" />
        <rect x="140" y="70" width="11" height="30" rx="2.5" />
        <rect x="151" y="76" width="7" height="18" rx="2" />
        <rect x="189" y="70" width="11" height="30" rx="2.5" />
        <rect x="182" y="76" width="7" height="18" rx="2" />
      </g>
      {/* Kettlebell: a round body with a handle and a flat base. */}
      <path d="M240 79 q0 -17 11 -17 q11 0 11 17" fill="none" strokeWidth="5" strokeLinecap="round" className="stroke-[#23403c] dark:stroke-[#a9bfba]" />
      <path d="M251 72 a15 15 0 0 1 11.5 24.6 L262 100 h-22 l-.5 -3.4 A15 15 0 0 1 251 72 Z" className="fill-[#23403c] dark:fill-[#a9bfba]" />
      <ellipse cx="246" cy="82" rx="3" ry="5" className="fill-white/20 dark:fill-black/15" />
    </svg>
  );
}

export function FitnessScene({ className = "absolute inset-0" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`pointer-events-none overflow-hidden ${className}`} data-scene="fitness">
      {/* Sky: calm where the text goes, warming towards the sunrise at the horizon. */}
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,#dcefec_0%,#dcefec_38%,#f8e3cc_100%)] dark:bg-[linear-gradient(to_bottom,#1b3330_0%,#1b3330_38%,#3d382f_100%)]" />
      {/* The sun, rising behind the dumbbell (its centre is 122px from the right edge, like the dumbbell). */}
      <svg viewBox="0 0 120 120" className="absolute right-[62px] bottom-[-10px] h-[120px] w-[120px]">
        <circle cx="60" cy="60" r="44" className="fill-sun-fill" opacity={0.2} />
        <circle cx="60" cy="60" r="30" className="fill-sun-fill" />
      </svg>
      <svg viewBox="0 0 816 40" preserveAspectRatio="none" className="absolute inset-x-0 bottom-[11px] h-10 w-full">
        <path d="M0 24 C 140 12, 280 18, 400 26 S 660 14, 816 22 V40 H0 Z" className="fill-[#c2ded8] dark:fill-[#22403b]" />
      </svg>
      {/* The ground: a lighter edge on a darker strip. */}
      <div className="absolute inset-x-0 bottom-0 h-[14px] bg-[#6fa39b] dark:bg-[#173430]" />
      <div className="absolute inset-x-0 bottom-[12px] h-[3px] bg-[#8fbcb5] dark:bg-[#2c4f4a]" />
      <Kit />
    </div>
  );
}
