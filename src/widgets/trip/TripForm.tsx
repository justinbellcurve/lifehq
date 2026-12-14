"use client";

import { useId, useState } from "react";
import { TrashIcon } from "@/components/icons";
import type { Trip } from "@/lib/trips";

interface Props {
  trip?: Trip;
  onSave: (title: string) => void;
  /** Opens the delete confirmation. */
  onDelete?: () => void;
}

/** Name a new trip, or rename one (Delete trip sits apart at the bottom). */
export function TripForm({ trip, onSave, onDelete }: Props) {
  const id = useId();
  const [title, setTitle] = useState(trip?.title ?? "");
  const [error, setError] = useState("");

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
      </div>
      {onDelete && (
        <div className="mt-6 border-t border-line pt-4">
          <button type="button" className="btn btn-destructive" onClick={onDelete}>
            <TrashIcon width={18} height={18} className="text-warn" /> Delete trip
          </button>
        </div>
      )}
    </form>
  );
}
