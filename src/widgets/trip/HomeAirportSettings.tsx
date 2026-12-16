"use client";

import { useId, useState } from "react";
import { AirportField } from "@/components/AirportField";
import { CloseIcon } from "@/components/icons";
import { airportLabel, airportPlace, findAirport, useAirports, useHomeAirports } from "@/lib/airports";
import { placeLabel, type Place } from "@/lib/trips";

/** The Trip widget's settings (Menu > Widget settings > Trip): home airports. Trips start and end at these; the first is a new trip's default From. */
export function HomeAirportSettings() {
  const home = useHomeAirports();
  const list = useAirports(!home.places);
  const [query, setQuery] = useState("");
  const headingId = useId();
  // Until saved, the defaults are codes: show them as airports once the list has loaded.
  const places: Place[] =
    home.places ?? (list ? home.codes.map((c) => findAirport(list, c)).filter((a) => !!a).map(airportPlace) : []);

  return (
    <section className="grid gap-4" aria-labelledby={headingId}>
      <h4 id={headingId} className="font-display text-lg font-bold">
        Home airports
      </h4>
      <p className="-mt-2 text-sm text-muted">Trips start when you leave one of these and end when you land at one. The first is where new trips leave from.</p>
      <ul className="grid gap-1" aria-label="Home airports">
        {places.map((p) => (
          <li key={p.iata} className="flex min-h-11 items-center gap-2 rounded-xl bg-sunk py-1 pr-1 pl-3">
            <span className="grid min-w-0 flex-1">
              <span className="truncate font-medium">{airportLabel(p)}</span>
              <span className="text-sm text-muted">{placeLabel(p)}</span>
            </span>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Remove ${p.iata}`}
              disabled={places.length === 1}
              onClick={() => home.save(places.filter((x) => x.iata !== p.iata))}
            >
              <CloseIcon width={18} height={18} />
            </button>
          </li>
        ))}
      </ul>
      <AirportField
        label="Add a home airport"
        value={null}
        onChange={(a) => {
          if (a && !places.some((p) => p.iata === a.iata)) home.save([...places, a]);
        }}
        query={query}
        onQuery={setQuery}
      />
    </section>
  );
}
