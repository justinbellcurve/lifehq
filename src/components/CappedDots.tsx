/**
 * A slideshow position that never grows: one dot per item up to 4; from 5, the first two, an
 * ellipsis and the last two (the ellipsis lights up for any item in the middle), so the width stays
 * the same while cycling. Display only (arrows do the moving): hidden from screen readers, which
 * get "Toronto, 3 of 7" instead. 8px dots in the current text colour, shadowed for photos.
 */
export function CappedDots({ items, index }: { items: string[]; index: number }) {
  const n = items.length;
  const dot = (i: number) => <Dot key={i} on={i === index} />;
  const middle = index >= 2 && index <= n - 3;
  return (
    <span className="inline-flex shrink-0 items-center">
      <span aria-hidden="true" className="flex items-center gap-[3px] px-0.5">
        {n <= 4 ? (
          items.map((_, i) => dot(i))
        ) : (
          <>
            {dot(0)}
            {dot(1)}
            <span className="flex items-center gap-px">
              <Dot on={middle} small />
              <Dot on={middle} small />
              <Dot on={middle} small />
            </span>
            {dot(n - 2)}
            {dot(n - 1)}
          </>
        )}
      </span>
      <span className="sr-only" aria-live="polite">
        {items[index]}, {index + 1} of {n}
      </span>
    </span>
  );
}

function Dot({ on, small = false }: { on: boolean; small?: boolean }) {
  return (
    <span
      className={`${small ? "size-[3px]" : "size-2"} rounded-full shadow-[0_0_3px_rgb(0_0_0/0.45)] transition-colors ${on ? "bg-ink" : "bg-ink/40"}`}
    />
  );
}
