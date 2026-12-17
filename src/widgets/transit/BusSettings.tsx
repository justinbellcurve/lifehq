"use client";

import { useId, useState } from "react";
import { closestCenter, DndContext, KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors, type Announcements, type UniqueIdentifier } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CloseIcon, PencilIcon } from "@/components/icons";
import { Toast } from "@/components/Toast";
import { transitToday, useBusNetwork, useTransitSettings, type SavedStop, type ShownTab } from "@/lib/transit";
import { useNow } from "@/lib/useNow";
import { StopSearch, stopLine } from "./busParts";
import { DataNotice } from "./parts";
import { SortableRow } from "./TransitSettings";

/**
 * A bus tab's own settings: saved stops (add from the search, rename, drag to reorder, remove with
 * Undo) and what the card shows first (a saved stop or Nearest; the first saved stop until chosen).
 */
export function BusTabSettings({ tab, titled }: { tab: ShownTab; titled: boolean }) {
  const now = useNow();
  const net = useBusNetwork(tab.service.agencies[0], now ? transitToday(now) : null);
  const s = useTransitSettings(tab.id);
  const viewId = useId();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [order, setOrder] = useState<string[] | null>(null);
  const [undo, setUndo] = useState<{ label: string; snapshot: { stops?: SavedStop[]; view?: string } } | null>(null);
  const [live, setLive] = useState<HTMLElement | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 80, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const rows = new Map((net.data?.stops ?? []).map((r) => [r[0], r]));
  const nameOf = (st: SavedStop) => st.name ?? rows.get(st.id)?.[2] ?? "Stop";
  const ids = order ?? s.stops.map((x) => x.id);
  const byId = new Map(s.stops.map((x) => [x.id, x]));
  const list = ids.map((id) => byId.get(id)).filter((x): x is SavedStop => !!x);
  const label = (id: UniqueIdentifier) => (byId.get(String(id)) ? nameOf(byId.get(String(id))!) : "Stop");
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${label(active.id)}. Use the arrow keys to move it, Space to drop, Escape to cancel.`,
    onDragOver: ({ active, over }) => (over ? `${label(active.id)} is now at position ${ids.indexOf(String(over.id)) + 1} of ${ids.length}.` : undefined),
    onDragEnd: ({ active }) => `Dropped ${label(active.id)}.`,
    onDragCancel: ({ active }) => `Cancelled. ${label(active.id)} is back where it was.`,
  };
  const shownFirst = s.viewSet ? s.view : (s.stops[0]?.id ?? "nearest");
  const H = titled ? "h5" : "h4";

  const body = (
    <>
      <section className="grid gap-3">
        <div>
          <H className="font-display text-lg font-bold">My stops</H>
          <p className="text-sm text-muted">Each is a chip on the card. Drag the handle to reorder.</p>
        </div>
        <div ref={setLive} />
        {list.length ? (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            accessibility={{ announcements, container: live ?? undefined, screenReaderInstructions: { draggable: "To reorder, press Space, then the arrow keys, then Space to drop." } }}
            onDragStart={() => setOrder(s.stops.map((x) => x.id))}
            onDragOver={({ active, over }) => {
              if (!over || active.id === over.id) return;
              setOrder((o) => {
                const cur = o ?? s.stops.map((x) => x.id);
                return arrayMove(cur, cur.indexOf(String(active.id)), cur.indexOf(String(over.id)));
              });
            }}
            onDragEnd={() => {
              if (order) s.reorderStops(order);
              setOrder(null);
            }}
            onDragCancel={() => setOrder(null)}
          >
            <SortableContext items={ids} strategy={verticalListSortingStrategy}>
              <ol className="grid gap-1" aria-label={`My stops${titled ? ` (${tab.service.name})` : ""}`}>
                {list.map((st) => {
                  const row = rows.get(st.id);
                  return (
                    <SortableRow key={st.id} id={st.id} label={nameOf(st)}>
                      {editing === st.id ? (
                        <form
                          className="flex min-w-0 flex-1 items-center gap-2"
                          onSubmit={(e) => {
                            e.preventDefault();
                            s.renameStop(st.id, draft);
                            setEditing(null);
                          }}
                        >
                          <label className="sr-only" htmlFor={`stop-name-${st.id}`}>
                            Name for {row?.[2] ?? "this stop"}
                          </label>
                          <input
                            id={`stop-name-${st.id}`}
                            className="field min-w-0 flex-1 py-1.5"
                            value={draft}
                            maxLength={40}
                            placeholder={row?.[2]}
                            autoFocus
                            onChange={(e) => setDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") {
                                e.stopPropagation();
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
                          <span className="grid min-w-0 flex-1">
                            <span className="truncate font-medium">{nameOf(st)}</span>
                            {row && (
                              <span className="truncate text-xs text-muted">
                                {st.name && `${row[2]} · `}
                                {stopLine(row)}
                              </span>
                            )}
                          </span>
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={`Rename ${nameOf(st)}`}
                            onClick={() => {
                              setDraft(st.name ?? "");
                              setEditing(st.id);
                            }}
                          >
                            <PencilIcon width={18} height={18} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={`Remove ${nameOf(st)}`}
                            onClick={() => {
                              setUndo({ label: nameOf(st), snapshot: s.stopsSnapshot() });
                              s.removeStop(st.id);
                            }}
                          >
                            <CloseIcon width={18} height={18} />
                          </button>
                        </>
                      )}
                    </SortableRow>
                  );
                })}
              </ol>
            </SortableContext>
          </DndContext>
        ) : (
          <p className="rounded-xl bg-sunk px-4 py-3 text-sm">No stops saved yet.</p>
        )}
        {net.data ? (
          <StopSearch stops={net.data.stops} label="Add a stop" onPick={(r) => s.addStop(r[0])} />
        ) : (
          <p className="text-sm text-muted">{net.error ? "Stops aren’t available right now." : "Loading stops…"}</p>
        )}
      </section>

      <fieldset className="grid gap-2">
        <legend className="mb-2 font-display text-lg font-bold">Card shows first</legend>
        {[...s.stops.map((st) => ({ id: st.id, label: nameOf(st) })), { id: "nearest", label: "Nearest stop (uses your location on this device only)" }].map((v) => (
          <label key={v.id} className="flex cursor-pointer items-start gap-3">
            <input type="radio" name={viewId} className="mt-1 size-4 shrink-0 accent-accent" checked={shownFirst === v.id} onChange={() => s.setView(v.id)} />
            <span>{v.label}</span>
          </label>
        ))}
      </fieldset>
      <DataNotice service={tab.service} />
      {undo && (
        <Toast
          id={`bus-stop-${undo.label}`}
          message={`Removed ${undo.label}.`}
          actionLabel="Undo"
          onAction={() => {
            s.restoreStops(undo.snapshot);
            setUndo(null);
          }}
          onDismiss={() => setUndo(null)}
        />
      )}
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
