"use client";

/**
 * Which item of a slideshow is showing; tap one to jump to it. 24px targets around 8px dots,
 * in the current text colour (light over photos) with a soft shadow so they show on any image.
 */
export function SlideDots({ label, items, index, onPick }: { label: string; items: string[]; index: number; onPick: (i: number) => void }) {
  return (
    <div role="group" aria-label={label} className="-mr-1.5 flex shrink-0 flex-wrap justify-end">
      {items.map((name, i) => (
        <button
          key={i}
          type="button"
          className="grid size-6 cursor-pointer place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-accent"
          aria-label={`Show ${name} (${i + 1} of ${items.length})`}
          aria-current={i === index ? "true" : undefined}
          onClick={(e) => {
            e.stopPropagation(); // don't also open the card's trip
            onPick(i);
          }}
        >
          <span
            className={`size-2 rounded-full shadow-[0_0_3px_rgb(0_0_0/0.45)] transition-colors ${i === index ? "bg-ink" : "bg-ink/40"}`}
          />
        </button>
      ))}
    </div>
  );
}
