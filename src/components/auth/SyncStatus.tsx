"use client";

import { useSyncState } from "@/lib/store";
import type { SyncStatus as Status } from "@/lib/sync";

const LOOK: Record<Status, { label: string; dot: string }> = {
  synced: { label: "Synced", dot: "bg-good" },
  syncing: { label: "Syncing", dot: "bg-accent motion-safe:animate-pulse" },
  offline: { label: "Offline", dot: "bg-muted" },
  error: { label: "Not synced", dot: "bg-warn" },
};

/** Small header indicator: a dot, with the word beside it from sm up. Hidden when local-only. */
export function SyncStatus() {
  const { auth, status, pending } = useSyncState();
  if (auth !== "signed-in") return null;
  const { label, dot } = LOOK[status];
  const detail = pending && status !== "syncing" ? `${label}, ${pending} ${pending === 1 ? "change" : "changes"} waiting` : label;
  return (
    <p className="mr-1 flex items-center gap-1.5 font-mono text-[11px] tracking-wider text-muted uppercase" title={detail}>
      <span className={`size-2 rounded-full ${dot}`} aria-hidden="true" />
      <span className="hidden sm:inline" aria-hidden="true">
        {label}
      </span>
      <span className="sr-only">Sync: {detail}</span>
    </p>
  );
}
