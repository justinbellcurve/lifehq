import type { ReactNode, SVGProps } from "react";
import type { Sport } from "@/lib/sportsModel";

/*
 * Line illustrations of each sport's gear for the team card's backdrop, in the app's stroke style
 * (round caps, currentColor). Decorative. CFL uses the football.
 */

type Props = SVGProps<SVGSVGElement> & { sport: Sport };

const ART: Record<Sport, ReactNode> = {
  hockey: (
    <>
      {/* Stick: shaft down to a curved blade, tape near the end. */}
      <path d="M40 10 92 86q4 7 12 7h46q8 0 8-7v-3q0-5-6-5h-40q-6 0-9-4L52 6Z" />
      <path d="M118 93V78M128 93V78M138 93V78" opacity="0.6" />
      {/* Puck. */}
      <ellipse cx="165" cy="104" rx="20" ry="6.5" />
      <path d="M145 104v6a20 6.5 0 0 0 40 0v-6" />
    </>
  ),
  baseball: (
    <>
      {/* Bat: knob, handle, barrel. */}
      <path d="M30 104a6 6 0 0 1 4-9l70-52q14-11 27-18t18 1q4 7-4 17t-21 22l-65 58a6 6 0 0 1-9 4Z" />
      <path d="M42 98l7 7" />
      {/* Ball with seams. */}
      <circle cx="160" cy="88" r="24" />
      <path d="M143 71q9 17 0 34M177 71q-9 17 0 34" />
      <path d="M147 76l4-1M148 83h4M148 90l4 1M148 97l4 2M173 76l-4-1M172 83h-4M172 90l-4 1M172 97l-4 2" opacity="0.6" />
    </>
  ),
  basketball: (
    <>
      <circle cx="110" cy="62" r="46" />
      <path d="M64 62h92M110 16v92" />
      <path d="M78 29q18 33 0 66M142 29q-18 33 0 66" />
    </>
  ),
  football: (
    <>
      {/* Ball on a slant, with laces and stripes. */}
      <g transform="rotate(-24 110 62)">
        <path d="M46 62Q78 22 110 22T174 62Q142 102 110 102T46 62Z" />
        <path d="M86 62h48" />
        <path d="M92 55v14M101 55v14M110 55v14M119 55v14M128 55v14" />
        <path d="M66 46q-6 16 0 32M154 46q6 16 0 32" opacity="0.6" />
      </g>
    </>
  ),
  soccer: (
    <>
      <circle cx="110" cy="62" r="46" />
      {/* Centre pentagon and the seams out to the edge patches. */}
      <path d="M110 44l17 12-6.5 20h-21L93 56Z" />
      <path d="M110 44V24M127 56l18-7M120.5 76l12 16M99.5 76l-12 16M93 56l-18-7" />
      <path d="M95 18l15 6 15-6M152 40l-7 9 9 14M140 100l-7-8-12 6M80 100l7-8 12 6M68 40l7 9-9 14" opacity="0.6" />
    </>
  ),
};

export function SportArt({ sport, ...props }: Props) {
  return (
    <svg
      viewBox="0 0 220 124"
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {ART[sport]}
    </svg>
  );
}
