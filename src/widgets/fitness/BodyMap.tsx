import type { BodyPart } from "@/lib/exerciseMap";

/*
 * Our own body map: a simple front and back figure, drawn in code in the LifeHQ colours, with the
 * worked muscles filled (primary in full teal, secondary lighter). One image for screen readers, with
 * the muscles in its label; the same lists are shown as text beside it.
 */

type Shape = { part: BodyPart; d?: string; e?: [cx: number, cy: number, rx: number, ry: number] };

/** One figure's outline, centred on x = 50 in a 100-wide box. */
const SILHOUETTE = [
  "M50 6a10 10 0 1 1 0 20a10 10 0 1 1 0-20Z", // head
  "M46 26h8v7h-8Z", // neck
  "M30 36Q50 30 70 36L66 92H34Z", // torso
  "M30 37L22 40L18 70L25 71L31 48Z M70 37L78 40L82 70L75 71L69 48Z", // upper arms
  "M18 71L14 100L20 101L25 72Z M82 71L86 100L80 101L75 72Z", // forearms
  "M34 92H66L64 106L50 108L36 106Z", // hips
  "M36 104L49 107L47 146L38 146Z M64 104L51 107L53 146L62 146Z", // thighs
  "M38 148H47L46 184L40 184Z M62 148H53L54 184L60 184Z", // shins
];

const FRONT: Shape[] = [
  { part: "Shoulders", e: [31, 41, 6, 6] },
  { part: "Shoulders", e: [69, 41, 6, 6] },
  { part: "Chest", e: [42, 48, 8, 6] },
  { part: "Chest", e: [58, 48, 8, 6] },
  { part: "Biceps", e: [24, 55, 3.5, 8] },
  { part: "Biceps", e: [76, 55, 3.5, 8] },
  { part: "Forearms", e: [19.5, 85, 3, 10] },
  { part: "Forearms", e: [80.5, 85, 3, 10] },
  { part: "Core", d: "M43 58h14v30a3 3 0 0 1-3 3h-8a3 3 0 0 1-3-3Z" },
  { part: "Quads", e: [42.5, 125, 5, 16] },
  { part: "Quads", e: [57.5, 125, 5, 16] },
  { part: "Calves", e: [43, 165, 3, 11] },
  { part: "Calves", e: [57, 165, 3, 11] },
];

const BACK: Shape[] = [
  { part: "Shoulders", e: [31, 41, 6, 6] },
  { part: "Shoulders", e: [69, 41, 6, 6] },
  { part: "Back", d: "M35 40Q50 35 65 40L62 76Q50 82 38 76Z" },
  { part: "Triceps", e: [24, 55, 3.5, 8] },
  { part: "Triceps", e: [76, 55, 3.5, 8] },
  { part: "Forearms", e: [19.5, 85, 3, 10] },
  { part: "Forearms", e: [80.5, 85, 3, 10] },
  { part: "Core", d: "M44 78h12v12h-12Z" },
  { part: "Glutes", e: [43, 99, 7, 7] },
  { part: "Glutes", e: [57, 99, 7, 7] },
  { part: "Hamstrings", e: [42.5, 127, 5, 15] },
  { part: "Hamstrings", e: [57.5, 127, 5, 15] },
  { part: "Calves", e: [43, 163, 4, 11] },
  { part: "Calves", e: [57, 163, 4, 11] },
];

const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : (xs[0] ?? ""));

export function bodyMapLabel(primary: BodyPart[], secondary: BodyPart[]): string {
  if (!primary.length && !secondary.length) return "Body map: no specific muscles listed";
  return [`Body map. Works ${list(primary) || "no main muscle"}`, secondary.length ? `; also ${list(secondary)}` : "", "."].join("");
}

function Figure({ shapes, x, primary, secondary }: { shapes: Shape[]; x: number; primary: BodyPart[]; secondary: BodyPart[] }) {
  const cls = (p: BodyPart) => (primary.includes(p) ? "fill-accent" : secondary.includes(p) ? "fill-accent/40" : "fill-ink/[0.07] dark:fill-white/[0.08]");
  return (
    <g transform={`translate(${x} 0)`}>
      {SILHOUETTE.map((d) => (
        <path key={d} d={d} className="fill-[#d9e6e3] dark:fill-[#2a3d3a]" />
      ))}
      {shapes.map((s, i) =>
        s.e ? (
          <ellipse key={i} data-part={s.part} cx={s.e[0]} cy={s.e[1]} rx={s.e[2]} ry={s.e[3]} className={cls(s.part)} />
        ) : (
          <path key={i} data-part={s.part} d={s.d} className={cls(s.part)} />
        ),
      )}
    </g>
  );
}

export function BodyMap({ primary, secondary }: { primary: BodyPart[]; secondary: BodyPart[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3" data-body-map>
      <svg viewBox="0 0 208 200" className="h-[200px] w-[208px] shrink-0" role="img" aria-label={bodyMapLabel(primary, secondary)}>
        <Figure shapes={FRONT} x={0} primary={primary} secondary={secondary} />
        <Figure shapes={BACK} x={108} primary={primary} secondary={secondary} />
        <text x="50" y="198" textAnchor="middle" className="fill-muted text-[10px]" aria-hidden="true">
          Front
        </text>
        <text x="158" y="198" textAnchor="middle" className="fill-muted text-[10px]" aria-hidden="true">
          Back
        </text>
      </svg>
      <dl className="grid min-w-0 gap-2 text-sm" aria-hidden="true">
        <div className="grid gap-0.5">
          <dt className="flex items-center gap-2 font-medium">
            <span className="size-3 rounded-full bg-accent" /> Primary
          </dt>
          <dd className="text-muted">{primary.join(", ") || "None listed"}</dd>
        </div>
        {secondary.length > 0 && (
          <div className="grid gap-0.5">
            <dt className="flex items-center gap-2 font-medium">
              <span className="size-3 rounded-full bg-accent/40" /> Secondary
            </dt>
            <dd className="text-muted">{secondary.join(", ")}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}
