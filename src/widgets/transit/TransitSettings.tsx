"use client";

import { StationSearch } from "./StationSearch";
import { scrollIntoPanel } from "@/components/SlidePanel";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type Announcements,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CloseIcon, GripIcon, PencilIcon, PlusIcon, SwapIcon } from "@/components/icons";
import { Toast } from "@/components/Toast";
import { favId, serviceNetwork, transitToday, useNetwork, useTransitSettings, useTransitTabs, type ShownTab } from "@/lib/transit";
import type { TransitSettingsV2 } from "@/lib/transitTabs";
import type { TransitNetwork } from "@/lib/transitTypes";
import { useNow } from "@/lib/useNow";
import { AddTransitList } from "./AddTransit";
import { BusTabSettings } from "./BusSettings";
import { DataNotice, StationSelect } from "./parts";

/**
 * The Transit widget's settings (Menu > Widget settings > Transit, and the panel's Settings): the tabs
 * (one per service: drag to reorder, rename, remove with Undo, Add transit), then each tab's home
 * station, what the card shows first and favourite trips. Synced across devices (`transit` key).
 */
export function TransitSettings({ section }: { section?: string }) {
  const now = useNow();
  const net = useNetwork(now ? transitToday(now) : null).data;
  const t = useTransitTabs();
  // From the card's pencil: show that tab's own settings (or the Add transit list) once they're drawn.
  const shown = useRef(false);
  useEffect(() => {
    if (!net || !section || shown.current) return;
    shown.current = true;
    // Only the settings' own content area scrolls (scrollIntoView would scroll the panel itself).
    requestAnimationFrame(() => scrollIntoPanel(document.getElementById(`transit-settings-${section}`)));
  }, [net, section]);
  if (!net) return <p className="text-sm text-muted">Loading stations…</p>;
  return (
    <div className="grid gap-8">
      <TabsSection t={t} startAdding={section === "add" || (!!section && !t.tabs.some((x) => x.id === section))} />
      {t.tabs.map((tab) =>
        tab.service.kind === "stops" ? (
          <BusTabSettings key={tab.id} tab={tab} titled={t.tabs.length > 1} />
        ) : (
          <TabSection key={tab.id} tab={tab} net={serviceNetwork(net, tab.service)} titled={t.tabs.length > 1} />
        ),
      )}
    </div>
  );
}

function TabsSection({ t, startAdding = false }: { t: ReturnType<typeof useTransitTabs>; startAdding?: boolean }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState(startAdding);
  const [undo, setUndo] = useState<{ label: string; snapshot: TransitSettingsV2 } | null>(null);
  const [order, setOrder] = useState<string[] | null>(null); // while dragging
  // Announcements go inside the panel: the page behind a modal dialog is inert.
  const [live, setLive] = useState<HTMLElement | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 80, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = order ?? t.tabs.map((x) => x.id);
  const byId = new Map(t.tabs.map((x) => [x.id, x]));
  const rows = ids.map((id) => byId.get(id)).filter((x): x is ShownTab => !!x);
  const label = (id: UniqueIdentifier) => byId.get(String(id))?.title ?? "Tab";
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${label(active.id)}. Use the arrow keys to move it, Space to drop, Escape to cancel.`,
    onDragOver: ({ active, over }) => (over ? `${label(active.id)} is now at position ${ids.indexOf(String(over.id)) + 1} of ${ids.length}.` : undefined),
    onDragEnd: ({ active }) => `Dropped ${label(active.id)}.`,
    onDragCancel: ({ active }) => `Cancelled. ${label(active.id)} is back where it was.`,
  };
  const save = (id: string) => {
    t.rename(id, draft);
    setEditing(null);
  };
  return (
    <section className="grid gap-3">
      <div>
        <h4 className="font-display text-lg font-bold">Transit tabs</h4>
        <p className="text-sm text-muted">One tab per service, across the top of the card. Drag the handle to reorder.</p>
      </div>
      <div ref={setLive} />
      {rows.length ? (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          accessibility={{ announcements, container: live ?? undefined, screenReaderInstructions: { draggable: "To reorder, press Space, then the arrow keys, then Space to drop." } }}
          onDragStart={() => setOrder(t.tabs.map((x) => x.id))}
          onDragOver={({ active, over }) => {
            if (!over || active.id === over.id) return;
            setOrder((o) => {
              const cur = o ?? t.tabs.map((x) => x.id);
              return arrayMove(cur, cur.indexOf(String(active.id)), cur.indexOf(String(over.id)));
            });
          }}
          onDragEnd={() => {
            if (order) t.reorder(order);
            setOrder(null);
          }}
          onDragCancel={() => setOrder(null)}
        >
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            <ol className="grid gap-1" aria-label="Transit tabs">
              {rows.map((tab) => (
                <SortableRow key={tab.id} id={tab.id} label={tab.title}>
                  {editing === tab.id ? (
                    <form
                      className="flex min-w-0 flex-1 items-center gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        save(tab.id);
                      }}
                    >
                      <label className="sr-only" htmlFor={`tab-name-${tab.id}`}>
                        Tab name for {tab.service.name}
                      </label>
                      <input
                        id={`tab-name-${tab.id}`}
                        className="field min-w-0 flex-1 py-1.5"
                        value={draft}
                        maxLength={40}
                        placeholder={tab.service.label}
                        autoFocus
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            e.stopPropagation(); // cancel the rename, not close the panel
                            setEditing(null);
                          }
                        }}
                      />
                      <button type="submit" className="btn py-1.5 font-medium">
                        Save
                      </button>
                    </form>
                  ) : (
                    <>
                      {/* The operator's name, with the user's tab name beside it. */}
                      <span className="min-w-0 flex-1 truncate font-medium">
                        {tab.service.name}
                        {tab.custom && <span className="text-sm font-normal text-muted"> · {tab.label}</span>}
                      </span>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Rename ${tab.title} tab`}
                        onClick={() => {
                          setDraft(tab.custom ? tab.label : "");
                          setEditing(tab.id);
                        }}
                      >
                        <PencilIcon width={18} height={18} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Remove ${tab.title}`}
                        onClick={() => {
                          setUndo({ label: tab.title, snapshot: t.snapshot() });
                          t.remove(tab.id);
                        }}
                      >
                        <CloseIcon width={18} height={18} />
                      </button>
                    </>
                  )}
                </SortableRow>
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      ) : (
        <p className="rounded-xl bg-sunk px-4 py-3 text-sm">No transit yet. Add a service to see it on the card.</p>
      )}
      {adding ? (
        <div id="transit-settings-add" className="grid scroll-mt-4 gap-2">
          <AddTransitList t={t} />
          <button type="button" className="btn justify-self-start font-medium" onClick={() => setAdding(false)}>
            Done
          </button>
        </div>
      ) : (
        <button type="button" className="btn inline-flex items-center gap-1.5 justify-self-start font-medium" aria-expanded={false} onClick={() => setAdding(true)}>
          <PlusIcon width={18} height={18} /> Add transit
        </button>
      )}
      {undo && (
        <Toast
          id={`transit-tab-${undo.label}`}
          message={`Removed ${undo.label}. Its stations and trips are kept.`}
          actionLabel="Undo"
          onAction={() => {
            t.restore(undo.snapshot);
            setUndo(null);
          }}
          onDismiss={() => setUndo(null)}
        />
      )}
    </section>
  );
}

/** A sortable row (tabs, saved stops); only the handle starts a drag (so the panel still scrolls on a phone). */
export function SortableRow({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <li
      ref={setNodeRef}
      data-tab={id}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`relative flex min-h-12 items-center gap-1 rounded-xl bg-sunk py-1 pr-1 pl-1 ${isDragging ? "z-10 shadow-lg ring-2 ring-accent" : ""}`}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        className="icon-btn cursor-grab touch-none active:cursor-grabbing"
        {...attributes}
        {...listeners}
        aria-label={`Reorder ${label}`}
        aria-roledescription="sortable"
      >
        <GripIcon width={18} height={18} />
      </button>
      {children}
    </li>
  );
}

/** One tab's own settings: its service's stations only. */
function TabSection({ tab, net, titled }: { tab: ShownTab; net: TransitNetwork; titled: boolean }) {
  const s = useTransitSettings(tab.id);
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const viewId = useId();
  const trips = tab.service.kind !== "frequency"; // favourite trips need a trip planner
  // A long list (VIA Rail's hundreds of stations): found by typing a city instead of a dropdown.
  const Pick = tab.service.kind === "intercity" ? StationSearch : StationSelect;
  const stations = net.stations;
  const name = (id: string) => stations.find((x) => x.id === id)?.name ?? "…";
  const views = [
    { id: "home", label: "Home station" },
    { id: "nearest", label: "Nearest station (uses your location on this device only)" },
    ...(trips ? s.favorites.map((f) => ({ id: favId(f), label: `${name(f.from)} → ${name(f.to)}` })) : []),
  ];
  // An intercity card leads with the first favourite trip until the user picks (ViaCard does the same).
  const shownFirst = tab.service.kind === "intercity" && !s.viewSet ? (s.favorites[0] ? favId(s.favorites[0]) : null) : s.view;
  const H = titled ? "h5" : "h4";
  const body = (
    <>
      <section className="grid gap-2">
        <H className="font-display text-lg font-bold">Home station</H>
        <Pick label={`Home station${titled ? ` (${tab.service.name})` : ""}`} hideLabel stations={stations} value={s.home} onChange={s.setHome} placeholder="Not set" />
      </section>

      <fieldset className="grid gap-2">
        <legend className="mb-2 font-display text-lg font-bold">Card shows first</legend>
        {views.map((v) => (
          <label key={v.id} className="flex cursor-pointer items-start gap-3">
            <input type="radio" name={viewId} className="mt-1 size-4 shrink-0 accent-accent" checked={shownFirst === v.id} onChange={() => s.setView(v.id)} />
            <span>{v.label}</span>
          </label>
        ))}
      </fieldset>

      {trips && (
        <section className="grid gap-3">
          <H className="font-display text-lg font-bold">Favourite trips</H>
          {s.favorites.length ? (
            <ul className="grid gap-1" aria-label={`Favourite trips${titled ? ` (${tab.service.name})` : ""}`}>
              {s.favorites.map((f) => (
                <li key={favId(f)} className="flex min-h-11 items-center gap-2 rounded-xl bg-sunk py-1 pr-1 pl-3">
                  <span className="min-w-0 flex-1 font-medium">
                    {name(f.from)} → {name(f.to)}
                  </span>
                  <button type="button" className="icon-btn" aria-label={`Remove ${name(f.from)} to ${name(f.to)}`} onClick={() => s.removeFavorite(f)}>
                    <CloseIcon width={18} height={18} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Save the trips you take most. The card shows their next departures, with a swap for the way back.</p>
          )}
          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
            <Pick label="From" stations={stations} value={from} onChange={setFrom} />
            <button
              type="button"
              className="icon-btn mb-0.5"
              aria-label="Swap From and To"
              onClick={() => {
                setFrom(to);
                setTo(from);
              }}
            >
              <SwapIcon className="rotate-90" />
            </button>
            <Pick label="To" stations={stations} value={to} onChange={setTo} />
          </div>
          <button
            type="button"
            className="btn justify-self-start font-medium"
            disabled={!from || !to || from === to || s.isFavorite({ from, to })}
            onClick={() => {
              if (!from || !to) return;
              s.addFavorite({ from, to });
              setFrom(null);
              setTo(null);
            }}
          >
            {from && to && s.isFavorite({ from, to }) ? "Already saved" : "Save trip"}
          </button>
        </section>
      )}
      <DataNotice service={tab.service} />
    </>
  );
  if (!titled)
    return (
      <div id={`transit-settings-${tab.id}`} className="grid scroll-mt-4 gap-6">
        {body}
      </div>
    );
  return (
    <section id={`transit-settings-${tab.id}`} className="grid scroll-mt-4 gap-6 border-t border-line pt-6" aria-label={`${tab.service.name} settings`}>
      <h4 className="font-display text-xl font-bold">
        {tab.service.name}
        {tab.custom && <span className="text-base font-normal text-muted"> · {tab.label}</span>}
      </h4>
      {body}
    </section>
  );
}
