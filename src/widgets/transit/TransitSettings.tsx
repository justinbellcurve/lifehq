"use client";

import { useId, useState } from "react";
import { CloseIcon, SwapIcon } from "@/components/icons";
import { favId, transitToday, useNetwork, useTransitSettings } from "@/lib/transit";
import { useNow } from "@/lib/useNow";
import { DataNotice, StationSelect } from "./parts";

/**
 * The Transit widget's settings (Menu > Widget settings > Transit, and the panel's Settings): home
 * station, what the card shows first, favourite trips. Synced across devices (`transit` key).
 */
export function TransitSettings() {
  const now = useNow();
  const net = useNetwork(now ? transitToday(now) : null).data;
  const s = useTransitSettings();
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const viewId = useId();
  const stations = net?.stations ?? [];
  const name = (id: string) => stations.find((x) => x.id === id)?.name ?? "…";
  const views = [
    { id: "home", label: "Home station" },
    { id: "nearest", label: "Nearest station (uses your location on this device only)" },
    ...s.favorites.map((f) => ({ id: favId(f), label: `${name(f.from)} → ${name(f.to)}` })),
  ];

  if (!net) return <p className="text-sm text-muted">Loading stations…</p>;

  return (
    <div className="grid gap-6">
      <section className="grid gap-2">
        <h4 className="font-display text-lg font-bold">Home station</h4>
        <StationSelect label="Home station" hideLabel stations={stations} value={s.home} onChange={s.setHome} placeholder="Not set" />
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
        <h4 className="font-display text-lg font-bold">Favourite trips</h4>
        {s.favorites.length ? (
          <ul className="grid gap-1" aria-label="Favourite trips">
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
          <p className="text-sm text-muted">Save the trips you take most. The card shows their next trains, with a swap for the way back.</p>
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

      <DataNotice />
    </div>
  );
}
