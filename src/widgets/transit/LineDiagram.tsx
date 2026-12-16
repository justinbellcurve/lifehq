"use client";

import type { CSSProperties } from "react";
import type { TransitNetwork, TransitNetworkLine } from "@/lib/transitTypes";

interface Ctx {
  /** Children of a station, the longest way on first (the trunk); the rest are branches. */
  kids: (id: string) => string[];
  name: (id: string) => string;
  transfer: (id: string) => boolean;
  current?: string | null;
  onStation: (id: string) => void;
}

/**
 * A line as a schematic: the trunk from the hub outward, with branches indented where it splits.
 * Drawn here from the stop order (not the agency's map artwork). Tap a station to open it.
 */
export function LineDiagram({ line, net, current, onStation }: { line: TransitNetworkLine; net: TransitNetwork; current?: string | null; onStation: (id: string) => void }) {
  const tree = line.tree;
  if (!tree) return <p className="text-sm text-muted">No diagram for this line.</p>;
  const size = new Map<string, number>();
  const measure = (n: string): number => {
    const s = 1 + (tree.children[n] ?? []).reduce((a, c) => a + measure(c), 0);
    size.set(n, s);
    return s;
  };
  measure(tree.root);
  const byId = new Map(net.stations.map((s) => [s.id, s]));
  const ctx: Ctx = {
    kids: (n) => [...(tree.children[n] ?? [])].sort((a, b) => size.get(b)! - size.get(a)!),
    name: (id) => byId.get(id)?.name ?? id,
    transfer: (id) => (byId.get(id)?.lines.length ?? 0) > 1,
    current,
    onStation,
  };
  return (
    <nav aria-label={`${line.name} stations`} style={{ "--line": line.color } as CSSProperties}>
      <Path start={tree.root} ctx={ctx} />
    </nav>
  );
}

function Path({ start, ctx, branch = false }: { start: string; ctx: Ctx; branch?: boolean }) {
  const items: string[] = [];
  for (let n: string | undefined = start; n; n = ctx.kids(n)[0]) items.push(n);
  return (
    <ol className={branch ? "mt-1 ml-5" : ""}>
      {items.map((n, i) => (
        <li key={n} className="relative pl-8">
          <span aria-hidden="true" className={`absolute left-[11px] w-1.5 bg-(--line) ${i === 0 && !branch ? "top-5" : "top-0"} ${i === items.length - 1 ? "h-5" : "bottom-0"}`} />
          <span
            aria-hidden="true"
            className={`absolute top-5 -translate-y-1/2 rounded-full border-(--line) bg-bg ${ctx.transfer(n) ? "left-1 size-5 border-4" : "left-[5px] size-4 border-[3px]"}`}
          />
          <button
            type="button"
            aria-current={ctx.current === n ? "true" : undefined}
            className="flex min-h-10 w-full items-center rounded-lg px-2 text-left hover:bg-sunk focus-visible:outline-2 focus-visible:outline-accent aria-current:font-semibold"
            onClick={() => ctx.onStation(n)}
          >
            {ctx.name(n)}
            {ctx.transfer(n) && <span className="sr-only"> (change here for other lines)</span>}
          </button>
          {ctx.kids(n)
            .slice(1)
            .map((b) => (
              <div key={b}>
                <p className="ml-5 text-xs font-medium text-muted">Branch</p>
                <Path start={b} ctx={ctx} branch />
              </div>
            ))}
        </li>
      ))}
    </ol>
  );
}
