"use client";

import { ZoneBanner } from "@/components/profile/ZoneBanner";
import { GameAlert } from "@/components/sports/GameAlert";
import { BirthdayAlert } from "@/components/birthdays/BirthdayAlert";
import { GymAlert } from "@/components/fitness/GymAlert";
import {
  closestCenter,
  DndContext,
  DragOverlay,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, useSortable } from "@dnd-kit/sortable";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { AddWidgetList } from "@/components/dashboard/WidgetList";
import { useHold } from "@/components/dashboard/useHold";
import { CollapseButton, WidgetSettingsButton, WidgetTileContext } from "@/components/dashboard/WidgetSettingsButton";
import { reportAuto, useAutoCollapses, useCollapseChoices, useIsNarrow } from "@/components/dashboard/useCollapse";
import { useDashboardLayout, useIsDesktop, useReducedMotion } from "@/components/dashboard/useDashboardLayout";
import { GridIcon, MinusIcon, PlusIcon } from "@/components/icons";
import { openMenuAt } from "@/components/menu/menuNav";
import { SlidePanel } from "@/components/SlidePanel";
import { Toast } from "@/components/Toast";
import { isCollapsed, type CollapseChoice } from "@/lib/collapse";
import { moveAmong, type SavedLayout } from "@/lib/dashboard";
import { PollPause } from "@/lib/pollPause";
import { useNow } from "@/lib/useNow";
import { deviceDay } from "@/widgets/checkin/useCheckins";
import { chosenWidths, narrower, pack, wider } from "@/lib/widths";
import { useCardFlip } from "./dashboard/useCardFlip";
import { widgetById, widgets, widthSpec } from "@/widgets/registry";
import type { WidgetDefinition } from "@/widgets/types";

/*
 * Desktop "wall": a 12-column grid; each widget at its chosen width (25–100%, the arrows by the pencil),
 * rows packed to 100% (widths.ts), and the
 * widgets in a row share its height. Phone "glance": one column at natural heights, without the
 * widgets hidden on mobile (Menu > Widget settings). Edit mode (hold a widget, or "Edit dashboard"): drag to reorder, minus to remove (Undo),
 * Add widget for the rest. The greeting stays first: it holds the menu.
 */

const greeting = widgets.find((w) => w.fixed)!;

/** Pointer: drag starts after a few px (a click stays a click). Touch: a short hold, so the page still scrolls. */
const MOUSE = { activationConstraint: { distance: 6 } };
const TOUCH = { activationConstraint: { delay: 180, tolerance: 8 } };

/** The pointer's widget; with no pointer (or between widgets) the closest one. */
const collision: CollisionDetection = (args) => {
  const hit = pointerWithin(args);
  return hit.length ? hit : closestCenter(args);
};

export function Dashboard() {
  const layout = useDashboardLayout();
  const desktop = useIsDesktop();
  const reduced = useReducedMotion();
  // Phones (below md): widgets collapse to a slim header; the choices are per device.
  const phone = useIsNarrow();
  const [collapseChoices, choose] = useCollapseChoices();
  const now = useNow();
  const today = now ? deviceDay(now) : null;
  const [editing, setEditing] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [removed, setRemoved] = useState<{ widget: WidgetDefinition; before: SavedLayout } | null>(null);
  /** The order while dragging (shown live); saved once, when the drag ends. */
  const [dragOrder, setDragOrder] = useState<string[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const lastSwap = useRef<string | null>(null);
  const [copy, setCopy] = useState<HTMLElement | null>(null);
  const addOpener = useRef<HTMLElement | null>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  const focusNext = useRef<string | null>(null);
  const helpId = useId();
  const [said, setSaid] = useState("");

  const order = dragOrder ?? layout.order;
  const hidden = new Set(layout.hidden);
  const phoneHidden = new Set(layout.phoneHidden);
  const shown = order.filter((id) => !hidden.has(id)).map((id) => widgetById.get(id)!);
  // The ones this screen shows (the phone leaves out widgets hidden on mobile, which keep their place).
  const visible = desktop ? shown : shown.filter((w) => !phoneHidden.has(w.id));
  const visibleIds = visible.map((w) => w.id);
  // Desktop widths: each widget's chosen width (saved, else its default), packed into full rows. A
  // drag keeps every chosen width; only the rows' fill changes.
  const shownIds = shown.map((w) => w.id);
  const chosen = chosenWidths(shownIds, layout.widths, widthSpec);
  const spans = new Map(pack(shownIds, chosen).map((p) => [p.id, p.cols]));
  const [resized, setResized] = useState<{ id: string; message: string; before: SavedLayout } | null>(null);
  // Cards slide and scale into a new size or place (desktop, with motion): a width step, its Undo, a
  // move or removal in edit mode. The arrows are off until they settle.
  const flip = useCardFlip(shownIds.map((id) => `${id}:${spans.get(id)}`).join(), desktop && !reduced);

  /** One step narrower or wider (desktop), saved at once, with Undo. Null when it can't. */
  function resizer(w: WidgetDefinition, dir: "narrower" | "wider") {
    const r = (dir === "narrower" ? narrower : wider)(shownIds, chosen, widthSpec, w.id);
    if (!r) return null;
    return () => {
      if (flip.animating) return;
      const before = layout.snapshot();
      flip.capture();
      layout.saveWidths(r.widths);
      const pct = (r.placed.find((p) => p.id === w.id)!.cols / 12) * 100;
      const message = `${w.title} is ${pct}% wide`;
      setResized({ id: `${w.id}-${Date.now()}`, message, before });
      setSaid(message);
    };
  }

  const sensors = useSensors(useSensor(MouseSensor, MOUSE), useSensor(TouchSensor, TOUCH));

  // Esc leaves edit mode (not mid-drag: that cancels the drag; not with a panel open).
  useEffect(() => {
    if (!editing) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || activeId || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      finish();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  // After a keyboard move (the moved widget's node is re-inserted, which drops focus) or a removal.
  useLayoutEffect(() => {
    const id = focusNext.current;
    if (!id) return;
    focusNext.current = null;
    const el = id === "done" ? doneRef.current : document.querySelector<HTMLElement>(`[data-widget="${id}"]`);
    el?.focus({ preventScroll: false });
  });

  function openAdd(el: HTMLElement) {
    addOpener.current = el;
    setAddOpen(true);
  }

  function start() {
    setEditing(true);
    setSaid("Editing the dashboard. Drag widgets to reorder, or use the arrow keys on a focused widget. Press Done or Escape when finished.");
  }
  function finish() {
    const inBar = document.activeElement?.closest("[data-edit-bar]");
    setEditing(false);
    setSaid("Done editing.");
    if (inBar) requestAnimationFrame(() => editRef.current?.focus());
  }

  function remove(w: WidgetDefinition) {
    const before = layout.snapshot();
    const i = visibleIds.indexOf(w.id);
    focusNext.current = visibleIds[i + 1] ?? visibleIds[i - 1] ?? "done";
    flip.capture();
    layout.remove(w.id);
    setRemoved({ widget: w, before });
  }

  /** Keyboard: arrows move the focused widget one place; Delete removes it. Saved at once. */
  function onTileKey(e: KeyboardEvent, w: WidgetDefinition) {
    if (e.target !== e.currentTarget) return;
    const i = visibleIds.indexOf(w.id);
    const step = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : 0;
    if (step) {
      e.preventDefault();
      const to = visibleIds[i + step];
      if (!to) return setSaid(`${w.title} is already ${step < 0 ? "first" : "last"}.`);
      flip.capture();
      layout.saveOrder(moveAmong(layout.order, visibleIds, w.id, to));
      focusNext.current = w.id;
      setSaid(`${w.title} moved to position ${i + step + 1} of ${visibleIds.length}.`);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      remove(w);
    }
  }

  function onDragStart({ active }: DragStartEvent) {
    const node = document.querySelector<HTMLElement>(`[data-widget="${active.id}"]`);
    // The overlay shows a copy of the card as it looks now (no second live widget).
    const clone = node?.cloneNode(true) as HTMLElement | undefined;
    if (clone) {
      clone.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
      clone.removeAttribute("data-widget");
      clone.style.width = "100%";
      clone.style.height = "100%";
    }
    setCopy(clone ?? null);
    lastSwap.current = null;
    setDragOrder(layout.order);
    setActiveId(String(active.id));
  }
  function onDragOver({ active, over }: DragOverEvent) {
    if (!over || over.id === active.id) {
      lastSwap.current = null;
      return;
    }
    // After a swap the pointer may sit over the widget it just swapped with (sizes differ): don't
    // swap straight back until the pointer has left it.
    if (over.id === lastSwap.current) return;
    lastSwap.current = String(over.id);
    flip.capture();
    setDragOrder((o) => moveAmong(o ?? layout.order, visibleIds, String(active.id), String(over.id)));
  }
  function onDragEnd({ active }: DragEndEvent) {
    if (dragOrder && dragOrder.join() !== layout.order.join()) {
      layout.saveOrder(dragOrder);
      const w = widgetById.get(String(active.id));
      setSaid(`${w?.title} moved to position ${visibleIds.indexOf(String(active.id)) + 1} of ${visibleIds.length}.`);
    }
    setDragOrder(null);
    setActiveId(null);
  }
  function onDragCancel() {
    setDragOrder(null);
    setActiveId(null);
  }

  const title = (id: string | number) => widgetById.get(String(id))?.title ?? "Widget";
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${title(active.id)}.`,
    onDragOver: ({ active, over }) => (over ? `${title(active.id)} is at position ${visibleIds.indexOf(String(active.id)) + 1} of ${visibleIds.length}.` : undefined),
    onDragEnd: ({ active }) => `Dropped ${title(active.id)}.`,
    onDragCancel: ({ active }) => `Moving ${title(active.id)} was cancelled.`,
  };

  const active = activeId ? widgetById.get(activeId) : null;

  return (
    <main
      // Bottom room so the Edit / Add widget buttons stay clear of a toast (e.g. "Removed … Undo").
      className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-4 px-4 pt-6 pb-28 sm:px-6 lg:grid-cols-12 lg:gap-5 lg:pt-8"
      data-editing={editing || undefined}
    >
      <section aria-label="Greeting" className="py-2 lg:col-span-12">
        <greeting.Component />
      </section>

      {!editing && <ZoneBanner />}
      {!editing && <GameAlert />}
      {!editing && <BirthdayAlert />}
      {!editing && <GymAlert />}

      {editing && <EditBar doneRef={doneRef} onAdd={openAdd} onDone={finish} />}

      {layout.waiting ? (
        // A signed-in device without a saved layout: wait for the synced one (no flash of the default).
        <div className="min-h-[60vh] lg:col-span-12" aria-busy="true" />
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={collision}
          accessibility={{ announcements, screenReaderInstructions: { draggable: "" } }}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDragEnd={onDragEnd}
          onDragCancel={onDragCancel}
        >
          <SortableContext items={visibleIds} strategy={() => null}>
            {shown.map((w) => (
              <Tile
                key={w.id}
                widget={w}
                phoneHidden={phoneHidden.has(w.id)}
                span={spans.get(w.id) ?? 12}
                narrow={desktop && !editing ? resizer(w, "narrower") : null}
                widen={desktop && !editing ? resizer(w, "wider") : null}
                busy={flip.animating}
                phone={phone}
                today={today}
                choice={collapseChoices[w.id]}
                onChoose={(collapsed) => today && choose(w.id, collapsed, today)}
                editing={editing}
                dragging={w.id === activeId}
                helpId={helpId}
                onHold={start}
                onRemove={() => remove(w)}
                onKeyDown={(e) => onTileKey(e, w)}
              />
            ))}
          </SortableContext>
          <DragOverlay dropAnimation={reduced ? null : { duration: 200, easing: "ease-out" }}>
            {active ? <Copy node={copy} /> : null}
          </DragOverlay>
        </DndContext>
      )}

      {!layout.waiting && !shown.length && (
        <Empty title="Your dashboard is empty" text="Add a widget to bring something back. Removing one never deletes its data." onAdd={openAdd} />
      )}
      {!layout.waiting && shown.length > 0 && shown.every((w) => phoneHidden.has(w.id)) && (
        <div className="card grid justify-items-start gap-3 py-10 lg:hidden">
          <p className="font-display text-2xl font-bold">Every widget is hidden on mobile</p>
          <p className="text-muted">They still show on desktop. Turn off &ldquo;Hide on mobile&rdquo; for any you want here.</p>
          <button
            type="button"
            className="btn btn-primary inline-flex items-center gap-1.5 font-medium"
            aria-haspopup="dialog"
            onClick={(e) => openMenuAt("widgets", e.currentTarget)}
          >
            <GridIcon width={18} height={18} /> Widget settings
          </button>
        </div>
      )}

      {!layout.waiting && (
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2 lg:col-span-12">
          <button ref={editRef} type="button" className="btn inline-flex items-center gap-1.5 font-medium" aria-pressed={editing} onClick={editing ? finish : start}>
            <GridIcon width={18} height={18} /> {editing ? "Done editing" : "Edit dashboard"}
          </button>
          <button type="button" className="btn inline-flex items-center gap-1.5 font-medium" aria-haspopup="dialog" onClick={(e) => openAdd(e.currentTarget)}>
            <PlusIcon width={18} height={18} /> Add widget
          </button>
        </div>
      )}

      <p id={helpId} className="sr-only">
        Drag to move, or use the arrow keys. Delete removes the widget.
      </p>
      <p role="status" className="sr-only">
        {said}
      </p>

      <SlidePanel
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add widget"
        closeLabel="Close add widget"
        returnFocusRef={addOpener}
        size="md"
      >
        <AddWidgetList />
      </SlidePanel>

      {resized && (
        <Toast
          id={resized.id}
          message={resized.message}
          actionLabel="Undo"
          onAction={() => {
            flip.capture();
            layout.save(resized.before);
            setResized(null);
          }}
          onDismiss={() => setResized(null)}
        />
      )}
      {removed && (
        <Toast
          id={removed.widget.id}
          message={`Removed ${removed.widget.title}`}
          actionLabel="Undo"
          onAction={() => {
            flip.capture();
            layout.save(removed.before);
            focusNext.current = removed.widget.id;
            setRemoved(null);
          }}
          onDismiss={() => setRemoved(null)}
        />
      )}
    </main>
  );
}

interface TileProps {
  widget: WidgetDefinition;
  /** Left out of the phone view (still on desktop). */
  phoneHidden: boolean;
  span: number;
  /** One step narrower / wider on desktop; null at the widget's limit (the arrow is disabled) or below lg. */
  narrow: (() => void) | null;
  widen: (() => void) | null;
  /** Cards are animating to a new layout: the arrows wait. */
  busy: boolean;
  /** Below md: the widget can collapse (`choice`, made on `today`'s LifeHQ day; `onChoose` records one). */
  phone: boolean;
  today: string | null;
  choice: CollapseChoice | undefined;
  onChoose: (collapsed: boolean) => void;
  editing: boolean;
  dragging: boolean;
  helpId: string;
  onHold: () => void;
  onRemove: () => void;
  onKeyDown: (e: KeyboardEvent) => void;
}

/** One widget's card. In edit mode its content is inert; the card is the drag handle. */
function Tile({ widget, phoneHidden, span, narrow, widen, busy, phone, today, choice, onChoose, editing, dragging, helpId, onHold, onRemove, onKeyDown }: TileProps) {
  const { id, title, bleed, Component } = widget;
  const { setNodeRef, listeners } = useSortable({ id, disabled: !editing });
  const hold = useHold(onHold, !editing);
  const resize = useLatest({ narrow, widen });
  const canNarrow = !!narrow, canWiden = !!widen;

  // Collapsing (phones): the widget reports its summary line and its own rule (check-in), and stays
  // mounted while collapsed (its panels and state survive; its fast polling waits, `PollPause`).
  const [summary, setSummary] = useState<string | null>(null);
  // Its own rule goes to a shared store, so the menu's Expand all / Collapse all knows it too.
  const auto = useAutoCollapses()[id] ?? null;
  const report = useMemo(() => ({ summary: setSummary, auto: (v: boolean | null) => reportAuto(id, v) }), [id]);
  const collapsed = phone && !!today && isCollapsed(choice, today, auto);
  const bodyId = useId();
  const choose = useLatest(onChoose);
  const refocus = useRef(false);
  const toggle = useLatest(() => {
    refocus.current = true;
    choose.current(!collapsed);
  });
  const sectionRef = useRef<HTMLElement | null>(null);
  // Heights animate only once the page has settled (never the first layout on load).
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSettled(true), 1200);
    return () => clearTimeout(t);
  }, []);
  // After a chevron press, focus the other chevron (the one now shown).
  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    const sel = collapsed ? "[data-slim] [data-collapse-toggle]" : ".tile-body [data-collapse-toggle]";
    sectionRef.current?.querySelector<HTMLElement>(sel)?.focus({ preventScroll: true });
  }, [collapsed]);

  const tileContext = useMemo(
    () => ({
      id,
      title,
      editing,
      resize: { canNarrow, canWiden, busy, narrow: () => resize.current.narrow?.(), widen: () => resize.current.widen?.() },
      collapse: { narrow: phone, collapsed, toggle: () => toggle.current(), bodyId },
      report,
    }),
    [id, title, editing, canNarrow, canWiden, busy, resize, phone, collapsed, toggle, bodyId, report],
  );

  // Bleed cards clip their content on the inner box, so the remove button can sit over the corner.
  const card = bleed || collapsed ? "card p-0" : "card";
  // Collapse and expand: the body and the slim header swap heights (grid rows 1fr ↔ 0fr).
  const rows = (open: boolean) =>
    `grid grid-cols-[minmax(0,1fr)] ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"} ${settled ? "motion-safe:transition-[grid-template-rows] motion-safe:duration-200 motion-safe:ease-out" : ""}`;
  return (
    <section
      ref={(el) => {
        setNodeRef(el);
        sectionRef.current = el;
      }}
      data-widget={id}
      data-collapsed={collapsed || undefined}
      aria-label={title}
      style={{ "--span": span } as CSSProperties}
      data-cols={span}
      className={`${card} group/tile @container relative flex-col lg:[grid-column:span_var(--span)/span_var(--span)] ${phoneHidden ? "hidden lg:flex" : "flex"} ${
        editing ? "edit-tile cursor-grab touch-manipulation select-none" : ""
      } ${dragging ? "drop-slot" : ""}`}
      {...(editing
        ? { ...listeners, tabIndex: 0, "aria-roledescription": "movable widget", "aria-describedby": helpId, onKeyDown }
        : hold)}
    >
      {/* One clip for everything inside the card (scene bands, the slim header, the body), at the card's
          own radius (`.tile-clip`), in both states and while the height animates; the remove button in
          edit mode sits outside it, over the corner. */}
      <div className={`tile-clip flex min-w-0 flex-1 flex-col ${bleed || phone ? "overflow-hidden" : ""}`}>
        {/* Phones: the slim header a collapsed widget shows (name, one-line summary, chevron). Edit mode
            keeps it slim (easier to reorder), without the chevron. */}
        {phone && (
          <div className={rows(collapsed)} data-slim inert={!collapsed}>
            <div className="min-h-0 overflow-hidden">
              <div className="flex items-center gap-3 py-2 pr-5 pl-5">
                <div className="min-w-0 flex-1">
                  <p className="font-display text-lg leading-tight font-bold">{title}</p>
                  {summary && <p className="truncate text-sm text-muted">{summary}</p>}
                </div>
                {!editing && <CollapseButton collapse={tileContext.collapse} title={title} className="m-0 -mr-2.5" />}
              </div>
            </div>
          </div>
        )}
        {/* Inert while editing (or collapsed), and not hit-tested while editing: presses go to the card
            (the drag handle), since an inert element gets no mouse events at all. */}
        <div id={bodyId} className={`tile-body min-w-0 flex-1 ${rows(!collapsed)} ${editing ? "pointer-events-none" : ""}`} inert={editing || collapsed}>
          <div className={`flex min-h-0 min-w-0 flex-col ${bleed || collapsed ? "overflow-hidden" : ""}`}>
            {/* The widget's header holds its settings pencil (WidgetSettingsButton reads this). */}
            <WidgetTileContext.Provider value={tileContext}>
              <PollPause.Provider value={collapsed}>
                {title && !bleed && (
                  <div className="mb-4 flex items-center justify-between gap-2">
                    <h2 className="font-display text-lg font-bold">{title}</h2>
                    <WidgetSettingsButton />
                  </div>
                )}
                <Component />
              </PollPause.Provider>
            </WidgetTileContext.Provider>
          </div>
        </div>
      </div>
      {editing && (
        <button
          type="button"
          className="remove-btn"
          aria-label={`Remove ${title}`}
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          onClick={onRemove}
        >
          <MinusIcon width={18} height={18} strokeWidth={2.5} />
        </button>
      )}
    </section>
  );
}

/** A ref that always holds the latest value (so the tile's context stays stable between renders). */
function useLatest<T>(value: T) {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

/** The dragged card, as a copy of how it looked when picked up. */
function Copy({ node }: { node: HTMLElement | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (ref.current && node) ref.current.replaceChildren(node);
  }, [node]);
  return <div ref={ref} aria-hidden="true" className="drag-copy size-full" />;
}

function EditBar({ onAdd, onDone, doneRef }: { onAdd: (el: HTMLElement) => void; onDone: () => void; doneRef: React.RefObject<HTMLButtonElement | null> }) {
  return (
    <div
      data-edit-bar
      className="sticky top-[max(0.5rem,env(safe-area-inset-top,0px))] z-20 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-line bg-surface/95 px-4 py-2.5 shadow-lg backdrop-blur lg:col-span-12"
    >
      {/* Narrow screens: the text on its own line, buttons below on the right. */}
      <p className="min-w-0 basis-full text-sm sm:basis-0 sm:flex-1">
        <span className="font-semibold">Editing dashboard.</span> <span className="text-muted">Drag to reorder, or tap − to remove.</span>
      </p>
      <div className="ml-auto flex items-center gap-2">
        <button type="button" className="btn inline-flex items-center gap-1.5 font-medium" aria-haspopup="dialog" onClick={(e) => onAdd(e.currentTarget)}>
          <PlusIcon width={18} height={18} /> Add widget
        </button>
        <button ref={doneRef} type="button" className="btn btn-primary px-5 font-semibold" onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  );
}

function Empty({ title, text, onAdd }: { title: string; text: string; onAdd: (el: HTMLElement) => void }) {
  return (
    <div className="card grid justify-items-start gap-3 py-10 lg:col-span-12">
      <p className="font-display text-2xl font-bold">{title}</p>
      <p className="text-muted">{text}</p>
      <button type="button" className="btn btn-primary inline-flex items-center gap-1.5 font-medium" aria-haspopup="dialog" onClick={(e) => onAdd(e.currentTarget)}>
        <PlusIcon width={18} height={18} /> Add widget
      </button>
    </div>
  );
}
