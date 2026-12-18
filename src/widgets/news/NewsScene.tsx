/*
 * The News scene: a windowsill at sunrise with a folded newspaper, an open book and a coffee cup
 * with a little steam. Original, drawn in code, in the LifeHQ colours (forest, teal, sun), light and
 * dark; no outlet logos or real paper names. Bottom-anchored layers, like CheckInScene: the sky,
 * hills and sill stretch to any size; the sun and the still life keep their shape, anchored right.
 * Used as the empty card's background, the 128px header band, and (cropped) the fallback thumbnail.
 * The steam drifts (`.news-steam`, none with reduced motion, none in thumbnails).
 */

const STEAM = ["M200 70 c-5 -6 5 -10 0 -16 c-5 -6 5 -10 0 -15", "M208 72 c-5 -6 5 -10 0 -16 c-5 -6 5 -9 0 -13", "M216 70 c-5 -6 5 -10 0 -16 c-5 -6 5 -10 0 -14"];

/** The still life, in a 240×104 box whose bottom edge sits on the sill. */
function StillLife({ still }: { still: boolean }) {
  return (
    <svg viewBox="0 0 240 104" className="absolute right-3 bottom-[17px] h-[104px] w-[240px]" aria-hidden="true">
      {/* Folded newspaper, lying flat: top face, fold, a photo block and headline lines (no text). */}
      <path d="M8 104 L98 104 L108 84 L20 84 Z" className="fill-[#f5f1e8] dark:fill-[#c9d2cf]" />
      <path d="M8 104 L98 104 L98 106 L8 106 Z" className="fill-[#d9d2c3] dark:fill-[#93a29e]" />
      <path d="M53 104 L64 84" strokeWidth="1" className="stroke-[#d6cfbf] dark:stroke-[#9aa8a4]" />
      <path d="M22 99 L46 99 L50 90 L27 90 Z" className="fill-[#8fbcb5] dark:fill-[#4f8a83]" />
      {[0, 1, 2].map((i) => (
        <path key={i} d={`M${60 + i * 2} ${99 - i * 4} h${26 - i * 2}`} strokeWidth="1.6" strokeLinecap="round" className="stroke-[#a7b3af] dark:stroke-[#6f7f7b]" />
      ))}
      {/* Open book: teal cover, two curved pages with lines. */}
      <path d="M112 101 Q131 95 148 103 Q165 95 184 101 L184 105 Q165 99 148 107 Q131 99 112 105 Z" className="fill-[#0b7a75] dark:fill-[#2f8f87]" />
      <path d="M148 101 Q132 92 115 97 L115 72 Q132 67 148 76 Z" className="fill-[#fbf8f1] dark:fill-[#d5ddda]" />
      <path d="M148 101 Q164 92 181 97 L181 72 Q164 67 148 76 Z" className="fill-[#f3efe5] dark:fill-[#c3ccc9]" />
      {[0, 1, 2, 3].map((i) => (
        <g key={i} strokeWidth="1.2" strokeLinecap="round" className="stroke-[#b4bfbb] dark:stroke-[#7d8d89]">
          <path d={`M120 ${78 + i * 5} Q131 ${75 + i * 5} 143 ${80 + i * 5}`} fill="none" />
          <path d={`M153 ${80 + i * 5} Q165 ${75 + i * 5} 176 ${78 + i * 5}`} fill="none" />
        </g>
      ))}
      {/* Coffee cup on a saucer, and its steam. */}
      <ellipse cx="208" cy="103" rx="20" ry="3" className="fill-[#e6ddcd] dark:fill-[#8e9c98]" />
      <path d="M224 84 q10 0 10 7 q0 7 -10 7" fill="none" strokeWidth="3.5" className="stroke-sun-fill" />
      <path d="M192 77 h32 v20 q0 6 -6 6 h-20 q-6 0 -6 -6 Z" className="fill-sun-fill" />
      <ellipse cx="208" cy="77" rx="16" ry="2.6" className="fill-[#7a5238] dark:fill-[#5a3a28]" />
      <g fill="none" strokeWidth="2" strokeLinecap="round" className="stroke-[#13201e]/30 dark:stroke-[#e3ebe9]/45">
        {STEAM.map((d, i) => (
          <path key={d} d={d} className={still ? undefined : "news-steam"} style={still ? undefined : { animationDelay: `${i * 1.1}s` }} />
        ))}
      </g>
    </svg>
  );
}

export function NewsScene({ still = false, className = "absolute inset-0" }: { still?: boolean; className?: string }) {
  return (
    <div aria-hidden="true" className={`pointer-events-none overflow-hidden ${className}`} data-scene="news">
      {/* Sky: calm teal where the text goes, warming towards the sunrise at the sill. */}
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,#dcefec_0%,#dcefec_40%,#f7e6d2_100%)] dark:bg-[linear-gradient(to_bottom,#1d3431_0%,#1d3431_40%,#3c3a33_100%)]" />
      <svg viewBox="0 0 96 96" className="absolute right-[200px] bottom-[14px] h-24 w-24">
        <circle cx="48" cy="58" r="34" className="fill-sun-fill" opacity={0.22} />
        <circle cx="48" cy="58" r="22" className="fill-sun-fill" />
      </svg>
      <svg viewBox="0 0 816 40" preserveAspectRatio="none" className="absolute inset-x-0 bottom-[21px] h-10 w-full">
        <path d="M0 26 C 120 10, 260 14, 380 24 S 640 12, 816 22 V40 H0 Z" className="fill-[#c4e0da] dark:fill-[#22423d]" />
      </svg>
      {/* The sill: a lighter lip on a darker face. */}
      <div className="absolute inset-x-0 bottom-0 h-[22px] bg-[#6fa39b] dark:bg-[#183430]" />
      <div className="absolute inset-x-0 bottom-[17px] h-[5px] bg-[#8fbcb5] dark:bg-[#2c4f4a]" />
      <StillLife still={still} />
    </div>
  );
}

/**
 * A crop of the scene for a headline without a usable image: the book and the cup, scaled to the
 * box. The box sets --k (box size / 100px), e.g. `size-16 [--k:0.64] @sm:size-[72px] @sm:[--k:0.72]`.
 */
export function SceneTile({ className }: { className: string }) {
  return (
    <span aria-hidden="true" className={`relative block shrink-0 overflow-hidden rounded-xl ${className}`}>
      <span className="absolute right-0 bottom-0 block h-32 w-60 origin-bottom-right" style={{ scale: "var(--k)" }}>
        <NewsScene still />
      </span>
    </span>
  );
}
