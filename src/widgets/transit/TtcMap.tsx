"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { MinusIcon, PlusIcon } from "@/components/icons";
import type { TransitNetwork } from "@/lib/transitTypes";
import type { LineAlert } from "@/lib/ttcModel";

/*
 * Our own map of the rapid transit lines, drawn from the stations' coordinates (no official map
 * artwork): drag to pan, pinch or scroll to zoom, the ± buttons, and every station is a button
 * (tap, or Tab + Enter). Closures in current alerts are dashed grey; stations with an alert get a ring.
 */

const MAP = 1000; // map units across
const PAD = 28; // px around the fitted map

interface View {
  s: number;
  tx: number;
  ty: number;
}

export function TtcMap({
  net,
  alerts,
  current,
  onStation,
}: {
  net: TransitNetwork;
  alerts: (LineAlert & { timing: string })[];
  current: string | null;
  onStation: (id: string) => void;
}) {
  // Project lat/lon to map units (equirectangular around the network's middle latitude, north up).
  const geo = useMemo(() => {
    const lats = net.stations.map((s) => s.lat);
    const lons = net.stations.map((s) => s.lon);
    const k = Math.cos(((Math.min(...lats) + Math.max(...lats)) / 2) * (Math.PI / 180));
    const minLon = Math.min(...lons);
    const maxLat = Math.max(...lats);
    const span = Math.max((Math.max(...lons) - minLon) * k, maxLat - Math.min(...lats));
    const at = new Map(net.stations.map((s) => [s.id, { x: (((s.lon - minLon) * k) / span) * MAP, y: ((maxLat - s.lat) / span) * MAP }]));
    const w = Math.max(...[...at.values()].map((p) => p.x));
    const h = Math.max(...[...at.values()].map((p) => p.y));
    return { at, w, h };
  }, [net.stations]);

  const lineOrder = useMemo(
    () =>
      net.lines.map((l) => {
        const order: string[] = [];
        if (l.tree) {
          let id: string | undefined = l.tree.root;
          while (id && !order.includes(id)) {
            order.push(id);
            id = l.tree.children[id]?.[0];
          }
        }
        return { line: l, order };
      }),
    [net.lines],
  );

  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState<View | null>(null);

  const fit = useCallback(
    (sz: { w: number; h: number }): View => {
      const s = Math.min((sz.w - PAD * 2) / geo.w, (sz.h - PAD * 2) / geo.h);
      return { s, tx: (sz.w - geo.w * s) / 2, ty: (sz.h - geo.h * s) / 2 };
    },
    [geo],
  );

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const sz = { w: e.contentRect.width, h: e.contentRect.height };
      setSize(sz);
      setView((v) => v ?? fit(sz));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit]);

  const minS = size ? fit(size).s * 0.8 : 0.1;
  const zoomAt = useCallback(
    (f: number, px: number, py: number) =>
      setView((v) => {
        if (!v) return v;
        const s = Math.min(Math.max(v.s * f, minS), minS * 16);
        return { s, tx: px - (px - v.tx) * (s / v.s), ty: py - (py - v.ty) * (s / v.s) };
      }),
    [minS],
  );

  // Scrolling zooms (needs a non-passive listener to keep the panel from scrolling instead).
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  // Drag to pan, two fingers to pinch. A drag doesn't count as a tap on a station.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragged = useRef(false);
  const travel = useRef(0);
  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const r = svg.current!.getBoundingClientRect();
    if (!pointers.current.size) {
      dragged.current = false;
      travel.current = 0;
    }
    pointers.current.set(e.pointerId, { x: e.clientX - r.left, y: e.clientY - r.top });
    const move = (ev: PointerEvent) => {
      const prev = pointers.current.get(ev.pointerId);
      if (!prev) return;
      const p = { x: ev.clientX - r.left, y: ev.clientY - r.top };
      const all = [...pointers.current.entries()];
      if (all.length >= 2) {
        const [a, b] = all.map(([id, q]) => (id === ev.pointerId ? p : q));
        const [a0, b0] = all.map(([, q]) => q);
        const d0 = Math.hypot(a0.x - b0.x, a0.y - b0.y) || 1;
        const d1 = Math.hypot(a.x - b.x, a.y - b.y);
        const mid0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 };
        const mid1 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        setView((v) => {
          if (!v) return v;
          const s = Math.min(Math.max(v.s * (d1 / d0), minS), minS * 16);
          return { s, tx: mid1.x - (mid0.x - v.tx) * (s / v.s), ty: mid1.y - (mid0.y - v.ty) * (s / v.s) };
        });
        dragged.current = true;
      } else {
        setView((v) => v && { ...v, tx: v.tx + p.x - prev.x, ty: v.ty + p.y - prev.y });
        travel.current += Math.hypot(p.x - prev.x, p.y - prev.y);
        if (travel.current > 6) dragged.current = true;
      }
      pointers.current.set(ev.pointerId, p);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      pointers.current.delete(ev.pointerId);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  // A tap picks the station nearest the finger (within reach), not whichever dot is drawn on top:
  // downtown, stations sit closer together than a fingertip at the zoomed-out view.
  const onTap = (e: ReactMouseEvent) => {
    if (dragged.current || !view || e.detail === 0) return; // detail 0: a keyboard "click" (handled per station)
    const r = svg.current!.getBoundingClientRect();
    const mx = (e.clientX - r.left - view.tx) / view.s;
    const my = (e.clientY - r.top - view.ty) / view.s;
    let best: { id: string; d: number } | null = null;
    for (const [id, p] of geo.at) {
      const d = Math.hypot(p.x - mx, p.y - my) * view.s;
      if (d <= 22 && (!best || d < best.d)) best = { id, d };
    }
    if (best) onStation(best.id);
  };

  const closures = alerts.filter((a) => a.timing === "current" && a.closure);
  const flagged = new Set(alerts.filter((a) => a.timing === "current").flatMap((a) => a.stations.map((s) => `ttc:${s}`)));
  const interchange = (id: string) => (net.stations.find((s) => s.id === id)?.lines.length ?? 0) > 1;
  const terminals = new Set(lineOrder.flatMap(({ order }) => [order[0], order.at(-1)]));
  const v = view;
  const pt = (id: string) => geo.at.get(id);
  // Labels, placed greedily in screen space: home station, interchanges, terminals, then the rest; each
  // tries right, left, above, below and is left out if it would overlap one already placed (zoom in
  // for more names).
  const labels = new Map<string, { dx: number; dy: number; anchor: "start" | "end" | "middle" }>();
  if (v) {
    const placed: { l: number; t: number; r: number; b: number }[] = [];
    const rank = (id: string) => (id === current ? 0 : interchange(id) ? 1 : terminals.has(id) ? 2 : 3);
    for (const s of [...net.stations].sort((a, b) => rank(a.id) - rank(b.id))) {
      const p = pt(s.id);
      if (!p) continue;
      const x = p.x * v.s + v.tx;
      const y = p.y * v.s + v.ty;
      if (size && (x < -50 || y < -20 || x > size.w + 50 || y > size.h + 20)) continue;
      const fs = rank(s.id) < 2 ? 12.5 : 11;
      const w = s.name.length * fs * 0.56;
      const h = fs * 1.15;
      const options = [
        { dx: 9, dy: 4, anchor: "start" as const, box: { l: x + 8, t: y - h / 2, r: x + 10 + w, b: y + h / 2 } },
        { dx: -9, dy: 4, anchor: "end" as const, box: { l: x - 10 - w, t: y - h / 2, r: x - 8, b: y + h / 2 } },
        { dx: 0, dy: -10, anchor: "middle" as const, box: { l: x - w / 2, t: y - 10 - h, r: x + w / 2, b: y - 8 } },
        { dx: 0, dy: 18, anchor: "middle" as const, box: { l: x - w / 2, t: y + 8, r: x + w / 2, b: y + 10 + h } },
      ];
      const ok = options.find((o) => !placed.some((q) => o.box.l < q.r && o.box.r > q.l && o.box.t < q.b && o.box.b > q.t));
      if (!ok) continue;
      placed.push(ok.box);
      labels.set(s.id, ok);
    }
  }
  const path = (ids: string[]) =>
    ids
      .map((id) => pt(id))
      .filter((p): p is { x: number; y: number } => !!p)
      .map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");

  return (
    <div className="grid gap-2">
      <div ref={box} className="relative h-[60vh] max-h-[34rem] min-h-80 overflow-hidden rounded-xl border border-line bg-sunk">
        <svg
          ref={svg}
          role="group"
          aria-label="Map of the subway and LRT lines. Drag to move, pinch or scroll to zoom."
          className="block size-full touch-none select-none"
          viewBox={size ? `0 0 ${size.w} ${size.h}` : undefined}
          onPointerDown={onPointerDown}
          onClick={onTap}
        >
          {v && (
            <g transform={`translate(${v.tx} ${v.ty}) scale(${v.s})`}>
              {lineOrder.map(({ line, order }) => (
                <path key={line.id} d={path(order)} fill="none" stroke={line.color} strokeWidth={6 / v.s} strokeLinejoin="round" strokeLinecap="round" />
              ))}
              {closures.map((a) => {
                const order = lineOrder.find((l) => l.line.id === `ttc:${a.line}`)?.order ?? [];
                const ids = a.stations.map((s) => `ttc:${s}`);
                const i = order.indexOf(ids[0]);
                const j = order.indexOf(ids.at(-1)!);
                if (i < 0 || j < 0) return null;
                const seg = path(order.slice(Math.min(i, j), Math.max(i, j) + 1));
                return (
                  <g key={a.id}>
                    <path d={seg} fill="none" stroke="var(--sunk)" strokeWidth={7 / v.s} strokeLinecap="round" />
                    <path d={seg} fill="none" stroke="var(--muted)" strokeWidth={4 / v.s} strokeDasharray={`${6 / v.s} ${5 / v.s}`} />
                  </g>
                );
              })}
              {net.stations.map((s) => {
                const p = pt(s.id);
                if (!p) return null;
                const big = interchange(s.id);
                const r = (big ? 6 : 4) / v.s;
                return (
                  <g
                    key={s.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${s.name}${flagged.has(s.id) ? ", has an alert" : ""}`}
                    className="cursor-pointer outline-none [&:focus-visible>circle.ring]:stroke-accent"
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onStation(s.id);
                      }
                    }}
                  >
                    <circle className="ring" cx={p.x} cy={p.y} r={r + 4 / v.s} fill="none" stroke={flagged.has(s.id) ? "var(--warn)" : "transparent"} strokeWidth={2.5 / v.s} />
                    <circle cx={p.x} cy={p.y} r={r} fill="var(--surface)" stroke={s.id === current ? "var(--accent)" : "var(--ink)"} strokeWidth={(s.id === current ? 3 : 1.5) / v.s} />
                  </g>
                );
              })}
              {/* Labels above every dot (the buttons carry the names for screen readers) */}
              <g aria-hidden="true" className="pointer-events-none">
                {net.stations.map((s) => {
                  const p = pt(s.id);
                  const label = labels.get(s.id);
                  if (!p || !label) return null;
                  const big = interchange(s.id);
                  return (
                    <text
                      key={s.id}
                      x={p.x + label.dx / v.s}
                      y={p.y + label.dy / v.s}
                      textAnchor={label.anchor}
                      fontSize={(big || s.id === current ? 12.5 : 11) / v.s}
                      fontWeight={big || s.id === current ? 700 : 500}
                      fill="var(--ink)"
                      stroke="var(--sunk)"
                      strokeWidth={3 / v.s}
                      paintOrder="stroke"
                    >
                      {s.name}
                    </text>
                  );
                })}
              </g>
            </g>
          )}
        </svg>
        <div className="absolute top-2 right-2 grid gap-1">
          <button type="button" className="icon-btn border border-line bg-surface" aria-label="Zoom in" onClick={() => size && zoomAt(1.5, size.w / 2, size.h / 2)}>
            <PlusIcon width={18} height={18} />
          </button>
          <button type="button" className="icon-btn border border-line bg-surface" aria-label="Zoom out" onClick={() => size && zoomAt(1 / 1.5, size.w / 2, size.h / 2)}>
            <MinusIcon width={18} height={18} />
          </button>
        </div>
        <button type="button" className="btn absolute bottom-2 left-2 bg-surface py-1 text-xs" onClick={() => size && setView(fit(size))}>
          Show all
        </button>
      </div>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <svg width="22" height="6" aria-hidden="true">
            <path d="M1 3h20" stroke="var(--muted)" strokeWidth="3" strokeDasharray="4 3" />
          </svg>
          No service (current alerts)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block size-3 rounded-full border-2 border-warn" />
          Station with an alert
        </span>
      </p>
    </div>
  );
}
