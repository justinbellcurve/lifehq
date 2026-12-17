"use client";

import { useId, useState } from "react";
import { ChevronLeftIcon, CloseIcon, PencilIcon, PlusIcon, SwapIcon } from "@/components/icons";
import { Toast } from "@/components/Toast";
import { favId, serviceNetwork, transitToday, useNetwork, useTransitSettings, useTransitTabs, type ShownTab } from "@/lib/transit";
import type { TransitSettingsV2 } from "@/lib/transitTabs";
import type { TransitNetwork } from "@/lib/transitTypes";
import { useNow } from "@/lib/useNow";
import { DataNotice, StationSelect } from "./parts";

/**
 * The Transit widget's settings (Menu > Widget settings > Transit, and the panel's Settings): the tabs
 * (one per service: rename, reorder, remove with Undo, add back), then each tab's home station, what
 * the card shows first and favourite trips. Synced across devices (`transit` key).
 */
export function TransitSettings() {
  const now = useNow();
  const net = useNetwork(now ? transitToday(now) : null).data;
  const t = useTransitTabs();
  if (!net) return <p className="text-sm text-muted">Loading stations…</p>;
  return (
    <div className="grid gap-8">
      <TabsSection t={t} />
      {t.tabs.map((tab) => (
        <TabSection key={tab.id} tab={tab} net={serviceNetwork(net, tab.service)} titled={t.tabs.length > 1} />
      ))}
      <DataNotice />
    </div>
  );
}

function TabsSection({ t }: { t: ReturnType<typeof useTransitTabs> }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [undo, setUndo] = useState<{ label: string; snapshot: TransitSettingsV2 } | null>(null);
  const only = t.tabs.length <= 1;
  const save = (id: string) => {
    t.rename(id, draft);
    setEditing(null);
  };
  return (
    <section className="grid gap-3">
      <div>
        <h4 className="font-display text-lg font-bold">Transit tabs</h4>
        <p className="text-sm text-muted">One tab per service, across the top of the card. {only && "With one tab, the card hides the tab row."}</p>
      </div>
      <ol className="grid gap-1" aria-label="Transit tabs">
        {t.tabs.map((tab, i) => (
          <li key={tab.id} className="flex min-h-12 items-center gap-1 rounded-xl bg-sunk py-1 pr-1 pl-3">
            {editing === tab.id ? (
              <form
                className="flex min-w-0 flex-1 items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  save(tab.id);
                }}
              >
                <label className="sr-only" htmlFor={`tab-name-${tab.id}`}>
                  Name for {tab.label}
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
                <span className="min-w-0 flex-1 truncate font-medium">
                  {tab.label}
                  {tab.label !== tab.service.label && <span className="text-sm font-normal text-muted"> · {tab.service.label}</span>}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Rename ${tab.label}`}
                  onClick={() => {
                    setDraft(tab.label === tab.service.label ? "" : tab.label);
                    setEditing(tab.id);
                  }}
                >
                  <PencilIcon width={18} height={18} />
                </button>
                <button type="button" className="icon-btn" aria-label={`Move ${tab.label} up`} disabled={i === 0} onClick={() => t.move(tab.id, -1)}>
                  <ChevronLeftIcon width={18} height={18} className="rotate-90" />
                </button>
                <button type="button" className="icon-btn" aria-label={`Move ${tab.label} down`} disabled={i === t.tabs.length - 1} onClick={() => t.move(tab.id, 1)}>
                  <ChevronLeftIcon width={18} height={18} className="-rotate-90" />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={only ? `${tab.label} can't be removed: at least one tab stays` : `Remove ${tab.label}`}
                  disabled={only}
                  onClick={() => {
                    setUndo({ label: tab.label, snapshot: t.snapshot() });
                    t.remove(tab.id);
                  }}
                >
                  <CloseIcon width={18} height={18} />
                </button>
              </>
            )}
          </li>
        ))}
      </ol>
      {t.addable.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {t.addable.map((s) => (
            <button key={s.id} type="button" className="btn inline-flex items-center gap-1.5 font-medium" onClick={() => t.add(s.id)}>
              <PlusIcon width={18} height={18} /> Add {s.label}
            </button>
          ))}
        </div>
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

/** One tab's own settings: its service's stations only. */
function TabSection({ tab, net, titled }: { tab: ShownTab; net: TransitNetwork; titled: boolean }) {
  const s = useTransitSettings(tab.id);
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const viewId = useId();
  const stations = net.stations;
  const name = (id: string) => stations.find((x) => x.id === id)?.name ?? "…";
  const views = [
    { id: "home", label: "Home station" },
    { id: "nearest", label: "Nearest station (uses your location on this device only)" },
    ...s.favorites.map((f) => ({ id: favId(f), label: `${name(f.from)} → ${name(f.to)}` })),
  ];
  const H = titled ? "h5" : "h4";
  const body = (
    <>
      <section className="grid gap-2">
        <H className="font-display text-lg font-bold">Home station</H>
        <StationSelect label={`Home station${titled ? ` (${tab.label})` : ""}`} hideLabel stations={stations} value={s.home} onChange={s.setHome} placeholder="Not set" />
      </section>

      <fieldset className="grid gap-2">
        <legend className="mb-2 font-display text-lg font-bold">Card shows first</legend>
        {views.map((v) => (
          <label key={v.id} className="flex cursor-pointer items-start gap-3">
            <input type="radio" name={viewId} className="mt-1 size-4 shrink-0 accent-accent" checked={s.view === v.id} onChange={() => s.setView(v.id)} />
            <span>{v.label}</span>
          </label>
        ))}
      </fieldset>

      <section className="grid gap-3">
        <H className="font-display text-lg font-bold">Favourite trips</H>
        {s.favorites.length ? (
          <ul className="grid gap-1" aria-label={`Favourite trips${titled ? ` (${tab.label})` : ""}`}>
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
          <StationSelect label="From" stations={stations} value={from} onChange={setFrom} />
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
          <StationSelect label="To" stations={stations} value={to} onChange={setTo} />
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
    </>
  );
  if (!titled) return <div className="grid gap-6">{body}</div>;
  return (
    <section className="grid gap-6 border-t border-line pt-6" aria-label={`${tab.label} settings`}>
      <h4 className="font-display text-xl font-bold">{tab.label}</h4>
      {body}
    </section>
  );
}
