"use client";

import { useEffect, useId, useRef, useState } from "react";
import { UploadIcon } from "@/components/icons";
import { applyImport, longBirthday, PEOPLE_KEY, planImport, type PreviewRow } from "@/lib/birthdayModel";
import { readStored, updateStored } from "@/lib/store";
import { readVcf, type VcfRead } from "@/lib/readVcf";

const STATUS: Record<PreviewRow["status"], string> = { new: "New", update: "Update", same: "Already added", removed: "Previously removed" };

/**
 * Import contacts' birthdays from a .vcf. The file is read here, in the browser (never uploaded), streamed
 * through a Web Worker (readVcf) so a large export never freezes the page, with a progress bar and Cancel;
 * cards without a birthday are dropped while reading. The preview lives only in this component's state:
 * never stored or synced; Cancel, Back or closing the panel drops it (and stops a read in progress).
 */
export function ImportView({ onDone }: { onDone: (added: number, updated: number) => void }) {
  const id = useId();
  const [preview, setPreview] = useState<{ rows: PreviewRow[]; total: number; file: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Share of the file read, 0–1, while reading. */
  const [progress, setProgress] = useState<number | null>(null);
  const reading = useRef<VcfRead | null>(null);
  const chooser = useRef<HTMLInputElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const isReading = progress !== null;

  // The file button is gone while reading: focus moves to Cancel.
  useEffect(() => {
    if (isReading) cancelButton.current?.focus({ preventScroll: true });
  }, [isReading]);

  // Closing the panel mid-read stops the worker.
  useEffect(() => () => reading.current?.cancel(), []);

  async function read(file: File) {
    setError(null);
    setProgress(0);
    const job = readVcf(file, setProgress);
    reading.current = job;
    try {
      const { cards, total } = await job.result;
      if (!total) {
        setError("That file has no contacts in it. Choose a .vcf (vCard) file.");
        return;
      }
      setPreview({ rows: planImport(readStored(PEOPLE_KEY), cards), total, file: file.name });
    } catch (e) {
      if ((e as Error).message !== "cancelled") setError("Couldn't read that file. Choose a .vcf (vCard) file, or export it again and retry.");
    } finally {
      if (reading.current === job) {
        reading.current = null;
        setProgress(null);
      }
    }
  }

  function cancel() {
    reading.current?.cancel();
    reading.current = null;
    setProgress(null);
    requestAnimationFrame(() => chooser.current?.focus());
  }

  if (!preview && progress !== null) {
    const pct = Math.floor(progress * 100);
    return (
      <div className="grid gap-4 px-2 pb-6" data-import-reading>
        <p className="font-medium" id={`${id}-reading`}>
          Reading contacts… {pct}%
        </p>
        <div
          role="progressbar"
          aria-labelledby={`${id}-reading`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          className="h-2 overflow-hidden rounded-full bg-sunk"
          data-import-progress={pct}
        >
          <div className="h-full rounded-full bg-accent transition-[width] duration-200 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
        </div>
        <p className="text-sm text-muted">Large exports with photos can take a moment. Photos and other details are skipped.</p>
        <button ref={cancelButton} type="button" className="btn min-h-11 w-fit" onClick={cancel} data-import-cancel>
          Cancel
        </button>
      </div>
    );
  }

  if (!preview)
    return (
      <div className="grid gap-5 px-2 pb-6" data-import>
        <p className="text-sm text-muted">
          Only contacts with a birthday are kept, and only their name, birthday, phone numbers and email. The file stays on this device: it&apos;s read here and never uploaded.
        </p>
        <label className="btn btn-primary inline-flex min-h-11 w-fit cursor-pointer items-center gap-2 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
          <UploadIcon width={18} height={18} aria-hidden="true" /> Choose a .vcf file
          <input
            type="file"
            accept=".vcf,.vcard,text/vcard,text/x-vcard"
            className="sr-only"
            ref={chooser}
            aria-describedby={error ? `${id}-err` : undefined}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void read(f);
            }}
            data-import-file
          />
        </label>
        {error && (
          <p id={`${id}-err`} role="alert" className="text-sm font-medium text-danger">
            {error}
          </p>
        )}
        <section aria-labelledby={`${id}-how`} className="grid gap-3">
          <h3 id={`${id}-how`} className="font-display text-lg font-bold">
            Where to export from
          </h3>
          <div className="grid gap-1">
            <h4 className="font-semibold">Mac (Contacts app)</h4>
            <p className="text-sm text-muted">Select all contacts (⌘A), then File &gt; Export &gt; Export vCard.</p>
          </div>
          <div className="grid gap-1">
            <h4 className="font-semibold">iCloud (icloud.com)</h4>
            <p className="text-sm text-muted">Open Contacts, select all (⌘A or Ctrl+A), then choose the gear or the More menu &gt; Export vCard.</p>
          </div>
          <div className="grid gap-1">
            <h4 className="font-semibold">Google Contacts</h4>
            <p className="text-sm text-muted">On contacts.google.com, choose Export, then &ldquo;vCard (for iOS Contacts)&rdquo;.</p>
          </div>
          <div className="grid gap-1">
            <h4 className="font-semibold">Outlook</h4>
            <p className="text-sm text-muted">Outlook for Windows and Mac can save contacts as vCard (.vcf) files.</p>
          </div>
        </section>
      </div>
    );

  const { rows, total } = preview;
  const changes = rows.filter((r) => r.ticked && r.status !== "same");
  const added = changes.filter((r) => r.status === "new" || r.status === "removed").length;
  const updated = changes.length - added;
  const toggle = (rid: string, ticked: boolean) => setPreview((p) => p && { ...p, rows: p.rows.map((r) => (r.id === rid ? { ...r, ticked } : r)) });
  const all = (ticked: boolean) => setPreview((p) => p && { ...p, rows: p.rows.map((r) => (r.status === "removed" ? r : { ...r, ticked })) });

  return (
    <div className="grid gap-4 px-2 pb-6" data-import-preview>
      <div className="grid gap-0.5">
        <p className="font-display text-xl font-bold" data-found>
          {rows.length === 1 ? "1 person with a birthday found" : `${rows.length} people with birthdays found`}
        </p>
        <p className="text-sm text-muted">
          From {total} contact{total === 1 ? "" : "s"} in {preview.file}. Untick anyone you don&apos;t want.
        </p>
      </div>
      {rows.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn min-h-11" onClick={() => all(true)}>
            Tick all
          </button>
          <button type="button" className="btn min-h-11" onClick={() => all(false)}>
            Untick all
          </button>
        </div>
      )}
      <ul className="grid gap-1" aria-label="People to import">
        {rows.map((r) => (
          <li key={r.id}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-sunk" data-row={r.status}>
              <input type="checkbox" className="size-4 shrink-0 accent-accent" checked={r.ticked} onChange={(e) => toggle(r.id, e.target.checked)} />
              <span className="grid min-w-0 flex-1">
                <span className="font-medium break-words">{r.card.name}</span>
                <span className="text-sm text-muted">{longBirthday(r.card.birthday)}</span>
              </span>
              {r.status !== "new" && <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${r.status === "removed" ? "bg-warn/20" : "bg-sunk"}`}>{STATUS[r.status]}</span>}
            </label>
          </li>
        ))}
      </ul>
      <div className="sticky bottom-0 flex flex-wrap gap-2 border-t border-line bg-bg pt-3">
        <button
          type="button"
          className="btn btn-primary min-h-11"
          disabled={!changes.length}
          onClick={() => {
            const ticked = rows.filter((r) => r.ticked);
            updateStored(PEOPLE_KEY, (cur) => applyImport(cur, planImport(cur, ticked.map((r) => r.card)).map((r) => ({ ...r, ticked: ticked.some((t) => t.id === r.id) })), Date.now()));
            setPreview(null);
            onDone(added, updated);
          }}
          data-import-save
        >
          {!changes.length ? "Nothing new to import" : [added && `Add ${added}`, updated && `update ${updated}`].filter(Boolean).join(", ").replace(/^u/, "U")}
        </button>
        <button type="button" className="btn min-h-11" onClick={() => setPreview(null)}>
          Cancel
        </button>
      </div>
    </div>
  );
}
