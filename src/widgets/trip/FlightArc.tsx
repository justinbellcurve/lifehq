import { PLANE_PATH } from "@/components/icons";

/*
 * Decorative dotted flight arc with a plane at its apex, sized to its container.
 * The arc stretches (preserveAspectRatio="none", non-scaling stroke keeps the dots round);
 * the plane is a separate SVG at the apex, where the arc is level, so it never skews.
 */
export function FlightArc({ muted = false }: { muted?: boolean }) {
  return (
    <div aria-hidden="true" className={`relative h-full min-h-14 w-full ${muted ? "opacity-50" : ""}`}>
      <svg className="absolute inset-0 size-full overflow-visible" viewBox="0 0 100 40" preserveAspectRatio="none">
        {/* Apex of this curve is at y = 12 of 40, i.e. 30% from the top. */}
        <path
          d="M0 38 Q50 -14 100 38"
          fill="none"
          stroke="var(--accent)"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeDasharray="0 7"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <span className="absolute bottom-0 left-0 size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full bg-accent" />
      <span className="absolute right-0 bottom-0 size-2.5 translate-x-1/2 translate-y-1/2 rounded-full border-2 border-sun bg-surface" />
      <svg className="absolute top-[30%] left-1/2 size-8 -translate-x-1/2 -translate-y-1/2" viewBox="0 0 24 24">
        {/* Halo in the card colour so the dots stop short of the plane. */}
        <path d={PLANE_PATH} fill="var(--surface)" stroke="var(--surface)" strokeWidth={4} strokeLinejoin="round" />
        <path d={PLANE_PATH} fill="var(--sun-fill)" stroke="var(--sun)" strokeWidth={0.9} strokeLinejoin="round" />
      </svg>
    </div>
  );
}
