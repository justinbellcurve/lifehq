"use client";

import { useLayoutEffect, useRef, useState } from "react";

const DOT = 24; // px per tap target

interface Props {
  label: string;
  items: string[];
  index: number;
  onPick: (i: number) => void;
  /**
   * Opt in to a sliding window: on a narrow card (container under 24rem) at most this many dots, and on
   * any card no more than fit on one line. The window follows the current item and keeps its width while
   * cycling; an end dot shrinks when there are more that way.
   */
  windowed?: number;
}

/**
 * Which item of a slideshow is showing; tap one to jump to it. 24px targets around 8px dots,
 * in the current text colour (light over photos) with a soft shadow so they show on any image.
 */
export function SlideDots({ windowed, ...props }: Props) {
  if (windowed) return <WindowedDots {...props} max={windowed} />;
  return (
    <div role="group" aria-label={props.label} className="-mr-1.5 flex shrink-0 flex-wrap justify-end">
      {props.items.map((_, i) => (
        <Dot key={i} i={i} {...props} />
      ))}
    </div>
  );
}

function WindowedDots({ max, ...props }: Omit<Props, "windowed"> & { max: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const n = props.items.length;
  // How many dots fit in the space the footer leaves (the wrapper grows into it, whatever it holds).
  const [fit, setFit] = useState(n);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setFit(Math.max(1, Math.floor(el.clientWidth / DOT)));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className="-mx-1.5 flex min-w-0 flex-1 justify-center overflow-hidden">
      <Window {...props} size={Math.min(n, max, fit)} className="hidden @max-[24rem]:flex" />
      <Window {...props} size={Math.min(n, fit)} className="flex @max-[24rem]:hidden" />
    </div>
  );
}

function Window({ size, className, ...props }: Omit<Props, "windowed"> & { size: number; className: string }) {
  const n = props.items.length;
  const start = Math.min(Math.max(props.index - Math.floor(size / 2), 0), n - size);
  const end = start + size;
  return (
    <div role="group" aria-label={props.label} className={className}>
      {Array.from({ length: size }, (_, k) => {
        const i = start + k;
        const fades = (k === 0 && start > 0) || (k === size - 1 && end < n);
        return <Dot key={i} i={i} small={fades} {...props} />;
      })}
    </div>
  );
}

function Dot({ i, items, index, onPick, small = false }: Omit<Props, "windowed" | "label"> & { i: number; small?: boolean }) {
  return (
    <button
      type="button"
      className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-accent"
      aria-label={`Show ${items[i]} (${i + 1} of ${items.length})`}
      aria-current={i === index ? "true" : undefined}
      onClick={(e) => {
        e.stopPropagation(); // don't also open the card's trip
        onPick(i);
      }}
    >
      <span
        className={`rounded-full shadow-[0_0_3px_rgb(0_0_0/0.45)] transition-[background-color,width,height] ${small ? "size-1.5" : "size-2"} ${i === index ? "bg-ink" : "bg-ink/40"}`}
      />
    </button>
  );
}
