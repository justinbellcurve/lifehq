"use client";

import { useId, useState } from "react";
import { TrashIcon } from "@/components/icons";
import type { Trip } from "@/lib/trips";

interface Props {
  trip?: Trip;
  onSave: (title: string) => void;
  onDelete?: () => void;
}

/** Name a new trip, or rename / delete one. */
export function TripForm({ trip, onSave, onDelete }: Props) {
  const id = useId();
  const [title, setTitle] = useState(trip?.title ?? "");
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const stops = trip?.stops.length ?? 0;

  return (
    <form
      className="grid gap-4 px-2"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return setError("Give the trip a name.");
        onSave(title.trim());
      }}
    >
      <div className="grid gap-1">
        <label htmlFor={id} className="label">
          Trip name
        </label>
        <input id={id} className="field" placeholder="e.g. Portugal · Spain" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <p role="alert" className="text-sm text-warn empty:hidden">
        {error}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className="btn btn-primary">
          {trip ? "Save" : "Create trip"}
        </button>
        {onDelete &&
          (confirmDelete ? (
            <>
              <button type="button" className="btn ml-auto border-warn text-warn" onClick={onDelete}>
                Delete trip{stops ? ` and ${stops} stop${stops === 1 ? "" : "s"}` : ""}
              </button>
              <button type="button" className="btn-ghost" onClick={() => setConfirmDelete(false)}>
                Keep
              </button>
            </>
          ) : (
            <button type="button" className="btn-ghost ml-auto inline-flex items-center gap-1.5" onClick={() => setConfirmDelete(true)}>
              <TrashIcon width={18} height={18} /> Delete trip…
            </button>
          ))}
      </div>
    </form>
  );
}
