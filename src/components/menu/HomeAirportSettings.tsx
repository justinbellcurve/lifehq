"use client";

import { useState } from "react";
import { AirportField } from "@/components/AirportField";
import { useHomeAirport } from "@/lib/airports";

/** Shown next to "Home airport" in the menu list. */
export function HomeAirportValue() {
  const [home] = useHomeAirport();
  return <>{home?.iata ?? "Not set"}</>;
}

/** The Home airport sub-panel: the first flight of a trip starts here unless location is used. */
export function HomeAirportSettings() {
  const [home, setHome] = useHomeAirport();
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState("");

  return (
    <div className="grid gap-3 px-2">
      <AirportField
        label="Home airport"
        value={editing ? null : home}
        onChange={(a) => {
          if (a) setHome(a); // saved only when an airport is chosen
          setEditing(!a);
        }}
        query={query}
        onQuery={setQuery}
        hint="New trips' first flight leaves from here, unless you use your location."
      />
      {home && !editing && (
        <button type="button" className="btn-ghost inline-flex min-h-11 w-fit items-center px-2 text-sm font-medium" onClick={() => setHome(null)}>
          Remove home airport
        </button>
      )}
    </div>
  );
}
