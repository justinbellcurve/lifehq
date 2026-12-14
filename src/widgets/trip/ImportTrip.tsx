"use client";

import { useId, useMemo, useState } from "react";
import { UploadIcon } from "@/components/icons";
import { parseTripFile } from "@/lib/tripFile";
import { formatRange, tripDates, type Trip } from "@/lib/trips";

const MAX_BYTES = 1_000_000;

interface Props {
  trips: Trip[];
  /** replaceId: overwrite that trip (same title) instead of adding a copy. */
  onImport: (trip: Trip, replaceId?: string) => void;
}

/** Paste trip JSON or pick a .json file; validates before anything is saved. */
export function ImportTrip({ trips, onImport }: Props) {
  const id = useId();
  const [text, setText] = useState("");
  const [fileNote, setFileNote] = useState("");
  const result = useMemo(() => (text.trim() ? parseTripFile(text) : null), [text]);
  const existing = result?.ok ? trips.find((t) => t.title === result.trip.title) : undefined;

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_BYTES) return setFileNote(`${file.name} is too large for a trip file.`);
    setFileNote(file.name);
    setText(await file.text());
  }

  return (
    <div className="grid gap-4 px-2">
      <p className="text-sm text-muted">
        One trip as JSON: a <code className="font-mono">title</code> and a list of <code className="font-mono">stops</code>{" "}
        (flights, stays, activities), the same format Export copies.
      </p>

      {/* No accept filter: iOS greys out .json files for some MIME filters. The content is validated instead. */}
      <label className="btn inline-flex w-fit cursor-pointer items-center gap-2 font-medium has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent">
        <UploadIcon width={18} height={18} />
        Choose a .json file
        <input type="file" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
      </label>
      {fileNote && <p className="-mt-2 text-sm text-muted">{fileNote}</p>}

      <div className="grid gap-1">
        <label htmlFor={id} className="label">
          Or paste JSON
        </label>
        <textarea
          id={id}
          className="field min-h-40 resize-y font-mono text-xs"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          placeholder='{ "title": "…", "stops": [ … ] }'
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setFileNote("");
          }}
        />
      </div>

      {result && !result.ok && (
        <div role="alert" className="grid gap-1 rounded-xl border border-warn/40 bg-warn/10 p-3 text-sm">
          <p className="font-semibold">This trip can&apos;t be imported yet:</p>
          <ul className="list-disc pl-5">
            {result.errors.slice(0, 8).map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
          {result.errors.length > 8 && <p className="text-muted">…and {result.errors.length - 8} more.</p>}
        </div>
      )}

      {result?.ok && (
        <div className="grid gap-3 rounded-xl bg-sunk p-3" aria-live="polite">
          <div>
            <p className="font-semibold">{result.trip.title}</p>
            <p className="text-sm text-muted">{summary(result.trip)}</p>
          </div>
          {existing ? (
            <>
              <p className="text-sm">You already have a trip with this name.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-primary" onClick={() => onImport(result.trip, existing.id)}>
                  Replace it
                </button>
                <button type="button" className="btn" onClick={() => onImport(result.trip)}>
                  Import as a copy
                </button>
              </div>
            </>
          ) : (
            <button type="button" className="btn btn-primary w-fit" onClick={() => onImport(result.trip)}>
              Import trip
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function summary(trip: Trip) {
  const count = (type: string, word: string) => {
    const n = trip.stops.filter((s) => s.type === type).length;
    return n ? `${n} ${word}${n === 1 ? "" : "s"}` : "";
  };
  const d = tripDates(trip);
  return [d && formatRange(d.start, d.end), [count("flight", "flight"), count("stay", "stay"), count("activity", "activity")].filter(Boolean).join(", ")]
    .filter(Boolean)
    .join(" · ");
}
